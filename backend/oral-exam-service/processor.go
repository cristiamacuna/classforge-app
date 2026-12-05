package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
)

// RunProcessor is the entry point when PROCESSOR_MODE=true.
// It reads exam parameters from env vars, runs the pipeline, and POSTs
// the result back to the oral-exam-service via the /complete callback.
func RunProcessor() {
	// Initialize blob storage so the pipeline can download audio from Azure Blob
	connStr := os.Getenv("AZURE_STORAGE_CONNECTION_STRING")
	blobContainer := os.Getenv("AZURE_STORAGE_CONTAINER")
	if connStr != "" && blobContainer != "" {
		if err := InitBlobStorage(connStr, blobContainer); err != nil {
			log.Fatalf("[processor] blob storage init failed: %v", err)
		}
		log.Printf("[processor] Blob storage initialized — container: %s", blobContainer)
	} else {
		log.Printf("[processor] Warning: AZURE_STORAGE_CONNECTION_STRING not set — audio must be a local path")
	}

	examID := requireEnv("EXAM_ID")
	audioRef := requireEnv("AUDIO_REF")
	callbackURL := requireEnv("CALLBACK_URL")
	jobSecret := getenv("JOB_SECRET", "")
	speechKey := requireEnv("SPEECH_KEY")
	region := requireEnv("SPEECH_REGION")
	openAIEndpoint := getenv("AZURE_OPENAI_ENDPOINT", "")
	openAIKey := getenv("AZURE_OPENAI_API_KEY", getenv("OPENAI_API_KEY", ""))
	whisperDeployment := getenv("AZURE_OPENAI_TRANSCRIPTION_DEPLOYMENT", "gpt-4o-transcribe")
	openAIDeployment := getenv("AZURE_OPENAI_DEPLOYMENT", "gpt-4o")
	openAIMiniDeployment := getenv("AZURE_OPENAI_MINI_DEPLOYMENT", "gpt-4o-mini")
	openAIVersion := getenv("AZURE_OPENAI_API_VERSION", "2024-02-01")
	transcriptionAPIVersion := getenv("AZURE_OPENAI_TRANSCRIPTION_API_VERSION", openAIVersion)
	teacherClerkID := getenv("TEACHER_CLERK_ID", "")

	speakersExpected := 0
	fmt.Sscanf(getenv("SPEAKERS_EXPECTED", "0"), "%d", &speakersExpected)

	var excludedSegments []TimeSegment
	if raw := os.Getenv("EXCLUDED_SEGMENTS"); raw != "" {
		if err := json.Unmarshal([]byte(raw), &excludedSegments); err != nil {
			log.Printf("[processor] warning: could not parse EXCLUDED_SEGMENTS: %v", err)
		}
	}

	pipeline := NewPipeline(nil, speechKey, region, openAIEndpoint, openAIKey, whisperDeployment, openAIDeployment, openAIMiniDeployment, openAIVersion, transcriptionAPIVersion)

	log.Printf("[processor] Starting exam %s", examID)
	log.Printf(
		"[processor] Azure OpenAI transcription config — endpoint_host=%s deployment=%s api_version=%s",
		endpointHostForLog(openAIEndpoint),
		whisperDeployment,
		transcriptionAPIVersion,
	)
	transcripts, scores, suggestedNames, usageCounts, computeErr := pipeline.Compute(audioRef, speakersExpected, excludedSegments, teacherClerkID)

	var payload map[string]interface{}
	if computeErr != nil {
		log.Printf("[processor] Compute failed: %v", computeErr)
		payload = map[string]interface{}{"error": computeErr.Error()}
	} else {
		audioSeconds := 0
		if len(transcripts) > 0 {
			last := transcripts[len(transcripts)-1]
			audioSeconds = int((last.OffsetMs + last.DurationMs) / 1000)
		}
		payload = map[string]interface{}{
			"transcripts":               transcripts,
			"scores":                    scores,
			"teacher_clerk_id":          teacherClerkID,
			"audio_seconds":             audioSeconds,
			"language_assessment_count": usageCounts["language_assessment"],
			"suggested_names":           suggestedNames,
		}
	}

	body, _ := json.Marshal(payload)
	url := fmt.Sprintf("%s/api/exams/%s/complete", callbackURL, examID)
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		log.Printf("[processor] build request failed: %v", err)
		os.Exit(1)
	}
	req.Header.Set("Content-Type", "application/json")
	if jobSecret != "" {
		req.Header.Set("X-Job-Secret", jobSecret)
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		log.Printf("[processor] callback failed: %v", err)
		os.Exit(1)
	}
	resp.Body.Close()

	if resp.StatusCode >= 300 {
		log.Printf("[processor] callback returned %d", resp.StatusCode)
		os.Exit(1)
	}

	log.Printf("[processor] Exam %s completed, callback sent", examID)
	if computeErr != nil {
		os.Exit(1)
	}
}

func requireEnv(key string) string {
	v := os.Getenv(key)
	if v == "" {
		log.Fatalf("[processor] required env var %s is not set", key)
	}
	return v
}
