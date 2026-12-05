package handlers

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"time"

	"classforge/class-service/internal/models"
	"classforge/class-service/internal/repository"
	"github.com/golang-jwt/jwt/v5"
)

type AdminHandler struct {
	repo      *repository.AdminRepo
	jwtSecret string
}

func NewAdminHandler(repo *repository.AdminRepo) *AdminHandler {
	secret := os.Getenv("IMPERSONATE_SECRET")
	if secret == "" {
		secret = randomSecret()
		log.Printf("warning: IMPERSONATE_SECRET is unset; using an ephemeral process secret")
	}
	return &AdminHandler{repo: repo, jwtSecret: secret}
}

func randomSecret() string {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return time.Now().UTC().Format(time.RFC3339Nano)
	}
	return hex.EncodeToString(buf)
}

// GET /api/admin/stats
func (h *AdminHandler) Stats(w http.ResponseWriter, r *http.Request) {
	stats, err := h.repo.PlatformStats()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch stats")
		return
	}
	writeJSON(w, http.StatusOK, stats)
}

// GET /api/admin/teachers
func (h *AdminHandler) ListTeachers(w http.ResponseWriter, r *http.Request) {
	teachers, err := h.repo.ListTeachers()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch teachers")
		return
	}
	writeJSON(w, http.StatusOK, teachers)
}

// POST /api/admin/impersonate/{clerkID}
func (h *AdminHandler) StartImpersonation(w http.ResponseWriter, r *http.Request) {
	adminClerkID := clerkUserID(r)
	if adminClerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing user id")
		return
	}
	targetClerkID := r.PathValue("clerkID")
	if targetClerkID == "" {
		writeError(w, http.StatusBadRequest, "missing target clerk id")
		return
	}

	exp := time.Now().Add(1 * time.Hour)

	claims := jwt.MapClaims{
		"admin_clerk_id":  adminClerkID,
		"target_clerk_id": targetClerkID,
		"exp":             exp.Unix(),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := token.SignedString([]byte(h.jwtSecret))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create token")
		return
	}

	hash := sha256.Sum256([]byte(signed))
	tokenHash := hex.EncodeToString(hash[:])

	sess := &models.ImpersonationSession{
		AdminClerkID:  adminClerkID,
		TargetClerkID: targetClerkID,
		TokenHash:     tokenHash,
		ExpiresAt:     exp,
	}
	if err := h.repo.CreateImpersonationSession(sess); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create session")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"token":      signed,
		"session_id": sess.ID,
		"expires_at": exp,
	})
}

// PATCH /api/admin/impersonate/{sessionID}/end
func (h *AdminHandler) EndImpersonation(w http.ResponseWriter, r *http.Request) {
	sessionID := r.PathValue("sessionID")
	if sessionID == "" {
		writeError(w, http.StatusBadRequest, "missing session id")
		return
	}
	if err := h.repo.EndImpersonationSession(sessionID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to end session")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ValidateImpersonationToken verifies token and returns targetClerkID.
// Called by the gateway middleware via an internal endpoint.
// POST /api/internal/impersonate/validate
func (h *AdminHandler) ValidateImpersonation(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Token string `json:"token"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Token == "" {
		writeError(w, http.StatusBadRequest, "token required")
		return
	}

	hash := sha256.Sum256([]byte(body.Token))
	tokenHash := hex.EncodeToString(hash[:])

	sess, err := h.repo.FindImpersonationSession(tokenHash)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "invalid or expired session")
		return
	}
	if time.Now().After(sess.ExpiresAt) {
		writeError(w, http.StatusUnauthorized, "session expired")
		return
	}

	// Also parse JWT to double-check signature
	token, err := jwt.Parse(body.Token, func(t *jwt.Token) (interface{}, error) {
		return []byte(h.jwtSecret), nil
	})
	if err != nil || !token.Valid {
		writeError(w, http.StatusUnauthorized, "invalid token")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"target_clerk_id": sess.TargetClerkID,
		"admin_clerk_id":  sess.AdminClerkID,
		"session_id":      sess.ID.String(),
	})
}

// GET /api/admin/notifications
func (h *AdminHandler) Notifications(w http.ResponseWriter, r *http.Request) {
	n, err := h.repo.Notifications()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch notifications")
		return
	}
	writeJSON(w, http.StatusOK, n)
}

// PATCH /api/admin/teachers/{clerkID}/seen
func (h *AdminHandler) MarkTeacherSeen(w http.ResponseWriter, r *http.Request) {
	clerkID := r.PathValue("clerkID")
	if clerkID == "" {
		writeError(w, http.StatusBadRequest, "missing clerkID")
		return
	}
	if err := h.repo.MarkTeacherSeen(clerkID); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to mark teacher as seen")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
