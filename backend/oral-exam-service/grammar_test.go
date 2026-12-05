package main

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
)

type fakeRoundTripper func(*http.Request) *http.Response

func (f fakeRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	if resp := f(req); resp != nil {
		return resp, nil
	}
	return &http.Response{
		StatusCode: http.StatusInternalServerError,
		Body:       io.NopCloser(strings.NewReader("no response configured")),
	}, nil
}

func useFakeClient(t *testing.T, fn fakeRoundTripper) func() {
	t.Helper()
	prev := http.DefaultClient
	http.DefaultClient = &http.Client{Transport: fn}
	return func() {
		http.DefaultClient = prev
	}
}

func response(status int, body string) *http.Response {
	return &http.Response{
		StatusCode: status,
		Body:       io.NopCloser(strings.NewReader(body)),
		Header:     http.Header{"Content-Type": {"application/json"}},
	}
}

func TestExtractMentionedNames_EmptyTranscripts(t *testing.T) {
	result := ExtractMentionedNames("https://example.com/", "key", "deploy", "2024-02-01", nil)
	if len(result) != 0 {
		t.Fatalf("expected empty slice, got %v", result)
	}
}

func TestExtractMentionedNames_SelfIntroduction(t *testing.T) {
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		body := `{"choices":[{"message":{"content":"[\"Alice\"]"}}]}`
		return response(http.StatusOK, body)
	}))
	defer restore()

	transcripts := []Transcript{
		{SpeakerID: "Guest1", Text: "Hi, my name is Alice."},
		{SpeakerID: "Guest2", Text: "Nice to meet you Alice."},
	}
	result := ExtractMentionedNames("https://example.com/", "key", "deploy", "2024-02-01", transcripts)
	if len(result) != 1 || result[0] != "Alice" {
		t.Fatalf("expected [Alice], got %v", result)
	}
}

func TestExtractMentionedNames_TwoNames(t *testing.T) {
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		body := `{"choices":[{"message":{"content":"[\"Alice\",\"Bob\"]"}}]}`
		return response(http.StatusOK, body)
	}))
	defer restore()

	transcripts := []Transcript{
		{SpeakerID: "Guest1", Text: "I am Alice."},
		{SpeakerID: "Guest2", Text: "And I'm Bob."},
	}
	result := ExtractMentionedNames("https://example.com/", "key", "deploy", "2024-02-01", transcripts)
	if len(result) != 2 || result[0] != "Alice" || result[1] != "Bob" {
		t.Fatalf("expected [Alice Bob], got %v", result)
	}
}

func TestExtractMentionedNames_NeverExceedsTwo(t *testing.T) {
	// Even if the model returns more than 2 (shouldn't, but defensive check)
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		body := `{"choices":[{"message":{"content":"[\"Alice\",\"Bob\",\"Carol\"]"}}]}`
		return response(http.StatusOK, body)
	}))
	defer restore()

	transcripts := []Transcript{
		{SpeakerID: "Guest1", Text: "Hello I am Alice."},
	}
	result := ExtractMentionedNames("https://example.com/", "key", "deploy", "2024-02-01", transcripts)
	if len(result) > 2 {
		t.Fatalf("expected at most 2 names, got %d: %v", len(result), result)
	}
}

func TestExtractMentionedNames_NoNamesFound(t *testing.T) {
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		body := `{"choices":[{"message":{"content":"[]"}}]}`
		return response(http.StatusOK, body)
	}))
	defer restore()

	transcripts := []Transcript{
		{SpeakerID: "Guest1", Text: "The weather is nice today."},
	}
	result := ExtractMentionedNames("https://example.com/", "key", "deploy", "2024-02-01", transcripts)
	if len(result) != 0 {
		t.Fatalf("expected empty slice when no names found, got %v", result)
	}
}

func TestExtractMentionedNames_ServerError(t *testing.T) {
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		return response(http.StatusInternalServerError, "boom")
	}))
	defer restore()

	result := ExtractMentionedNames("https://example.com/", "key", "deploy", "2024-02-01", []Transcript{
		{SpeakerID: "Guest1", Text: "Hello"},
	})
	if len(result) != 0 {
		t.Fatalf("expected empty result on server error, got %v", result)
	}
}

