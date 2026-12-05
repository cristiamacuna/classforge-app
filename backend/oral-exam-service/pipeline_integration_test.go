package main

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const (
	diarizationResponse   = `{"phrases":[{"speaker":1,"text":"Hello from speaker one","offsetMilliseconds":0,"durationMilliseconds":800},{"speaker":2,"text":"Response from speaker two","offsetMilliseconds":800,"durationMilliseconds":600}]}`
	pronunciationResponse = `{"RecognitionStatus":"Success","NBest":[{"AccuracyScore":85.0,"FluencyScore":82.0,"ProsodyScore":78.0,"CompletenessScore":88.0,"PronScore":83.0,"Words":[{"Word":"Hello","AccuracyScore":95.0,"ErrorType":""}]}]}`
	grammarResponse       = `{"choices":[{"message":{"content":"{\"grammar_score\":92,\"vocabulary_score\":89,\"topic_score\":90,\"feedback\":\"Strong delivery\",\"grammar_errors\":[]}"}}]}`
	inferenceResponse     = `{"choices":[{"message":{"content":"[\"Alice\",\"Bob\"]"}}]}`
)

func TestPipeline_Compute_HappyPath(t *testing.T) {
	t.Setenv("AZURE_SPEECH_KEY", "fake")
	t.Setenv("AZURE_SPEECH_REGION", "eastus")
	t.Setenv("AZURE_OPENAI_ENDPOINT", "https://fake.openai.azure.com/")
	t.Setenv("AZURE_OPENAI_API_KEY", "fake")
	t.Setenv("AZURE_OPENAI_TRANSCRIPTION_DEPLOYMENT", "gpt-4o-transcribe")
	t.Setenv("AZURE_OPENAI_DEPLOYMENT", "gpt-4o")
	t.Setenv("AZURE_OPENAI_MINI_DEPLOYMENT", "gpt-4o-mini")
	t.Setenv("AZURE_OPENAI_API_VERSION", "2024-02-01")

	ensureFakeFFmpeg(t)

	restore := useFakeClient(t, fakePipelineRoundTripper(t, nil))
	defer restore()

	audioPath := writeMinimalWav(t)

	pipeline := buildPipelineFromEnv()
	transcripts, scores, suggestedNames, usage, err := pipeline.Compute(audioPath, 2, nil, "teacher-123")
	if err != nil {
		t.Fatalf("Compute failed: %v", err)
	}
	if len(transcripts) != 2 {
		t.Fatalf("expected 2 transcripts, got %d", len(transcripts))
	}
	if len(scores) != 2 {
		t.Fatalf("expected 2 speaker scores, got %d", len(scores))
	}

	scoreMap := make(map[string]SpeakerScore)
	for _, s := range scores {
		scoreMap[s.SpeakerID] = s
	}
	if len(scoreMap) != 2 {
		t.Fatalf("expected score map for two speakers, got %d", len(scoreMap))
	}

	checkLanguageScores := func(id string) {
		s, ok := scoreMap[id]
		if !ok {
			t.Fatalf("missing aggregated score for %s", id)
		}
		if s.GrammarScore != 92 {
			t.Fatalf("unexpected grammar score for %s: %.2f", id, s.GrammarScore)
		}
		if s.VocabularyScore != 89 {
			t.Fatalf("unexpected vocabulary score for %s: %.2f", id, s.VocabularyScore)
		}
		if s.TopicScore != 90 {
			t.Fatalf("unexpected topic score for %s: %.2f", id, s.TopicScore)
		}
		if strings.TrimSpace(s.Feedback) == "" {
			t.Fatalf("expected feedback for %s", id)
		}
	}
	checkLanguageScores("Guest-1")
	checkLanguageScores("Guest-2")

	if len(suggestedNames) != 0 {
		t.Fatalf("expected no suggested names, got %v", suggestedNames)
	}

	if usage["transcription"] != 1 {
		t.Fatalf("unexpected transcription usage: %v", usage)
	}
	if usage["language_assessment"] != 2 {
		t.Fatalf("unexpected language assessment usage: %v", usage)
	}
}

func TestPipeline_Compute_SkipsGrammarWhenNoKey(t *testing.T) {
	t.Setenv("AZURE_SPEECH_KEY", "fake")
	t.Setenv("AZURE_SPEECH_REGION", "eastus")
	t.Setenv("AZURE_OPENAI_ENDPOINT", "https://fake.openai.azure.com/")
	t.Setenv("AZURE_OPENAI_TRANSCRIPTION_DEPLOYMENT", "gpt-4o-transcribe")
	t.Setenv("AZURE_OPENAI_DEPLOYMENT", "gpt-4o")
	t.Setenv("AZURE_OPENAI_MINI_DEPLOYMENT", "gpt-4o-mini")
	t.Setenv("AZURE_OPENAI_API_VERSION", "2024-02-01")
	unsetEnvForTest(t, "AZURE_OPENAI_API_KEY")

	ensureFakeFFmpeg(t)

	grammarCalled := false
	restore := useFakeClient(t, fakePipelineRoundTripper(t, &grammarCalled))
	defer restore()

	audioPath := writeMinimalWav(t)
	pipeline := buildPipelineFromEnv()
	transcripts, scores, suggestedNames, usage, err := pipeline.Compute(audioPath, 2, nil, "teacher-123")
	if err != nil {
		t.Fatalf("Compute failed: %v", err)
	}
	if grammarCalled {
		t.Fatalf("grammar endpoint should not be called when API key is missing")
	}
	if len(transcripts) != 2 {
		t.Fatalf("expected 2 transcripts, got %d", len(transcripts))
	}
	if len(scores) < 1 {
		t.Fatalf("expected speaker scores even without language assessment, got %d", len(scores))
	}
	if len(suggestedNames) != 0 {
		t.Fatalf("expected no inferred names without key, got %v", suggestedNames)
	}
	if usage["transcription"] != 1 {
		t.Fatalf("unexpected transcription usage: %v", usage)
	}
	if usage["language_assessment"] != 0 {
		t.Fatalf("language assessment should be skipped when key missing: %v", usage)
	}
}

