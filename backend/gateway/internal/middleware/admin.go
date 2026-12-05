package middleware

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"

	clerk "github.com/clerk/clerk-sdk-go/v2"
	clerkuser "github.com/clerk/clerk-sdk-go/v2/user"
)

// RequireAdmin checks that the authenticated Clerk user has role == "admin"
// in their publicMetadata. Must be chained after RequireAuth so that
// X-Clerk-User-ID is already set on the request.
func RequireAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clerkID := r.Header.Get("X-Clerk-User-ID")
		if clerkID == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "not authenticated"})
			return
		}

		user, err := clerkuser.Get(r.Context(), clerkID)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "could not fetch user"})
			return
		}

		var meta map[string]interface{}
		if len(user.PublicMetadata) > 0 {
			_ = json.Unmarshal(user.PublicMetadata, &meta)
		}
		role, _ := meta["role"].(string)
		if role != "admin" {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "admin access required"})
			return
		}

		next.ServeHTTP(w, r)
	})
}

// HandleImpersonation checks for an X-Impersonate-Token header.
// If present it validates the token against the class-service internal endpoint
// and swaps X-Clerk-User-ID to the target teacher. It also adds
// X-Impersonate-Admin and X-Impersonate-Session-ID for audit purposes.
// Must be chained after RequireAuth.
func HandleImpersonation(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		impToken := r.Header.Get("X-Impersonate-Token")
		if impToken == "" {
			next.ServeHTTP(w, r)
			return
		}

		classURL := envOrDefault("CLASS_SERVICE_URL", "http://class-service:8081")
		payload, err := json.Marshal(map[string]string{"token": impToken})
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "impersonation error"})
			return
		}

		resp, err := http.Post(
			fmt.Sprintf("%s/api/internal/impersonate/validate", classURL),
			"application/json",
			bytes.NewReader(payload),
		)
		if err != nil || resp.StatusCode != http.StatusOK {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid impersonation token"})
			return
		}
		defer resp.Body.Close()

		var result struct {
			TargetClerkID string `json:"target_clerk_id"`
			AdminClerkID  string `json:"admin_clerk_id"`
			SessionID     string `json:"session_id"`
		}
		body, _ := io.ReadAll(resp.Body)
		if err := json.Unmarshal(body, &result); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "impersonation parse error"})
			return
		}

		// Swap identity — downstream services see the teacher's clerk ID
		r = r.Clone(r.Context())
		r.Header.Set("X-Clerk-User-ID", result.TargetClerkID)
		r.Header.Set("X-Impersonate-Admin", result.AdminClerkID)
		r.Header.Set("X-Impersonate-Session-ID", result.SessionID)

		next.ServeHTTP(w, r)
	})
}

// RequireAuthAndImpersonate chains RequireAuth → HandleImpersonation → next.
// Use this for protected routes where impersonation should be respected.
func RequireAuthAndImpersonate(next http.Handler) http.Handler {
	return RequireAuth(HandleImpersonation(next))
}

// RequireAdminWithAuth chains RequireAuth → RequireAdmin → next.
func RequireAdminWithAuth(next http.Handler) http.Handler {
	return RequireAuth(RequireAdmin(next))
}

func envOrDefault(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

// keep compiler happy if this grows
var _ = clerk.SetKey
