package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

// Transcribe keeps Azure Speech Fast Transcription for diarization and replaces
// the recognized text of each diarized segment with Azure OpenAI transcription output.
func Transcribe(audioPath, speechKey, region, openAIEndpoint, openAIKey, whisperDeployment, openAIVersion string) ([]Transcript, error) {
	phrases, err := diarizeWithFastTranscription(audioPath, speechKey, region)
	if err != nil {
		return nil, err
	}
	if len(phrases) == 0 {
		return nil, fmt.Errorf("transcription returned no phrases")
	}
	useWhisper := openAIEndpoint != "" && openAIKey != "" && whisperDeployment != ""
	if !useWhisper {
		log.Printf("[transcribe] Azure OpenAI transcription model not configured; falling back to Azure Speech text for diarized segments")
	} else {
		log.Printf(
			"[transcribe] Azure OpenAI transcription config — endpoint_host=%s deployment=%s api_version=%s",
			endpointHostForLog(openAIEndpoint),
			whisperDeployment,
			openAIVersion,
		)
	}

	tmpDir, err := os.MkdirTemp("", "whisper-segments-*")
	if err != nil {
		return nil, fmt.Errorf("create whisper temp dir: %w", err)
	}
	defer os.RemoveAll(tmpDir)

	transcripts := make([]Transcript, 0, len(phrases))
	for i, phrase := range phrases {
		text := phrase.Text
		rawText := ""
		if useWhisper {
			segmentPath := filepath.Join(tmpDir, fmt.Sprintf("segment-%03d.wav", i))
			if err := ExtractAudioSegment(audioPath, phrase.OffsetMilliseconds, phrase.DurationMilliseconds, segmentPath); err != nil {
				return nil, fmt.Errorf("extract diarized segment %d: %w", i, err)
			}

			result, err := transcribeSegmentWithWhisper(segmentPath, openAIEndpoint, openAIKey, whisperDeployment, openAIVersion)
			if err != nil {
				return nil, fmt.Errorf("azure openai transcription failed for segment %d: %w", i, err)
			}
			rawText = strings.TrimSpace(result.Text)
			text = rawText
			if strings.TrimSpace(text) == "" {
				text = phrase.Text
			}
		}

		t := Transcript{
			SpeakerID:  fmt.Sprintf("Guest-%d", phrase.Speaker),
			Text:       text,
			RawText:    rawText,
			OffsetMs:   phrase.OffsetMilliseconds,
			DurationMs: phrase.DurationMilliseconds,
		}
		log.Printf("[transcribe] Speaker=%s offset=%dms: %s", t.SpeakerID, t.OffsetMs, t.Text)
		transcripts = append(transcripts, t)
	}

	return transcripts, nil
}

type fastTranscriptionPhrase struct {
	Speaker              int64  `json:"speaker"`
	Text                 string `json:"text"`
	OffsetMilliseconds   int64  `json:"offsetMilliseconds"`
	DurationMilliseconds int64  `json:"durationMilliseconds"`
}

