package main

import (
	"fmt"
	"log"
	"net/http"
)

func main() {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"ok","service":"classforge"}`))
	})

	fmt.Println("ClassForge backend running on :8080")
	log.Fatal(http.ListenAndServe(":8080", mux))
}
