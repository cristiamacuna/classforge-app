package handlers

import (
	"encoding/json"
	"net/http"
	"strings"

	"classforge/ai-service/internal/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type ResourceHandler struct {
	db *gorm.DB
}

func NewResourceHandler(db *gorm.DB) *ResourceHandler {
	return &ResourceHandler{db: db}
}

func (h *ResourceHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/resources")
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
	case http.MethodDelete:
		h.delete(w, r, id)
	default:
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

// GET /api/resources?class_id={id}&type={type}
func (h *ResourceHandler) list(w http.ResponseWriter, r *http.Request) {
	clerkID := r.Header.Get("X-Clerk-User-ID")
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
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
	ok, err := teacherOwnsClass(h.db, clerkID, classID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize class")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "class not found")
		return
	}

	q := h.db.Where("class_id = ?", classID)
	if t := r.URL.Query().Get("type"); t != "" {
		q = q.Where("type = ?", t)
	}

	var resources []models.GeneratedResource
	if err := q.Order("created_at DESC").Find(&resources).Error; err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch resources")
		return
	}

	writeJSON(w, http.StatusOK, resources)
}

// POST /api/resources — store a generated resource
func (h *ResourceHandler) create(w http.ResponseWriter, r *http.Request) {
	clerkID := r.Header.Get("X-Clerk-User-ID")
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	var body struct {
		ClassID string       `json:"class_id"`
		Type    string       `json:"type"`
		Topic   string       `json:"topic"`
		Content models.JSONB `json:"content"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	classID, err := uuid.Parse(body.ClassID)
	if err != nil || body.Type == "" || body.Topic == "" {
		writeError(w, http.StatusBadRequest, "class_id, type, and topic are required")
		return
	}
	ok, err := teacherOwnsClass(h.db, clerkID, classID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize class")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "class not found")
		return
	}

	validTypes := map[string]bool{"presentation": true, "activity": true, "quiz": true}
	if !validTypes[body.Type] {
		writeError(w, http.StatusBadRequest, "type must be one of: presentation, activity, quiz")
		return
	}

	resource := &models.GeneratedResource{
		ClassID: classID,
		Type:    body.Type,
		Topic:   body.Topic,
		Content: body.Content,
	}
	if err := h.db.Create(resource).Error; err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save resource")
		return
	}

	writeJSON(w, http.StatusCreated, resource)
}

// GET /api/resources/{id}
func (h *ResourceHandler) get(w http.ResponseWriter, r *http.Request, rawID string) {
	clerkID := r.Header.Get("X-Clerk-User-ID")
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	id, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid resource id")
		return
	}

	ok, err := teacherOwnsResource(h.db, clerkID, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize resource")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "resource not found")
		return
	}

	var resource models.GeneratedResource
	if err := h.db.First(&resource, "id = ?", id).Error; err != nil {
		writeError(w, http.StatusNotFound, "resource not found")
		return
	}

	writeJSON(w, http.StatusOK, resource)
}

// DELETE /api/resources/{id}
func (h *ResourceHandler) delete(w http.ResponseWriter, r *http.Request, rawID string) {
	clerkID := r.Header.Get("X-Clerk-User-ID")
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	id, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid resource id")
		return
	}

	ok, err := teacherOwnsResource(h.db, clerkID, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize resource")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "resource not found")
		return
	}

	if err := h.db.Delete(&models.GeneratedResource{}, "id = ?", id).Error; err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete resource")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
