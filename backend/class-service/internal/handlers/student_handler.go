package handlers

import (
	"encoding/json"
	"net/http"
	"strings"

	"classforge/class-service/internal/models"
	"classforge/class-service/internal/repository"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type StudentHandler struct {
	studentRepo *repository.StudentRepo
	teacherRepo *repository.TeacherRepo
}

func NewStudentHandler(studentRepo *repository.StudentRepo, teacherRepo *repository.TeacherRepo) *StudentHandler {
	return &StudentHandler{studentRepo: studentRepo, teacherRepo: teacherRepo}
}

// ServeHTTP routes /api/students and /api/students/{id}
func (h *StudentHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/students")
	path = strings.TrimPrefix(path, "/")
	id := strings.SplitN(path, "/", 2)[0]

	if id == "" {
		switch r.Method {
		case http.MethodGet:
			h.list(w, r)
		case http.MethodPost:
			h.create(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	switch r.Method {
	case http.MethodGet:
		h.get(w, r, id)
	case http.MethodPut:
		h.update(w, r, id)
	case http.MethodDelete:
		h.delete(w, r, id)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (h *StudentHandler) getTeacherID(r *http.Request) (uuid.UUID, error) {
	teacher, err := h.teacherRepo.FindByClerkID(clerkUserID(r))
	if err != nil {
		return uuid.Nil, err
	}
	return teacher.ID, nil
}

// GET /api/students?class_id={classID}
func (h *StudentHandler) list(w http.ResponseWriter, r *http.Request) {
	rawClassID := r.URL.Query().Get("class_id")
	if rawClassID == "" {
		writeError(w, http.StatusBadRequest, "class_id query param is required")
		return
	}

	classID, err := uuid.Parse(rawClassID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid class_id")
		return
	}

	teacherID, err := h.getTeacherID(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "teacher not found")
		return
	}

	students, err := h.studentRepo.ListByClassForTeacher(classID, teacherID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch students")
		return
	}

	writeJSON(w, http.StatusOK, students)
}

// POST /api/students
func (h *StudentHandler) create(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ClassID   string  `json:"class_id"`
		FirstName string  `json:"first_name"`
		LastName  string  `json:"last_name"`
		Email     *string `json:"email"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	classID, err := uuid.Parse(body.ClassID)
	if err != nil || body.FirstName == "" || body.LastName == "" {
		writeError(w, http.StatusBadRequest, "class_id, first_name, and last_name are required")
		return
	}

	teacherID, err := h.getTeacherID(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "teacher not found")
		return
	}

	student := &models.Student{
		FirstName: body.FirstName,
		LastName:  body.LastName,
		Email:     body.Email,
	}
	if err := h.studentRepo.CreateForTeacher(student, classID, teacherID); err != nil {
		if err == gorm.ErrRecordNotFound {
			writeError(w, http.StatusNotFound, "class not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to create student")
		return
	}

	writeJSON(w, http.StatusCreated, student)
}

// GET /api/students/{id}
func (h *StudentHandler) get(w http.ResponseWriter, r *http.Request, rawID string) {
	id, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid student id")
		return
	}

	teacherID, err := h.getTeacherID(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "teacher not found")
		return
	}

	student, err := h.studentRepo.FindByIDForTeacher(id, teacherID)
	if err != nil {
		writeError(w, http.StatusNotFound, "student not found")
		return
	}

	writeJSON(w, http.StatusOK, student)
}

// PUT /api/students/{id}
func (h *StudentHandler) update(w http.ResponseWriter, r *http.Request, rawID string) {
	id, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid student id")
		return
	}

	teacherID, err := h.getTeacherID(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "teacher not found")
		return
	}

	student, err := h.studentRepo.FindByIDForTeacher(id, teacherID)
	if err != nil {
		writeError(w, http.StatusNotFound, "student not found")
		return
	}

	var body struct {
		FirstName *string `json:"first_name"`
		LastName  *string `json:"last_name"`
		Email     *string `json:"email"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if body.FirstName != nil {
		student.FirstName = *body.FirstName
	}
	if body.LastName != nil {
		student.LastName = *body.LastName
	}
	if body.Email != nil {
		student.Email = body.Email
	}

	if err := h.studentRepo.UpdateForTeacher(student, teacherID); err != nil {
		if err == gorm.ErrRecordNotFound {
			writeError(w, http.StatusNotFound, "student not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to update student")
		return
	}

	writeJSON(w, http.StatusOK, student)
}

// DELETE /api/students/{id}
func (h *StudentHandler) delete(w http.ResponseWriter, r *http.Request, rawID string) {
	id, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid student id")
		return
	}

	teacherID, err := h.getTeacherID(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "teacher not found")
		return
	}

	if err := h.studentRepo.DeleteForTeacher(id, teacherID); err != nil {
		if err == gorm.ErrRecordNotFound {
			writeError(w, http.StatusNotFound, "student not found")
			return
		}
		writeError(w, http.StatusInternalServerError, "failed to delete student")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