func diarizeWithFastTranscription(audioPath, speechKey, region string) ([]fastTranscriptionPhrase, error) {
	audioData, err := os.ReadFile(audioPath)
	if err != nil {
		return nil, fmt.Errorf("read audio file: %w", err)
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)

	audioHeader := textproto.MIMEHeader{}
	audioHeader.Set("Content-Disposition", fmt.Sprintf(`form-data; name="audio"; filename="%s"`, filepath.Base(audioPath)))
	audioHeader.Set("Content-Type", "audio/wav")
	audioPart, err := writer.CreatePart(audioHeader)
	if err != nil {
		writer.Close()
		return nil, fmt.Errorf("create audio part: %w", err)
	}
	if _, err := audioPart.Write(audioData); err != nil {
		writer.Close()
		return nil, fmt.Errorf("write audio part: %w", err)
	}

	definitionJSON := `{"locales":["en-US"],"diarization":{"enabled":true},"profanityFilterMode":"None"}`
	defHeader := textproto.MIMEHeader{}
	defHeader.Set("Content-Disposition", "form-data; name=\"definition\"")
	defHeader.Set("Content-Type", "application/json")
	defPart, err := writer.CreatePart(defHeader)
	if err != nil {
		writer.Close()
		return nil, fmt.Errorf("create definition part: %w", err)
	}
	if _, err := defPart.Write([]byte(definitionJSON)); err != nil {
		writer.Close()
		return nil, fmt.Errorf("write definition part: %w", err)
	}

	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("finalize multipart body: %w", err)
	}

	endpoint := fmt.Sprintf("https://%s.api.cognitive.microsoft.com/speechtotext/transcriptions:transcribe?api-version=2024-11-15", region)
	req, err := http.NewRequest(http.MethodPost, endpoint, &body)
	if err != nil {
		return nil, fmt.Errorf("build diarization request: %w", err)
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("Ocp-Apim-Subscription-Key", speechKey)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("call diarization endpoint: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read diarization response: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("diarization request failed: status %d response %q", resp.StatusCode, respBody)
	}

	var apiResp struct {
		Phrases []fastTranscriptionPhrase `json:"phrases"`
	}
	if err := json.Unmarshal(respBody, &apiResp); err != nil {
		return nil, fmt.Errorf("decode diarization response: %w", err)
	}

	return apiResp.Phrases, nil
}

type transcriptionResult struct {
	Text string
}

func transcribeSegmentWithWhisper(audioPath, openAIEndpoint, openAIKey, whisperDeployment, openAIVersion string) (*transcriptionResult, error) {
	audioData, err := os.ReadFile(audioPath)
	if err != nil {
		return nil, fmt.Errorf("read segment audio: %w", err)
	}

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)

	audioHeader := textproto.MIMEHeader{}
	audioHeader.Set("Content-Disposition", fmt.Sprintf(`form-data; name="file"; filename="%s"`, filepath.Base(audioPath)))
	audioHeader.Set("Content-Type", "audio/wav")
	audioPart, err := writer.CreatePart(audioHeader)
	if err != nil {
		writer.Close()
		return nil, fmt.Errorf("create whisper audio part: %w", err)
	}
	if _, err := audioPart.Write(audioData); err != nil {
		writer.Close()
		return nil, fmt.Errorf("write whisper audio part: %w", err)
	}

	metaFields := map[string]string{"response_format": "json"}
	for name, value := range metaFields {
		if err := writer.WriteField(name, value); err != nil {
			writer.Close()
			return nil, fmt.Errorf("write transcription field %s: %w", name, err)
		}
	}

	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("finalize whisper body: %w", err)
	}

	endpoint := strings.TrimRight(openAIEndpoint, "/")
	url := fmt.Sprintf("%s/openai/deployments/%s/audio/transcriptions?api-version=%s", endpoint, whisperDeployment, openAIVersion)
	req, err := http.NewRequest(http.MethodPost, url, &body)
	if err != nil {
		return nil, fmt.Errorf("build whisper request: %w", err)
	}
	req.Header.Set("api-key", openAIKey)
	req.Header.Set("Content-Type", writer.FormDataContentType())

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("call whisper endpoint: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read whisper response: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("whisper request failed: status %d response %q", resp.StatusCode, respBody)
	}

	var apiResp struct {
		Text string `json:"text"`
	}
	if err := json.Unmarshal(respBody, &apiResp); err != nil {
		return nil, fmt.Errorf("decode whisper response: %w", err)
	}

	return &transcriptionResult{Text: strings.TrimSpace(apiResp.Text)}, nil
}

func endpointHostForLog(rawEndpoint string) string {
	rawEndpoint = strings.TrimSpace(rawEndpoint)
	if rawEndpoint == "" {
		return ""
	}
	parsed, err := url.Parse(rawEndpoint)
	if err != nil || parsed.Host == "" {
		return rawEndpoint
	}
	return parsed.Host
}
