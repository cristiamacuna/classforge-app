package middleware_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"classforge/gateway/internal/middleware"
)

func TestHandleImpersonation_NoToken(t *testing.T) {
	nextCalled := false
	handler := middleware.HandleImpersonation(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		nextCalled = true
		w.Header().Set("X-Next", "called")
	}))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if !nextCalled {
		t.Fatalf("expected next handler to run")
	}

	if rec.Header().Get("X-Next") != "called" {
		t.Fatalf("next handler header not preserved")
	}
}

func TestHandleImpersonation_InvalidToken(t *testing.T) {
	originalTransport := http.DefaultTransport
	defer func() { http.DefaultTransport = originalTransport }()

	http.DefaultTransport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return &http.Response{
			StatusCode: http.StatusUnauthorized,
			Body:       io.NopCloser(strings.NewReader("{}")),
			Header:     make(http.Header),
		}, nil
	})

	original := os.Getenv("CLASS_SERVICE_URL")
	defer os.Setenv("CLASS_SERVICE_URL", original)
	os.Setenv("CLASS_SERVICE_URL", "http://class-service")

	handler := middleware.HandleImpersonation(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("X-Impersonate-Token", "badtoken")
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected status %d, got %d", http.StatusUnauthorized, rec.Code)
	}

	if !strings.Contains(rec.Body.String(), "invalid impersonation token") {
		t.Fatalf("unexpected body %q", rec.Body.String())
	}
}

func TestHandleImpersonation_ValidToken(t *testing.T) {
	originalTransport := http.DefaultTransport
	defer func() { http.DefaultTransport = originalTransport }()

	validPayload := `{"target_clerk_id":"teacher1","admin_clerk_id":"admin1","session_id":"s1"}`
	http.DefaultTransport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return &http.Response{
			StatusCode: http.StatusOK,
			Body:       io.NopCloser(strings.NewReader(validPayload)),
			Header:     make(http.Header),
		}, nil
	})

	original := os.Getenv("CLASS_SERVICE_URL")
	defer os.Setenv("CLASS_SERVICE_URL", original)
	os.Setenv("CLASS_SERVICE_URL", "http://class-service")

	nextCalled := false
	handler := middleware.HandleImpersonation(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		nextCalled = true
		if got := r.Header.Get("X-Clerk-User-ID"); got != "teacher1" {
			t.Fatalf("expected teacher1, got %q", got)
		}
		if got := r.Header.Get("X-Impersonate-Admin"); got != "admin1" {
			t.Fatalf("expected admin1, got %q", got)
		}
		if got := r.Header.Get("X-Impersonate-Session-ID"); got != "s1" {
			t.Fatalf("expected s1, got %q", got)
		}
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("X-Impersonate-Token", "goodtoken")
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, rec.Code)
	}

	if !nextCalled {
		t.Fatalf("next handler should run")
	}
}

func TestRequireAdmin_MissingClerkUserID(t *testing.T) {
	handler := middleware.RequireAdmin(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatalf("next handler should not run")
	}))

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected status %d, got %d", http.StatusUnauthorized, rec.Code)
	}

	if !strings.Contains(rec.Body.String(), "not authenticated") {
		t.Fatalf("unexpected body %q", rec.Body.String())
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}
