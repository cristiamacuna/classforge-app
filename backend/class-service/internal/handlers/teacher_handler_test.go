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

func newTeacherHandlerWithRepo(t *testing.T) (*handlers.TeacherHandler, *repository.TeacherRepo) {
	t.Helper()

	db := setupTestDB(t)
	repo := repository.NewTeacherRepo(db)
	return handlers.NewTeacherHandler(repo), repo
}

func TestTeacherHandler_Me_Creates(t *testing.T) {
	handler, _ := newTeacherHandlerWithRepo(t)
	clerkID := "clerk-me-create"

	payload := map[string]string{
		"email":     "teacher-create@example.com",
		"full_name": "Create Teacher",
	}
	req := httptest.NewRequest(http.MethodPost, "/api/teachers/me", bytes.NewBuffer(jsonMarshal(t, payload)))
	req.Header.Set("X-Clerk-User-ID", clerkID)

	resp := httptest.NewRecorder()
	handler.Me(resp, req)

	if resp.Code != http.StatusOK {
		t.Fatalf("expected %d, got %d", http.StatusOK, resp.Code)
	}

	var teacher models.Teacher
	if err := json.NewDecoder(resp.Body).Decode(&teacher); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if teacher.Email != payload["email"] {
		t.Fatalf("expected email %q, got %q", payload["email"], teacher.Email)
	}
}

func TestTeacherHandler_Me_Idempotent(t *testing.T) {
	handler, _ := newTeacherHandlerWithRepo(t)
	clerkID := "clerk-me-idempotent"

	payload := map[string]string{
		"email":     "teacher-idempotent@example.com",
		"full_name": "Idempotent Teacher",
	}

	var firstID string
	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/teachers/me", bytes.NewBuffer(jsonMarshal(t, payload)))
		req.Header.Set("X-Clerk-User-ID", clerkID)

		resp := httptest.NewRecorder()
		handler.Me(resp, req)

		if resp.Code != http.StatusOK {
			t.Fatalf("expected %d, got %d", http.StatusOK, resp.Code)
		}

		var teacher models.Teacher
		if err := json.NewDecoder(resp.Body).Decode(&teacher); err != nil {
			t.Fatalf("decode response: %v", err)
		}
		if firstID == "" {
			firstID = teacher.ID.String()
		} else if teacher.ID.String() != firstID {
			t.Fatalf("expected id %s, got %s", firstID, teacher.ID.String())
		}
	}
}

func TestTeacherHandler_Me_MissingClerkID(t *testing.T) {
	handler, _ := newTeacherHandlerWithRepo(t)

	payload := map[string]string{
		"email":     "teacher-noheader@example.com",
		"full_name": "No Header",
	}
	req := httptest.NewRequest(http.MethodPost, "/api/teachers/me", bytes.NewBuffer(jsonMarshal(t, payload)))

	resp := httptest.NewRecorder()
	handler.Me(resp, req)

	if resp.Code != http.StatusUnauthorized {
		t.Fatalf("expected %d, got %d", http.StatusUnauthorized, resp.Code)
	}
}
