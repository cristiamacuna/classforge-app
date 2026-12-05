package main

import (
	"fmt"
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"

	"github.com/joho/godotenv"

	"classforge/gateway/internal/middleware"
)

func main() {
	_ = godotenv.Load()

	clerkSecret := os.Getenv("CLERK_SECRET_KEY")
	if clerkSecret == "" {
		log.Fatal("CLERK_SECRET_KEY environment variable is required")
	}
	middleware.SetClerkKey(clerkSecret)

	mux := http.NewServeMux()

	// Health check — public, no auth required
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"ok","service":"gateway"}`))
	})

	// Protected routes — all prefixed with /api/
	// Class Service
	classURL := mustParseURL(envOrDefault("CLASS_SERVICE_URL", "http://class-service:8081"))
	mux.Handle("/api/classes", middleware.RequireAuthAndImpersonate(proxy(classURL)))
	mux.Handle("/api/classes/", middleware.RequireAuthAndImpersonate(proxy(classURL)))
	mux.Handle("/api/students", middleware.RequireAuthAndImpersonate(proxy(classURL)))
	mux.Handle("/api/students/", middleware.RequireAuthAndImpersonate(proxy(classURL)))
	mux.Handle("/api/teachers", middleware.RequireAuthAndImpersonate(proxy(classURL)))
	mux.Handle("/api/teachers/", middleware.RequireAuthAndImpersonate(proxy(classURL)))

	// AI Service
	aiURL := mustParseURL(envOrDefault("AI_SERVICE_URL", "http://ai-service:8082"))
	mux.Handle("/api/resources", middleware.RequireAuthAndImpersonate(proxy(aiURL)))
	mux.Handle("/api/resources/", middleware.RequireAuthAndImpersonate(proxy(aiURL)))
	mux.Handle("/api/conversations", middleware.RequireAuthAndImpersonate(proxy(aiURL)))
	mux.Handle("/api/conversations/", middleware.RequireAuthAndImpersonate(proxy(aiURL)))
	mux.Handle("/api/presentations", middleware.RequireAuthAndImpersonate(proxy(aiURL)))
	mux.Handle("/api/presentations/", middleware.RequireAuthAndImpersonate(proxy(aiURL)))
	// Oral Exam Service
	examURL := mustParseURL(envOrDefault("ORAL_EXAM_SERVICE_URL", "http://oral-exam-service:8083"))
	// Internal callback from oral-exam-processor job — auth via X-Job-Secret, no Clerk token
	mux.Handle("POST /api/exams/{id}/complete", proxy(examURL))
	mux.Handle("/api/exams", middleware.RequireAuthAndImpersonate(proxy(examURL)))
	mux.Handle("/api/exams/", middleware.RequireAuthAndImpersonate(proxy(examURL)))
	mux.Handle("/api/teacher/", middleware.RequireAuthAndImpersonate(proxy(examURL)))
	mux.Handle("/api/events", middleware.RequireAuthAndImpersonate(proxy(examURL)))

	// Feedback — teacher submits feedback (auth only, no admin required)
	mux.Handle("POST /api/feedback", middleware.RequireAuthAndImpersonate(proxy(classURL)))

	// What's New — public GET for latest release, protected POST under /api/admin/
	mux.Handle("GET /api/whats-new", middleware.RequireAuthAndImpersonate(proxy(classURL)))

	// Admin routes — require auth + admin role
	mux.Handle("/api/admin/", middleware.RequireAdminWithAuth(proxy(classURL)))

	// CORS middleware wrapping everything
	handler := corsMiddleware(mux)

	port := envOrDefault("PORT", "8080")
	fmt.Printf("Gateway running on :%s\n", port)
	log.Fatal(http.ListenAndServe(":"+port, handler))
}

// proxy creates a reverse proxy to the given target URL.
func proxy(target *url.URL) http.Handler {
	return &httputil.ReverseProxy{
		Rewrite: func(r *httputil.ProxyRequest) {
			r.SetURL(target)
			r.Out.Host = target.Host
		},
	}
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", envOrDefault("CORS_ORIGIN", "http://localhost:5173"))
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Impersonate-Token")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func mustParseURL(raw string) *url.URL {
	u, err := url.Parse(raw)
	if err != nil {
		log.Fatalf("invalid URL %q: %v", raw, err)
	}
	return u
}

func envOrDefault(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}
