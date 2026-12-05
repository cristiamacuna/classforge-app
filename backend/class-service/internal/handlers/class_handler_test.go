package handlers_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	handlers "classforge/class-service/internal/handlers"
	"classforge/class-service/internal/models"
	"classforge/class-service/internal/repository"
	"gorm.io/gorm"
)

func newClassHandlerWithRepos(t *testing.T) (*handlers.ClassHandler, *repository.ClassRepo, *repository.TeacherRepo) {
	t.Helper()

	db := setupTestDB(t)
	teacherRepo := repository.NewTeacherRepo(db)
	classRepo := repository.NewClassRepo(db)
	return handlers.NewClassHandler(classRepo, teacherRepo), classRepo, teacherRepo
}

func TestClassHandler_List_Empty(t *testing.T) {
	handler, _, teacherRepo := newClassHandlerWithRepos(t)
	teacher := seedTeacher(t, teacherRepo, "clerk-list-empty")

	req := httptest.NewRequest(http.MethodGet, "/api/classes", nil)
	req.Header.Set("X-Clerk-User-ID", teacher.ClerkID)

	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusOK {
		t.Fatalf("expected %d, got %d", http.StatusOK, resp.Code)
	}

	var classes []models.Class
	if err := json.NewDecoder(resp.Body).Decode(&classes); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(classes) != 0 {
		t.Fatalf("expected zero classes, got %d", len(classes))
	}
}

func TestClassHandler_Create_And_List(t *testing.T) {
	handler, _, teacherRepo := newClassHandlerWithRepos(t)
	teacher := seedTeacher(t, teacherRepo, "clerk-create-list")

	payload := map[string]string{
		"name":    "Geometry",
		"subject": "Mathematics",
		"level":   "9",
	}
	req := httptest.NewRequest(http.MethodPost, "/api/classes", bytes.NewBuffer(jsonMarshal(t, payload)))
	req.Header.Set("X-Clerk-User-ID", teacher.ClerkID)

	created := httptest.NewRecorder()
	handler.ServeHTTP(created, req)

	if created.Code != http.StatusCreated {
		t.Fatalf("expected %d, got %d", http.StatusCreated, created.Code)
	}

	var classResp models.Class
	if err := json.NewDecoder(created.Body).Decode(&classResp); err != nil {
		t.Fatalf("decode create response: %v", err)
	}
	if classResp.Name != payload["name"] {
		t.Fatalf("expected name %q, got %q", payload["name"], classResp.Name)
	}
	if classResp.Level != payload["level"] {
		t.Fatalf("expected level %q, got %q", payload["level"], classResp.Level)
	}

	listReq := httptest.NewRequest(http.MethodGet, "/api/classes", nil)
	listReq.Header.Set("X-Clerk-User-ID", teacher.ClerkID)
	listResp := httptest.NewRecorder()
	handler.ServeHTTP(listResp, listReq)

	if listResp.Code != http.StatusOK {
		t.Fatalf("expected %d, got %d", http.StatusOK, listResp.Code)
	}

	var classes []models.Class
	if err := json.NewDecoder(listResp.Body).Decode(&classes); err != nil {
		t.Fatalf("decode list response: %v", err)
	}
	if len(classes) != 1 {
		t.Fatalf("expected 1 class, got %d", len(classes))
	}
	if classes[0].ID != classResp.ID {
		t.Fatalf("expected list to return created class id %s", classResp.ID)
	}
}

func TestClassHandler_Create_MissingName(t *testing.T) {
	handler, _, teacherRepo := newClassHandlerWithRepos(t)
	teacher := seedTeacher(t, teacherRepo, "clerk-create-missing-name")

	payload := map[string]string{
		"level": "10",
	}
	req := httptest.NewRequest(http.MethodPost, "/api/classes", bytes.NewBuffer(jsonMarshal(t, payload)))
	req.Header.Set("X-Clerk-User-ID", teacher.ClerkID)

	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusBadRequest {
		t.Fatalf("expected %d, got %d", http.StatusBadRequest, resp.Code)
	}
}

func TestClassHandler_Get_NotFound(t *testing.T) {
	handler, _, teacherRepo := newClassHandlerWithRepos(t)
	teacher := seedTeacher(t, teacherRepo, "clerk-get-404")

	req := httptest.NewRequest(http.MethodGet, "/api/classes/00000000-0000-0000-0000-000000000001", nil)
	req.Header.Set("X-Clerk-User-ID", teacher.ClerkID)

	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusNotFound {
		t.Fatalf("expected %d, got %d", http.StatusNotFound, resp.Code)
	}
}

func TestClassHandler_Delete(t *testing.T) {
	handler, classRepo, teacherRepo := newClassHandlerWithRepos(t)
	teacher := seedTeacher(t, teacherRepo, "clerk-delete")

	class := &models.Class{
		TeacherID: teacher.ID,
		Name:      "History",
		Level:     "11",
	}
	if err := classRepo.Create(class); err != nil {
		t.Fatalf("create class: %v", err)
	}

	req := httptest.NewRequest(http.MethodDelete, "/api/classes/"+class.ID.String(), nil)
	req.Header.Set("X-Clerk-User-ID", teacher.ClerkID)

	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusNoContent {
		t.Fatalf("expected %d, got %d", http.StatusNoContent, resp.Code)
	}

	if _, err := classRepo.FindByID(class.ID); err == nil || !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatalf("expected class to be deleted, got err %v", err)
	}
}

func TestClassHandler_Get_DeniesOtherTeacherClass(t *testing.T) {
	handler, classRepo, teacherRepo := newClassHandlerWithRepos(t)
	owner := seedTeacher(t, teacherRepo, "clerk-class-owner")
	other := seedTeacher(t, teacherRepo, "clerk-class-other")

	class := &models.Class{
		TeacherID: owner.ID,
		Name:      "Private Class",
		Level:     "B1",
	}
	if err := classRepo.Create(class); err != nil {
		t.Fatalf("create class: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/classes/"+class.ID.String(), nil)
	req.Header.Set("X-Clerk-User-ID", other.ClerkID)
	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusNotFound {
		t.Fatalf("expected %d, got %d", http.StatusNotFound, resp.Code)
	}
}

func jsonMarshal(t *testing.T, v any) []byte {
	t.Helper()
	buf, err := json.Marshal(v)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	return buf
}
