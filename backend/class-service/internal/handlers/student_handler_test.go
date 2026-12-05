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
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func newStudentHandlerWithRepos(t *testing.T) (*handlers.StudentHandler, *repository.StudentRepo, *repository.ClassRepo, *repository.TeacherRepo) {
	t.Helper()

	db := setupTestDB(t)
	teacherRepo := repository.NewTeacherRepo(db)
	classRepo := repository.NewClassRepo(db)
	studentRepo := repository.NewStudentRepo(db)
	return handlers.NewStudentHandler(studentRepo, teacherRepo), studentRepo, classRepo, teacherRepo
}

func createTestClass(t *testing.T, classRepo *repository.ClassRepo, teacher *models.Teacher) *models.Class {
	t.Helper()

	class := &models.Class{
		TeacherID: teacher.ID,
		Name:      "Test Class",
		Subject:   "Science",
		Level:     "1",
	}
	if err := classRepo.Create(class); err != nil {
		t.Fatalf("create class: %v", err)
	}
	return class
}

func createTestStudent(t *testing.T, studentRepo *repository.StudentRepo, classID uuid.UUID, firstName, lastName string) *models.Student {
	t.Helper()

	student := &models.Student{
		FirstName: firstName,
		LastName:  lastName,
	}
	if err := studentRepo.Create(student, classID); err != nil {
		t.Fatalf("create student: %v", err)
	}
	return student
}

func TestStudentHandler_List_MissingClassID(t *testing.T) {
	handler, _, _, _ := newStudentHandlerWithRepos(t)

	req := httptest.NewRequest(http.MethodGet, "/api/students", nil)
	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusBadRequest {
		t.Fatalf("expected %d, got %d", http.StatusBadRequest, resp.Code)
	}
}

func TestStudentHandler_List_Empty(t *testing.T) {
	handler, _, classRepo, teacherRepo := newStudentHandlerWithRepos(t)
	teacher := seedTeacher(t, teacherRepo, "clerk-student-list-empty")
	class := createTestClass(t, classRepo, teacher)

	req := httptest.NewRequest(http.MethodGet, "/api/students?class_id="+class.ID.String(), nil)
	req.Header.Set("X-Clerk-User-ID", teacher.ClerkID)
	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusOK {
		t.Fatalf("expected %d, got %d", http.StatusOK, resp.Code)
	}

	var students []models.Student
	if err := json.NewDecoder(resp.Body).Decode(&students); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(students) != 0 {
		t.Fatalf("expected empty list, got %d", len(students))
	}
}

func TestStudentHandler_Create_HappyPath(t *testing.T) {
	handler, studentRepo, classRepo, teacherRepo := newStudentHandlerWithRepos(t)
	teacher := seedTeacher(t, teacherRepo, "clerk-student-create")
	class := createTestClass(t, classRepo, teacher)

	payload := map[string]any{
		"class_id":   class.ID.String(),
		"first_name": "Alex",
		"last_name":  "Rivera",
		"email":      "alex@example.com",
	}
	req := httptest.NewRequest(http.MethodPost, "/api/students", bytes.NewBuffer(jsonMarshal(t, payload)))
	req.Header.Set("X-Clerk-User-ID", teacher.ClerkID)
	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusCreated {
		t.Fatalf("expected %d, got %d", http.StatusCreated, resp.Code)
	}

	var student models.Student
	if err := json.NewDecoder(resp.Body).Decode(&student); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if student.FirstName != "Alex" || student.LastName != "Rivera" {
		t.Fatalf("unexpected student name %s %s", student.FirstName, student.LastName)
	}
	if student.Email == nil || *student.Email != "alex@example.com" {
		t.Fatalf("expected email %q, got %v", "alex@example.com", student.Email)
	}

	if _, err := studentRepo.FindByID(student.ID); err != nil {
		t.Fatalf("expected student to be persisted, got %v", err)
	}
}

func TestStudentHandler_Create_MissingFields(t *testing.T) {
	handler, _, classRepo, teacherRepo := newStudentHandlerWithRepos(t)
	teacher := seedTeacher(t, teacherRepo, "clerk-student-missing-fields")
	class := createTestClass(t, classRepo, teacher)

	payload := map[string]any{
		"class_id":   class.ID.String(),
		"first_name": "Mia",
	}
	req := httptest.NewRequest(http.MethodPost, "/api/students", bytes.NewBuffer(jsonMarshal(t, payload)))
	req.Header.Set("X-Clerk-User-ID", teacher.ClerkID)
	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusBadRequest {
		t.Fatalf("expected %d, got %d", http.StatusBadRequest, resp.Code)
	}
}

func TestStudentHandler_Get_NotFound(t *testing.T) {
	handler, _, _, teacherRepo := newStudentHandlerWithRepos(t)
	teacher := seedTeacher(t, teacherRepo, "clerk-student-get-missing")

	randomID := uuid.New().String()
	req := httptest.NewRequest(http.MethodGet, "/api/students/"+randomID, nil)
	req.Header.Set("X-Clerk-User-ID", teacher.ClerkID)
	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusNotFound {
		t.Fatalf("expected %d, got %d", http.StatusNotFound, resp.Code)
	}
}

func TestStudentHandler_Delete(t *testing.T) {
	handler, studentRepo, classRepo, teacherRepo := newStudentHandlerWithRepos(t)
	teacher := seedTeacher(t, teacherRepo, "clerk-student-delete")
	class := createTestClass(t, classRepo, teacher)
	student := createTestStudent(t, studentRepo, class.ID, "Jade", "Miller")

	req := httptest.NewRequest(http.MethodDelete, "/api/students/"+student.ID.String(), nil)
	req.Header.Set("X-Clerk-User-ID", teacher.ClerkID)
	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusNoContent {
		t.Fatalf("expected %d, got %d", http.StatusNoContent, resp.Code)
	}

	if _, err := studentRepo.FindByID(student.ID); err == nil || !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatalf("expected student deleted, got %v", err)
	}
}

func TestStudentHandler_Get_DeniesOtherTeacherStudent(t *testing.T) {
	handler, studentRepo, classRepo, teacherRepo := newStudentHandlerWithRepos(t)
	owner := seedTeacher(t, teacherRepo, "clerk-student-owner")
	other := seedTeacher(t, teacherRepo, "clerk-student-other")
	class := createTestClass(t, classRepo, owner)
	student := createTestStudent(t, studentRepo, class.ID, "Casey", "Jones")

	req := httptest.NewRequest(http.MethodGet, "/api/students/"+student.ID.String(), nil)
	req.Header.Set("X-Clerk-User-ID", other.ClerkID)
	resp := httptest.NewRecorder()
	handler.ServeHTTP(resp, req)

	if resp.Code != http.StatusNotFound {
		t.Fatalf("expected %d, got %d", http.StatusNotFound, resp.Code)
	}
}
