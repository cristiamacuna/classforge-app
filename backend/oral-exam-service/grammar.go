package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
)

type GrammarError struct {
	Phrase         string `json:"phrase"`
	LikelyIntended string `json:"likely_intended,omitempty"`
	Error          string `json:"error"`
	Correction     string `json:"correction"`
	SegmentIndex   int    `json:"segment_index"` // 0-based index into the transcripts slice passed to AssessLanguage
}

type LanguageScores struct {
	GrammarScore    float64        `json:"grammar_score"`
	VocabularyScore float64        `json:"vocabulary_score"`
	TopicScore      float64        `json:"topic_score"`
	Feedback        string         `json:"feedback"`
	GrammarErrors   []GrammarError `json:"grammar_errors"`
}

type LanguageSegment struct {
	Observed       string
	LikelyIntended string
}

// AssessLanguage uses Azure OpenAI GPT-4o to score grammar, vocabulary, and topic
// relevance from a speaker's transcript segments. It also returns specific grammar
// errors and a written feedback paragraph.
func AssessLanguage(endpoint, apiKey, deployment, apiVersion string, segments []LanguageSegment) (*LanguageScores, error) {
	var observedTexts []string
	for _, seg := range segments {
		observedTexts = append(observedTexts, seg.Observed)
	}
	fullText := strings.Join(observedTexts, " ")
	if strings.TrimSpace(fullText) == "" {
		return &LanguageScores{}, nil
	}

	// Build a numbered segment list so the model can return exact segment indices
	var segBuilder strings.Builder
	for i, seg := range segments {
		segBuilder.WriteString(fmt.Sprintf("[%d] observed: %s\n", i, seg.Observed))
		if strings.TrimSpace(seg.LikelyIntended) != "" {
			segBuilder.WriteString(fmt.Sprintf("    likely_intended_hint: %s\n", seg.LikelyIntended))
		}
	}
	numberedSegments := segBuilder.String()

	prompt := `You are a strict academic English oral examiner. Analyze the following spoken English transcript segments and return a JSON object with these fields:

- grammar_score (0-100): score grammar accuracy and sentence structure using this rubric: 90-100 = near-perfect (at most one minor slip per five or more sentences); 75-89 = occasional errors that do not derail meaning; 60-74 = frequent errors that affect clarity; below 60 = pervasive errors.
- vocabulary_score (0-100): rate vocabulary use with this rubric: 90-100 = varied and precise vocabulary; 75-89 = adequate but somewhat repetitive; 60-74 = limited range; below 60 = very basic.
- topic_score (0-100): assess coherence and relevance with this rubric: 90-100 = coherent, well-developed ideas; 75-89 = mostly relevant development; below 75 = incomplete or off-topic answers.
- feedback: a 2-3 sentence direct and specific paragraph that points out strengths and the most common error patterns the speaker exhibits.
- grammar_errors: array of objects, each with five fields: "segment_index" (the integer N from the [N] label of the segment where the error occurs), "phrase" (exact quoted text from the observed segment only), "likely_intended" (optional short phrase that the student likely meant, only when the hint clearly helps the teacher), "error" (short error type label, e.g. "Double negative", "Wrong verb tense", "Missing article"), and "correction" (the corrected version of the phrase as it should have been said). Include every grammatical mistake identified, including missing or wrong articles, preposition choices, verb tense issues, subject-verb agreement, fragments, run-ons, and other minor slips.

Rules:
- The observed segment is authoritative. It represents what the student actually said.
- The likely_intended_hint is only a helper for the teacher. Do NOT quote it as literal speech unless the exact words also appear in observed.
- Never invent words the student did not clearly say.
- Never quote words that are not present in the observed segment.
- Ignore [unclear] spans when deciding grammar errors. If evidence is insufficient, omit the error instead of guessing.

Respond with ONLY a JSON object (no markdown, no explanation):

Segments:
` + numberedSegments

	reqBody := map[string]interface{}{
		"messages": []map[string]string{
			{"role": "user", "content": prompt},
		},
		"temperature": 0,
		"max_tokens":  2000,
	}
	bodyBytes, _ := json.Marshal(reqBody)

	url := fmt.Sprintf("%sopenai/deployments/%s/chat/completions?api-version=%s", endpoint, deployment, apiVersion)
	req, err := http.NewRequest("POST", url, bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, fmt.Errorf("create request: %w", err)
	}
	req.Header.Set("api-key", apiKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("request: %w", err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("OpenAI API returned %d: %s", resp.StatusCode, string(body))
	}

	var result struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, fmt.Errorf("parse response: %w", err)
	}
	if len(result.Choices) == 0 {
		return nil, fmt.Errorf("no choices in response")
	}

	content := strings.TrimSpace(result.Choices[0].Message.Content)

	// Strip markdown code fences if GPT-4o wraps the response
	if strings.HasPrefix(content, "```") {
		content = strings.TrimPrefix(content, "```json")
		content = strings.TrimPrefix(content, "```")
		content = strings.TrimSuffix(content, "```")
		content = strings.TrimSpace(content)
	}

	var scores LanguageScores
	if err := json.Unmarshal([]byte(content), &scores); err != nil {
		return nil, fmt.Errorf("parse scores from %q: %w", content, err)
	}
	scores.GrammarErrors = filterGrammarErrors(scores.GrammarErrors, segments)

	// Debug: log first grammar error to verify correction field is being returned
	if len(scores.GrammarErrors) > 0 {
		log.Printf("[grammar] sample error — phrase: %q | intended: %q | error: %q | correction: %q",
			scores.GrammarErrors[0].Phrase, scores.GrammarErrors[0].LikelyIntended, scores.GrammarErrors[0].Error, scores.GrammarErrors[0].Correction)
	}

	return &scores, nil
}

