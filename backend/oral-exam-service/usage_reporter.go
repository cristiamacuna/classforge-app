package main

import (
	"bytes"
	"encoding/json"
	"log"
	"net/http"
	"os"
)

type usageEvent struct {
	TeacherClerkID   string `json:"teacher_clerk_id"`
	Service          string `json:"service"`
	Feature          string `json:"feature"`
	PromptTokens     int    `json:"prompt_tokens"`
	CompletionTokens int    `json:"completion_tokens"`
	AudioSeconds     int    `json:"audio_seconds"`
}

func reportUsage(teacherClerkID, feature string, promptTokens, completionTokens, audioSeconds int) {
	classServiceURL := os.Getenv("CLASS_SERVICE_URL")
	if classServiceURL == "" || teacherClerkID == "" {
		return
	}
	go func() {
		evt := usageEvent{
			TeacherClerkID:   teacherClerkID,
			Service:          "oral-exam-service",
			Feature:          feature,
			PromptTokens:     promptTokens,
			CompletionTokens: completionTokens,
			AudioSeconds:     audioSeconds,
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
