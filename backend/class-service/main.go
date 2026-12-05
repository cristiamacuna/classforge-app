package main

import (
	"fmt"
	"log"
	"net/http"
	"os"

	"github.com/joho/godotenv"

	"classforge/class-service/internal/db"
	"classforge/class-service/internal/handlers"
	"classforge/class-service/internal/repository"
)

func main() {
	_ = godotenv.Load()

	db.Connect()

	teacherRepo := repository.NewTeacherRepo(db.DB)
	classRepo := repository.NewClassRepo(db.DB)
	studentRepo := repository.NewStudentRepo(db.DB)
	feedbackRepo := repository.NewFeedbackRepo(db.DB)
	adminRepo := repository.NewAdminRepo(db.DB)

	teacherHandler := handlers.NewTeacherHandler(teacherRepo)
	classHandler := handlers.NewClassHandler(classRepo, teacherRepo)
	studentHandler := handlers.NewStudentHandler(studentRepo, teacherRepo)
	feedbackHandler := handlers.NewFeedbackHandler(feedbackRepo)
	adminHandler := handlers.NewAdminHandler(adminRepo)
	whatsNewHandler := handlers.NewWhatsNewHandler(db.DB)
	usageRepo := repository.NewUsageRepo(db.DB)
	usageHandler := handlers.NewUsageHandler(usageRepo)

	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"ok","service":"class-service"}`))
	})

	mux.HandleFunc("/api/teachers/me", teacherHandler.Me)
	mux.HandleFunc("DELETE /api/teachers/me", teacherHandler.Delete)
	mux.Handle("/api/classes", classHandler)
	mux.Handle("/api/classes/", classHandler)
	mux.Handle("/api/students", studentHandler)
	mux.Handle("/api/students/", studentHandler)

	// Feedback — POST is teacher-facing; GET/PATCH are admin-only (enforced by gateway)
	mux.HandleFunc("POST /api/feedback", feedbackHandler.Create)
	mux.HandleFunc("GET /api/admin/feedback", feedbackHandler.List)
	mux.HandleFunc("PATCH /api/admin/feedback/{id}", feedbackHandler.UpdateStatus)

	// Admin endpoints (all protected by gateway RequireAdmin middleware)
	mux.HandleFunc("GET /api/admin/stats", adminHandler.Stats)
	mux.HandleFunc("GET /api/admin/notifications", adminHandler.Notifications)
	mux.HandleFunc("GET /api/admin/teachers", adminHandler.ListTeachers)
	mux.HandleFunc("PATCH /api/admin/teachers/{clerkID}/seen", adminHandler.MarkTeacherSeen)
	mux.HandleFunc("POST /api/admin/impersonate/{clerkID}", adminHandler.StartImpersonation)
	mux.HandleFunc("PATCH /api/admin/impersonate/{sessionID}/end", adminHandler.EndImpersonation)
	mux.HandleFunc("GET /api/whats-new", whatsNewHandler.GetLatest)
	mux.HandleFunc("POST /api/admin/whats-new", whatsNewHandler.Create)

	// Internal — called by gateway middleware to validate impersonation tokens
	mux.HandleFunc("POST /api/internal/impersonate/validate", adminHandler.ValidateImpersonation)
	mux.HandleFunc("GET /api/admin/usage", usageHandler.Summary)
	mux.HandleFunc("GET /api/admin/usage/{clerkID}", usageHandler.TeacherBreakdown)
	mux.HandleFunc("POST /api/internal/usage", usageHandler.Record)

	port := getenv("PORT", "8081")
	fmt.Printf("class-service running on :%s\n", port)
	log.Fatal(http.ListenAndServe(":"+port, mux))
}

func getenv(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}
