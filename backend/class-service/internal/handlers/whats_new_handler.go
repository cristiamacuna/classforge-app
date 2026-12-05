package handlers

import (
	"encoding/json"
	"net/http"

	"classforge/class-service/internal/models"
	"gorm.io/gorm"
)

// WhatsNewHandler exposes admin-managed release notes.
type WhatsNewHandler struct {
	db *gorm.DB
}

// NewWhatsNewHandler creates a handler wired to the provided DB.
func NewWhatsNewHandler(db *gorm.DB) *WhatsNewHandler {
	return &WhatsNewHandler{db: db}
}

// GetLatest returns the newest published release.
func (h *WhatsNewHandler) GetLatest(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	var release models.WhatsNewRelease
	if err := h.db.Where("published = ?", true).
		Order("created_at DESC").
		Limit(1).
		Take(&release).Error; err != nil {
		// No published release yet — return 204 so clients don't log a 404 error.
		w.WriteHeader(http.StatusNoContent)
		return
	}

	if err := json.NewEncoder(w).Encode(release); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}

// Create adds a new release record.
func (h *WhatsNewHandler) Create(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	var input struct {
		Version   string `json:"version"`
		Content   string `json:"content"`
		Published bool   `json:"published"`
	}

	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	release := models.WhatsNewRelease{
		Version:   input.Version,
		Content:   input.Content,
		Published: input.Published,
	}

	if err := h.db.Create(&release).Error; err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusCreated)
	if err := json.NewEncoder(w).Encode(release); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
	}
}