func TestExtractMentionedNames_InvalidJSON(t *testing.T) {
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		body := `{"choices":[{"message":{"content":"not valid json"}}]}`
		return response(http.StatusOK, body)
	}))
	defer restore()

	result := ExtractMentionedNames("https://example.com/", "key", "deploy", "2024-02-01", []Transcript{
		{SpeakerID: "Guest1", Text: "Hello"},
	})
	if len(result) != 0 {
		t.Fatalf("expected empty result on invalid json, got %v", result)
	}
}

func TestExtractMentionedNames_MarkdownWrapped(t *testing.T) {
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		body := `{"choices":[{"message":{"content":"` + "```json\\n[\\\"Alice\\\"]\\n```" + `"}}]}`
		return response(http.StatusOK, body)
	}))
	defer restore()

	transcripts := []Transcript{{SpeakerID: "Guest1", Text: "My name is Alice."}}
	result := ExtractMentionedNames("https://example.com/", "key", "deploy", "2024-02-01", transcripts)
	if len(result) != 1 || result[0] != "Alice" {
		t.Fatalf("expected [Alice] from markdown-wrapped response, got %v", result)
	}
}

func TestAssessLanguage_EmptyTranscript(t *testing.T) {
	scores, err := AssessLanguage("https://example.com/", "key", "deploy", "2024-02-01", []LanguageSegment{{Observed: "   "}})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if scores.GrammarScore != 0 || scores.VocabularyScore != 0 || scores.TopicScore != 0 {
		t.Fatalf("expected zero scores, got %+v", scores)
	}
}

func TestAssessLanguage_Success(t *testing.T) {
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		body := `{"choices":[{"message":{"content":"{\"grammar_score\":85,\"vocabulary_score\":90,\"topic_score\":80,\"feedback\":\"Good\",\"grammar_errors\":[]}"}}]}`
		return response(http.StatusOK, body)
	}))
	defer restore()

	scores, err := AssessLanguage("https://example.com/", "key", "deploy", "2024", []LanguageSegment{{Observed: "Hello world"}})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if scores.GrammarScore != 85 || scores.VocabularyScore != 90 || scores.TopicScore != 80 {
		t.Fatalf("unexpected scores: %+v", scores)
	}
}

func TestAssessLanguage_ServerError(t *testing.T) {
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		return response(http.StatusInternalServerError, "boom")
	}))
	defer restore()

	_, err := AssessLanguage("https://example.com/", "key", "deploy", "2024", []LanguageSegment{{Observed: "Hello"}})
	if err == nil {
		t.Fatalf("expected error when server fails")
	}
}

func TestAssessLanguage_MarkdownWrapped(t *testing.T) {
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		content := "```json\n" +
			`{"grammar_score":88,"vocabulary_score":92,"topic_score":85,"feedback":"Nice","grammar_errors":[]}` +
			"\n```"
		body, _ := json.Marshal(map[string]interface{}{
			"choices": []map[string]interface{}{
				{"message": map[string]string{"content": content}},
			},
		})
		return response(http.StatusOK, string(body))
	}))
	defer restore()

	scores, err := AssessLanguage("https://example.com/", "key", "deploy", "2024", []LanguageSegment{{Observed: "Hello"}})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if scores.GrammarScore != 88 {
		t.Fatalf("failed to parse markdown wrapped response: %+v", scores)
	}
}

func TestAssessLanguage_FiltersInventedGrammarPhrase(t *testing.T) {
	restore := useFakeClient(t, fakeRoundTripper(func(req *http.Request) *http.Response {
		body := `{"choices":[{"message":{"content":"{\"grammar_score\":70,\"vocabulary_score\":80,\"topic_score\":75,\"feedback\":\"Needs work\",\"grammar_errors\":[{\"segment_index\":0,\"phrase\":\"a phrase not in transcript\",\"likely_intended\":\"a better phrase\",\"error\":\"Wrong phrase\",\"correction\":\"correct phrase\"}]}"}}]}`
		return response(http.StatusOK, body)
	}))
	defer restore()

	scores, err := AssessLanguage("https://example.com/", "key", "deploy", "2024", []LanguageSegment{{Observed: "hello world"}})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(scores.GrammarErrors) != 0 {
		t.Fatalf("expected invented grammar phrase to be filtered, got %+v", scores.GrammarErrors)
	}
}
