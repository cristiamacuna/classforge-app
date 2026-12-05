package handlers

import (
	"encoding/json"
	"net/http"

	"classforge/class-service/internal/repository"
)

type FeedbackHandler struct {
	repo *repository.FeedbackRepo
}

func NewFeedbackHandler(repo *repository.FeedbackRepo) *FeedbackHandler {
	return &FeedbackHandler{repo: repo}
}

// POST /api/feedback
func (h *FeedbackHandler) Create(w http.ResponseWriter, r *http.Request) {
	clerkID := clerkUserID(r)
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing user id")
		return
	}

	var body struct {
		Message  string `json:"message"`
		Category string `json:"category"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Message == "" {
		writeError(w, http.StatusBadRequest, "message is required")
		return
	}
	if body.Category == "" {
		body.Category = "general"
	}

	fb, err := h.repo.Create(clerkID, body.Message, body.Category)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save feedback")
		return
	}
	writeJSON(w, http.StatusCreated, fb)
}

// GET /api/admin/feedback?status=open
func (h *FeedbackHandler) List(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	items, err := h.repo.List(status)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list feedback")
		return
	}
	writeJSON(w, http.StatusOK, items)
}

// PATCH /api/admin/feedback/{id}
func (h *FeedbackHandler) UpdateStatus(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing id")
		return
	}

	var body struct {
		Status    string  `json:"status"`
		AdminNote *string `json:"admin_note"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Status == "" {
		writeError(w, http.StatusBadRequest, "status is required")
		return
	}

	fb, err := h.repo.UpdateStatus(id, body.Status, body.AdminNote)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update feedback")
		return
	}
	writeJSON(w, http.StatusOK, fb)
}
