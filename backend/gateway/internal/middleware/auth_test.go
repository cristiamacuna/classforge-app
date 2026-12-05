package middleware_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"classforge/gateway/internal/middleware"
)

func TestRequireAuth_MissingHeader(t *testing.T) {
	handler := middleware.RequireAuth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Next", "called")
	}))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected status %d, got %d", http.StatusUnauthorized, rec.Code)
	}

	if !strings.Contains(rec.Body.String(), "missing authorization header") {
		t.Fatalf("unexpected body %q", rec.Body.String())
	}

	if rec.Header().Get("X-Next") != "" {
		t.Fatalf("next handler should not run")
	}
}

func TestRequireAuth_NoBearerPrefix(t *testing.T) {
	handler := middleware.RequireAuth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Next", "called")
	}))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "notbearer token")
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected status %d, got %d", http.StatusUnauthorized, rec.Code)
	}

	if !strings.Contains(rec.Body.String(), "invalid authorization header format") {
		t.Fatalf("unexpected body %q", rec.Body.String())
	}

	if rec.Header().Get("X-Next") != "" {
		t.Fatalf("next handler should not run")
	}
}

func TestRequireAuth_InvalidToken(t *testing.T) {
	t.Skip("skipping Clerk network call for malformed token validation")
}
