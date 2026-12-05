package middleware

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"strings"

	clerk "github.com/clerk/clerk-sdk-go/v2"
	"github.com/clerk/clerk-sdk-go/v2/jwt"
)

type contextKey string

const ClerkUserIDKey contextKey = "clerk_user_id"

// RequireAuth validates the Clerk JWT from the Authorization header.
// On success it injects the clerk user ID into the request context and
// forwards the original Authorization header downstream so services can
// inspect it if needed.
func RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		authHeader := r.Header.Get("Authorization")
		if authHeader == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing authorization header"})
			return
		}

		token := strings.TrimPrefix(authHeader, "Bearer ")
		if token == authHeader {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid authorization header format"})
			return
		}

		claims, err := jwt.Verify(r.Context(), &jwt.VerifyParams{Token: token})
		if err != nil {
			log.Printf("[auth] Clerk token verification failed: %v", err)
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid token"})
			return
		}

		ctx := context.WithValue(r.Context(), ClerkUserIDKey, claims.Subject)
		// Expose the clerk user ID as a header for downstream services
		r = r.WithContext(ctx)
		r.Header.Set("X-Clerk-User-ID", claims.Subject)

		next.ServeHTTP(w, r)
	})
}

// SetClerkKey configures the Clerk SDK with the provided secret key.
func SetClerkKey(secretKey string) {
	clerk.SetKey(secretKey)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
