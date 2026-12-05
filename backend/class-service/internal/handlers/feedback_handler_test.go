package handlers_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	handlers "classforge/class-service/internal/handlers"
	"classforge/class-service/internal/models"
	"classforge/class-service/internal/repository"
)

func newFeedbackHandler(t *testing.T) (*handlers.FeedbackHandler, *repository.FeedbackRepo) {
	t.Helper()

	db := setupTestDB(t)
	repo := repository.NewFeedbackRepo(db)
	return handlers.NewFeedbackHandler(repo), repo
}

func TestFeedbackHandler_Create_MissingClerkID(t *testing.T) {
	handler, _ := newFeedbackHandler(t)

	payload := map[string]string{"message": "need help"}
	req := httptest.NewRequest(http.MethodPost, "/api/feedback", bytes.NewBuffer(jsonMarshal(t, payload)))
	resp := httptest.NewRecorder()
	handler.Create(resp, req)

	if resp.Code != http.StatusUnauthorized {
		t.Fatalf("expected %d, got %d", http.StatusUnauthorized, resp.Code)
	}
}

func TestFeedbackHandler_Create_MissingMessage(t *testing.T) {
	handler, _ := newFeedbackHandler(t)

	payload := map[string]string{"category": "feedback"}
	req := httptest.NewRequest(http.MethodPost, "/api/feedback", bytes.NewBuffer(jsonMarshal(t, payload)))
	req.Header.Set("X-Clerk-User-ID", "clerk-missing-message")

	resp := httptest.NewRecorder()
	handler.Create(resp, req)

	if resp.Code != http.StatusBadRequest {
		t.Fatalf("expected %d, got %d", http.StatusBadRequest, resp.Code)
	}
}

func TestFeedbackHandler_Create_DefaultsCategory(t *testing.T) {
	handler, _ := newFeedbackHandler(t)

	payload := map[string]string{"message": "this is great"}
	req := httptest.NewRequest(http.MethodPost, "/api/feedback", bytes.NewBuffer(jsonMarshal(t, payload)))
	req.Header.Set("X-Clerk-User-ID", "clerk-default-category")

	resp := httptest.NewRecorder()
	handler.Create(resp, req)

	if resp.Code != http.StatusCreated {
		t.Fatalf("expected %d, got %d", http.StatusCreated, resp.Code)
	}

	var fb models.Feedback
	if err := json.NewDecoder(resp.Body).Decode(&fb); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if fb.Category != "general" {
		t.Fatalf("expected category general, got %s", fb.Category)
	}
	if fb.ClerkID != "clerk-default-category" {
		t.Fatalf("expected clerk_id %s, got %s", "clerk-default-category", fb.ClerkID)
	}
}

func TestFeedbackHandler_List_All(t *testing.T) {
	handler, repo := newFeedbackHandler(t)
	if _, err := repo.Create("clerk-feedback-1", "first note", "bug"); err != nil {
		t.Fatalf("seed feedback: %v", err)
	}
	if _, err := repo.Create("clerk-feedback-2", "second note", "praise"); err != nil {
		t.Fatalf("seed feedback: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/admin/feedback", nil)
	resp := httptest.NewRecorder()
	handler.List(resp, req)

	if resp.Code != http.StatusOK {
		t.Fatalf("expected %d, got %d", http.StatusOK, resp.Code)
	}

	var items []models.Feedback
	if err := json.NewDecoder(resp.Body).Decode(&items); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(items) != 2 {
		t.Fatalf("expected 2 items, got %d", len(items))
	}
	if items[0].Message != "second note" {
		t.Fatalf("expected newest entry first, got %s", items[0].Message)
	}
}
