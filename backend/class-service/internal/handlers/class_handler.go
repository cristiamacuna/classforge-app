package handlers

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"classforge/class-service/internal/models"
	"classforge/class-service/internal/repository"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type ClassHandler struct {
	classRepo   *repository.ClassRepo
	teacherRepo *repository.TeacherRepo
}

func NewClassHandler(classRepo *repository.ClassRepo, teacherRepo *repository.TeacherRepo) *ClassHandler {
	return &ClassHandler{classRepo: classRepo, teacherRepo: teacherRepo}
}

// ServeHTTP routes /api/classes and /api/classes/{id}
func (h *ClassHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Extract optional {id} from path: /api/classes/{id}/...
	path := strings.TrimPrefix(r.URL.Path, "/api/classes")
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

func (h *ClassHandler) getTeacher(r *http.Request) (*models.Teacher, error) {
	return h.teacherRepo.FindByClerkID(clerkUserID(r))
}

// GET /api/classes — list all classes for the authenticated teacher
func (h *ClassHandler) list(w http.ResponseWriter, r *http.Request) {
	teacher, err := h.getTeacher(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "teacher not found")
		return
	}

	classes, err := h.classRepo.ListByTeacher(teacher.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch classes")
		return
	}

	writeJSON(w, http.StatusOK, classes)
}

// POST /api/classes — create a new class
func (h *ClassHandler) create(w http.ResponseWriter, r *http.Request) {
	teacher, err := h.getTeacher(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "teacher not found — call POST /api/teachers/me first")
		return
	}

	var body struct {
		Name        string  `json:"name"`
		Level       string  `json:"level"`
		Topic       *string `json:"topic"`
		Description *string `json:"description"`
		StartDate   *string `json:"start_date"`
		EndDate     *string `json:"end_date"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Name == "" || body.Level == "" {
		writeError(w, http.StatusBadRequest, "name and level are required")
		return
	}

	class := &models.Class{
		TeacherID:   teacher.ID,
		Name:        body.Name,
		Level:       body.Level,
		Topic:       body.Topic,
		Description: body.Description,
	}
	if body.StartDate != nil && *body.StartDate != "" {
		if t, err := time.Parse(time.RFC3339, *body.StartDate); err == nil {
			class.StartDate = &t
		} else if t, err := time.Parse("2006-01-02", *body.StartDate); err == nil {
			class.StartDate = &t
		}
	}
	if body.EndDate != nil && *body.EndDate != "" {
		if t, err := time.Parse(time.RFC3339, *body.EndDate); err == nil {
			class.EndDate = &t
		} else if t, err := time.Parse("2006-01-02", *body.EndDate); err == nil {
			class.EndDate = &t
		}
	}
	if err := h.classRepo.Create(class); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create class")
		return
	}

	writeJSON(w, http.StatusCreated, class)
}

// GET /api/classes/{id}
func (h *ClassHandler) get(w http.ResponseWriter, r *http.Request, rawID string) {
	id, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid class id")
		return
	}

	class, err := h.classRepo.FindByID(id)
	if err != nil {
		writeError(w, http.StatusNotFound, "class not found")
		return
	}
	teacher, err := h.getTeacher(r)
	if err != nil || class.TeacherID != teacher.ID {
		writeError(w, http.StatusNotFound, "class not found")
		return
	}

	writeJSON(w, http.StatusOK, class)
}

// PUT /api/classes/{id}
func (h *ClassHandler) update(w http.ResponseWriter, r *http.Request, rawID string) {
	id, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid class id")
		return
	}

	teacher, err := h.getTeacher(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "teacher not found")
		return
	}

	class, err := h.classRepo.FindByIDForTeacher(id, teacher.ID)
	if err != nil {
		writeError(w, http.StatusNotFound, "class not found")
		return
	}

	var body struct {
		Name         *string `json:"name"`
		Level        *string `json:"level"`
		Topic        *string `json:"topic"`
		Description  *string `json:"description"`
		StartDate    *string `json:"start_date"`
		EndDate      *string `json:"end_date"`
		EndedAt      *string `json:"ended_at"`
		ClearEndedAt bool    `json:"clear_ended_at"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if body.Name != nil {
		class.Name = *body.Name
	}
	if body.Level != nil {
		class.Level = *body.Level
	}
	if body.Topic != nil {
		class.Topic = body.Topic
	}
	if body.Description != nil {
		class.Description = body.Description
	}
	if body.StartDate != nil {
		if *body.StartDate == "" {
			class.StartDate = nil
		} else if t, err := time.Parse(time.RFC3339, *body.StartDate); err == nil {
			class.StartDate = &t
		} else if t, err := time.Parse("2006-01-02", *body.StartDate); err == nil {
			class.StartDate = &t
		}
	}
	if body.EndDate != nil {
		if *body.EndDate == "" {
			class.EndDate = nil
		} else if t, err := time.Parse(time.RFC3339, *body.EndDate); err == nil {
			class.EndDate = &t
		} else if t, err := time.Parse("2006-01-02", *body.EndDate); err == nil {
			class.EndDate = &t
		}
	}
	if body.EndedAt != nil {
		if *body.EndedAt == "" {
			class.EndedAt = nil
		} else if t, err := time.Parse(time.RFC3339, *body.EndedAt); err == nil {
			class.EndedAt = &t
		}
	}
	if body.ClearEndedAt {
		class.EndedAt = nil
	}

	if err := h.classRepo.Update(class); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update class")
		return
	}

	writeJSON(w, http.StatusOK, class)
}

// DELETE /api/classes/{id}
func (h *ClassHandler) delete(w http.ResponseWriter, r *http.Request, rawID string) {
	id, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid class id")
		return
	}

	teacher, err := h.getTeacher(r)
	if err != nil {
		writeError(w, http.StatusNotFound, "teacher not found")
		return
	}

	if err := h.classRepo.DeleteForTeacher(id, teacher.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete class")
		return
	}
	if _, err := h.classRepo.FindByIDForTeacher(id, teacher.ID); err == nil {
		writeError(w, http.StatusInternalServerError, "failed to delete class")
		return
	} else if err != gorm.ErrRecordNotFound {
		writeError(w, http.StatusInternalServerError, "failed to delete class")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
