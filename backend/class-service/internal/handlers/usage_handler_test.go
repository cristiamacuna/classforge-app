package handlers_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	handlers "classforge/class-service/internal/handlers"
	"classforge/class-service/internal/repository"
)

func newUsageHandler(t *testing.T) (*handlers.UsageHandler, *repository.UsageRepo) {
	t.Helper()

	db := setupTestDB(t)
	repo := repository.NewUsageRepo(db)
	return handlers.NewUsageHandler(repo), repo
}

func TestUsageHandler_Record_HappyPath(t *testing.T) {
	handler, repo := newUsageHandler(t)

	payload := map[string]any{
		"teacher_clerk_id":  "clerk-usage",
		"service":           "llm",
		"feature":           "summary",
		"prompt_tokens":     10,
		"completion_tokens": 5,
		"audio_seconds":     3,
	}
	req := httptest.NewRequest(http.MethodPost, "/api/usage", bytes.NewBuffer(jsonMarshal(t, payload)))
	resp := httptest.NewRecorder()
	handler.Record(resp, req)

	if resp.Code != http.StatusCreated {
		t.Fatalf("expected %d, got %d", http.StatusCreated, resp.Code)
	}

	var body map[string]string
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body["ok"] != "true" {
		t.Fatalf("expected ok response, got %v", body)
	}

	rows, err := repo.Summary()
	if err != nil {
		t.Fatalf("summary: %v", err)
	}
	if len(rows) != 1 || rows[0].TeacherClerkID != "clerk-usage" {
		t.Fatalf("expected summary for clerk-usage, got %+v", rows)
	}
}

func TestUsageHandler_Record_MissingFields(t *testing.T) {
	handler, _ := newUsageHandler(t)

	payload := map[string]any{
		"service": "speech",
		"feature": "transcribe",
	}
	req := httptest.NewRequest(http.MethodPost, "/api/usage", bytes.NewBuffer(jsonMarshal(t, payload)))
	resp := httptest.NewRecorder()
	handler.Record(resp, req)

	if resp.Code != http.StatusBadRequest {
		t.Fatalf("expected %d, got %d", http.StatusBadRequest, resp.Code)
	}
}

func TestUsageHandler_Summary_Empty(t *testing.T) {
	handler, _ := newUsageHandler(t)

	req := httptest.NewRequest(http.MethodGet, "/api/usage/summary", nil)
	resp := httptest.NewRecorder()
	handler.Summary(resp, req)

	if resp.Code != http.StatusOK {
		t.Fatalf("expected %d, got %d", http.StatusOK, resp.Code)
	}

	var rows []repository.TeacherSummary
	if err := json.NewDecoder(resp.Body).Decode(&rows); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(rows) != 0 {
		t.Fatalf("expected empty summary, got %d rows", len(rows))
	}
}
