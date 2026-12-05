package handlers

import (
	"encoding/json"
	"net/http"

	"classforge/class-service/internal/models"
	"classforge/class-service/internal/repository"
)

type UsageHandler struct{ repo *repository.UsageRepo }

func NewUsageHandler(repo *repository.UsageRepo) *UsageHandler { return &UsageHandler{repo: repo} }

func (h *UsageHandler) Record(w http.ResponseWriter, r *http.Request) {
	var e models.AIUsageEvent
	if err := json.NewDecoder(r.Body).Decode(&e); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if e.TeacherClerkID == "" || e.Service == "" || e.Feature == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "teacher_clerk_id, service, feature required"})
		return
	}
	if err := h.repo.Record(&e); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"ok": "true"})
}

func (h *UsageHandler) Summary(w http.ResponseWriter, r *http.Request) {
	rows, err := h.repo.Summary()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, rows)
}

func (h *UsageHandler) TeacherBreakdown(w http.ResponseWriter, r *http.Request) {
	clerkID := r.PathValue("clerkID")
	rows, err := h.repo.FeatureBreakdown(clerkID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, rows)
}