func filterGrammarErrors(errors []GrammarError, segments []LanguageSegment) []GrammarError {
	filtered := make([]GrammarError, 0, len(errors))
	for _, err := range errors {
		if err.SegmentIndex < 0 || err.SegmentIndex >= len(segments) {
			continue
		}
		observed := strings.ToLower(strings.TrimSpace(segments[err.SegmentIndex].Observed))
		phrase := strings.ToLower(strings.TrimSpace(err.Phrase))
		if observed == "" || phrase == "" {
			continue
		}
		if !strings.Contains(observed, phrase) {
			continue
		}
		filtered = append(filtered, err)
	}
	return filtered
}

func ExtractMentionedNames(endpoint, apiKey, deployment, apiVersion string, transcripts []Transcript) []string {
	if len(transcripts) == 0 {
		return []string{}
	}
	var sb strings.Builder
	for _, t := range transcripts {
		text := strings.TrimSpace(t.SpokenText)
		if text == "" {
			text = strings.TrimSpace(t.Text)
		}
		if text == "" {
			continue
		}
		sb.WriteString(t.SpeakerID + ": " + text + "\n")
	}
	prompt := "You are analyzing a spoken oral exam transcript. Extract the first names of the people participating. Look for self-introductions (My name is X, I am X, I'm X) and direct address (Hi X, Hello X, Nice to meet you X). Return ONLY a JSON array of at most 2 first names that you are most confident appear in the conversation, ordered by confidence. For example [\"Alice\", \"Bob\"]. If no names are found, return []. No explanation.\n\nTranscript:\n" + sb.String()
	reqBody := map[string]interface{}{
		"messages":    []map[string]string{{"role": "user", "content": prompt}},
		"temperature": 0,
		"max_tokens":  100,
	}
	bodyBytes, _ := json.Marshal(reqBody)
	url := fmt.Sprintf("%sopenai/deployments/%s/chat/completions?api-version=%s", endpoint, deployment, apiVersion)
	req, err := http.NewRequest("POST", url, bytes.NewReader(bodyBytes))
	if err != nil {
		return []string{}
	}
	req.Header.Set("api-key", apiKey)
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return []string{}
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return []string{}
	}
	var result struct {
		Choices []struct {
			Message struct{ Content string } `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(body, &result); err != nil || len(result.Choices) == 0 {
		return []string{}
	}
	content := strings.TrimSpace(result.Choices[0].Message.Content)
	if strings.HasPrefix(content, "```") {
		content = strings.TrimPrefix(content, "```json")
		content = strings.TrimPrefix(content, "```")
		content = strings.TrimSuffix(content, "```")
		content = strings.TrimSpace(content)
	}
	var names []string
	if err := json.Unmarshal([]byte(content), &names); err != nil {
		return []string{}
	}
	if len(names) > 2 {
		names = names[:2]
	}
	return names
}
