package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func buildTestMux(store *Store) *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /api/exams", func(w http.ResponseWriter, r *http.Request) {
		classID := r.URL.Query().Get("class_id")
		writeJSON(w, http.StatusOK, store.List(classID))
	})
	mux.HandleFunc("GET /api/exams/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		exam, ok := store.Get(id)
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "exam not found"})
			return
		}
		writeJSON(w, http.StatusOK, exam)
	})
	mux.HandleFunc("DELETE /api/exams/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if _, ok := store.Get(id); !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		store.Delete(id)
		w.WriteHeader(http.StatusNoContent)
	})
	return mux
}

func TestHealthCheck(t *testing.T) {
	store := newTestStore(t)
	mux := buildTestMux(store)

	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var payload map[string]string
	if err := json.NewDecoder(bytes.NewReader(rec.Body.Bytes())).Decode(&payload); err != nil {
		t.Fatalf("decode failed: %v", err)
	}
	if payload["status"] != "ok" {
		t.Fatalf("unexpected payload: %v", payload)
	}
}

func TestListExams_Empty(t *testing.T) {
	store := newTestStore(t)
	mux := buildTestMux(store)

	req := httptest.NewRequest(http.MethodGet, "/api/exams?class_id=xyz", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var exams []Exam
	if err := json.NewDecoder(rec.Body).Decode(&exams); err != nil {
		t.Fatalf("decode failed: %v", err)
	}
	if len(exams) != 0 {
		t.Fatalf("expected empty list, got %d", len(exams))
	}
}

func TestListExams_WithExam(t *testing.T) {
	store := newTestStore(t)
	exam := buildExam("ex-1", "classX")
	store.Create(exam)
	mux := buildTestMux(store)

	req := httptest.NewRequest(http.MethodGet, "/api/exams?class_id=classX", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	var exams []Exam
	if err := json.NewDecoder(rec.Body).Decode(&exams); err != nil {
		t.Fatalf("decode failed: %v", err)
	}
	if len(exams) != 1 {
		t.Fatalf("expected single exam, got %d", len(exams))
	}
}

func TestGetExam_NotFound(t *testing.T) {
	store := newTestStore(t)
	mux := buildTestMux(store)

	req := httptest.NewRequest(http.MethodGet, "/api/exams/missing", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
}

func TestGetExam_Found(t *testing.T) {
	store := newTestStore(t)
	exam := buildExam("ex-2", "classY")
	exam.Title = "Found"
	store.Create(exam)
	mux := buildTestMux(store)

	req := httptest.NewRequest(http.MethodGet, "/api/exams/ex-2", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	var got Exam
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatalf("decode failed: %v", err)
	}
	if got.Title != "Found" {
		t.Fatalf("unexpected title: %q", got.Title)
	}
}

func TestDeleteExam_NotFound(t *testing.T) {
	store := newTestStore(t)
	mux := buildTestMux(store)

	req := httptest.NewRequest(http.MethodDelete, "/api/exams/missing", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rec.Code)
	}
}

func TestDeleteExam_Found(t *testing.T) {
	store := newTestStore(t)
	exam := buildExam("ex-3", "classZ")
	store.Create(exam)
	mux := buildTestMux(store)

	req := httptest.NewRequest(http.MethodDelete, "/api/exams/ex-3", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected 204, got %d", rec.Code)
	}

	req = httptest.NewRequest(http.MethodGet, "/api/exams/ex-3", nil)
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 after delete, got %d", rec.Code)
	}
}
