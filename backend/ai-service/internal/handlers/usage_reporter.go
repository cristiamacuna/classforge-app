package handlers

import (
	"bytes"
	"encoding/json"
	"log"
	"net/http"
	"os"
)

// usageEvent mirrors the AIUsageEvent fields accepted by class-service POST /api/internal/usage.
type usageEvent struct {
	TeacherClerkID   string `json:"teacher_clerk_id"`
	Service          string `json:"service"`
	Feature          string `json:"feature"`
	PromptTokens     int    `json:"prompt_tokens"`
	CompletionTokens int    `json:"completion_tokens"`
	AudioSeconds     int    `json:"audio_seconds"`
}

// reportUsage sends a usage event to class-service in a background goroutine.
// It is fire-and-forget: failures are only logged, never propagated.
func reportUsage(teacherClerkID, feature string, promptTokens, completionTokens int) {
	classServiceURL := os.Getenv("CLASS_SERVICE_URL")
	if classServiceURL == "" || teacherClerkID == "" {
		return
	}
	go func() {
		evt := usageEvent{
			TeacherClerkID:   teacherClerkID,
			Service:          "ai-service",
			Feature:          feature,
			PromptTokens:     promptTokens,
			CompletionTokens: completionTokens,
		}
		body, _ := json.Marshal(evt)
		resp, err := http.Post(classServiceURL+"/api/internal/usage", "application/json", bytes.NewReader(body))
		if err != nil {
			log.Printf("[usage] report failed: %v", err)
			return
		}
		resp.Body.Close()
	}()
}