func buildPipelineFromEnv() *Pipeline {
	return NewPipeline(nil,
		os.Getenv("AZURE_SPEECH_KEY"),
		os.Getenv("AZURE_SPEECH_REGION"),
		os.Getenv("AZURE_OPENAI_ENDPOINT"),
		os.Getenv("AZURE_OPENAI_API_KEY"),
		os.Getenv("AZURE_OPENAI_TRANSCRIPTION_DEPLOYMENT"),
		os.Getenv("AZURE_OPENAI_DEPLOYMENT"),
		os.Getenv("AZURE_OPENAI_MINI_DEPLOYMENT"),
		os.Getenv("AZURE_OPENAI_API_VERSION"),
		getenv("AZURE_OPENAI_TRANSCRIPTION_API_VERSION", os.Getenv("AZURE_OPENAI_API_VERSION")),
	)
}

func fakePipelineRoundTripper(t *testing.T, grammarTracker *bool) fakeRoundTripper {
	t.Helper()
	whisperTexts := []string{
		`{"text":"Whispered hello from speaker one"}`,
		`{"text":"Whispered response from speaker two"}`,
	}
	whisperIndex := 0
	return fakeRoundTripper(func(req *http.Request) *http.Response {
		url := req.URL.String()
		switch {
		case strings.Contains(url, "speechtotext/transcriptions:transcribe"):
			return response(http.StatusOK, diarizationResponse)
		case strings.Contains(url, "/audio/transcriptions"):
			if whisperIndex >= len(whisperTexts) {
				t.Fatalf("unexpected extra whisper request: %s", url)
			}
			resp := response(http.StatusOK, whisperTexts[whisperIndex])
			whisperIndex++
			return resp
		case strings.Contains(url, "stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1"):
			return response(http.StatusOK, pronunciationResponse)
		case strings.Contains(url, "/openai/deployments/gpt-4o/chat/completions"):
			if grammarTracker != nil {
				*grammarTracker = true
			}
			return response(http.StatusOK, grammarResponse)
		case strings.Contains(url, "/openai/deployments/gpt-4o-mini/chat/completions"):
			return response(http.StatusOK, inferenceResponse)
		default:
			t.Fatalf("unexpected HTTP request: %s", url)
			return nil
		}
	})
}

func writeMinimalWav(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	path := filepath.Join(dir, "audio.wav")
	data := []byte{
		'R', 'I', 'F', 'F',
		36, 0, 0, 0,
		'W', 'A', 'V', 'E',
		'f', 'm', 't', ' ',
		16, 0, 0, 0,
		1, 0,
		1, 0,
		0x80, 0x3E, 0x00, 0x00,
		0x00, 0x7D, 0x00, 0x00,
		2, 0,
		16, 0,
		'd', 'a', 't', 'a',
		0, 0, 0, 0,
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		t.Fatalf("write wav: %v", err)
	}
	return path
}

func ensureFakeFFmpeg(t *testing.T) {
	t.Helper()
	dir := t.TempDir()
	script := filepath.Join(dir, "ffmpeg")
	const contents = `#!/usr/bin/env bash
INPUT=""
PREV=""
OUT=""
for ARG in "$@"; do
    if [ "$PREV" = "-i" ]; then
        INPUT="$ARG"
    fi
    PREV="$ARG"
    OUT="$ARG"
done
if [ -z "$OUT" ]; then
    exit 1
fi
if [ -n "$INPUT" ] && [ -f "$INPUT" ]; then
    cp "$INPUT" "$OUT"
else
    printf '' > "$OUT"
fi
`
	if err := os.WriteFile(script, []byte(contents), 0o755); err != nil {
		t.Fatalf("write ffmpeg stub: %v", err)
	}
	pathEnv := os.Getenv("PATH")
	t.Setenv("PATH", dir+string(os.PathListSeparator)+pathEnv)
}

func unsetEnvForTest(t *testing.T, key string) {
	t.Helper()
	if val, ok := os.LookupEnv(key); ok {
		t.Cleanup(func() { os.Setenv(key, val) })
	} else {
		t.Cleanup(func() { os.Unsetenv(key) })
	}
	os.Unsetenv(key)
}
