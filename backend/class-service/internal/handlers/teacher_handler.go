package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"

	"classforge/class-service/internal/repository"
)

type TeacherHandler struct {
	repo *repository.TeacherRepo
}

func NewTeacherHandler(repo *repository.TeacherRepo) *TeacherHandler {
	return &TeacherHandler{repo: repo}
}

// POST /api/teachers/me — create or return the teacher record for the authenticated user
func (h *TeacherHandler) Me(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}

	clerkID := clerkUserID(r)
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing user id")
		return
	}

	var body struct {
		Email    string `json:"email"`
		FullName string `json:"full_name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	teacher, err := h.repo.FindOrCreate(clerkID, body.Email, body.FullName)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to find or create teacher")
		return
	}

	writeJSON(w, http.StatusOK, teacher)
}

// DELETE /api/teachers/me
func (h *TeacherHandler) Delete(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodDelete {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	clerkID := clerkUserID(r)
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing user id")
		return
	}
	examServiceURL := os.Getenv("ORAL_EXAM_SERVICE_URL")
	if examServiceURL != "" {
		req, err := http.NewRequest(http.MethodDelete, fmt.Sprintf("%s/api/internal/enrollment/%s", examServiceURL, clerkID), nil)
		if err == nil {
			http.DefaultClient.Do(req)
		}
	}
	if err := h.repo.Delete(clerkID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete teacher")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
