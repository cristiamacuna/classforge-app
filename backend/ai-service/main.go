package main

import (
	"fmt"
	"log"
	"net/http"
	"os"

	"github.com/joho/godotenv"

	"classforge/ai-service/internal/db"
	"classforge/ai-service/internal/handlers"
)

func main() {
	_ = godotenv.Load()

	db.Connect()

	presentationCfg := handlers.LoadPresentationConfig()
	resourceHandler := handlers.NewResourceHandler(db.DB)
	conversationHandler := handlers.NewConversationHandler(db.DB, presentationCfg)
	presentationHandler := handlers.NewPresentationHandler(db.DB, presentationCfg)

	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"ok","service":"ai-service"}`))
	})

	mux.Handle("/api/resources", resourceHandler)
	mux.Handle("/api/resources/", resourceHandler)
	mux.Handle("/api/conversations", conversationHandler)
	mux.Handle("/api/conversations/", conversationHandler)
	mux.Handle("/api/presentations", presentationHandler)
	mux.Handle("/api/presentations/", presentationHandler)

	port := getenv("PORT", "8082")
	fmt.Printf("ai-service running on :%s\n", port)
	log.Fatal(http.ListenAndServe(":"+port, mux))
}

func getenv(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}
