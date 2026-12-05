package handlers_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"classforge/ai-service/internal/handlers"
	"classforge/ai-service/internal/models"
	"github.com/google/uuid"
)

func TestResourceHandler_List_MissingClassID(t *testing.T) {
	h := handlers.NewResourceHandler(setupTestDB(t))
	req := httptest.NewRequest(http.MethodGet, "/api/resources", nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("want 400, got %d", rr.Code)
	}
}

func TestResourceHandler_List_InvalidClassID(t *testing.T) {
	h := handlers.NewResourceHandler(setupTestDB(t))
	req := httptest.NewRequest(http.MethodGet, "/api/resources?class_id=notauuid", nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("want 400, got %d", rr.Code)
	}
}

func TestResourceHandler_List_Empty(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewResourceHandler(db)
	req := httptest.NewRequest(http.MethodGet, "/api/resources?class_id="+classID, nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("want 200, got %d", rr.Code)
	}
	var list []models.GeneratedResource
	json.NewDecoder(rr.Body).Decode(&list)
	if len(list) != 0 {
		t.Fatalf("want empty list, got %d items", len(list))
	}
}

func TestResourceHandler_Create_HappyPath(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewResourceHandler(db)
	body := map[string]any{
		"class_id": classID,
		"type":     "presentation",
		"topic":    "Grammar",
		"content":  map[string]any{},
	}
	b, _ := json.Marshal(body)
	req := httptest.NewRequest(http.MethodPost, "/api/resources", bytes.NewReader(b))
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusCreated {
		t.Fatalf("want 201, got %d: %s", rr.Code, rr.Body.String())
	}
	var res models.GeneratedResource
	json.NewDecoder(rr.Body).Decode(&res)
	if res.Topic != "Grammar" {
		t.Fatalf("want topic 'Grammar', got %q", res.Topic)
	}
	if res.Type != "presentation" {
		t.Fatalf("want type 'presentation', got %q", res.Type)
	}
}

func TestResourceHandler_Create_InvalidType(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewResourceHandler(db)
	body := map[string]any{
		"class_id": classID,
		"type":     "invalid",
		"topic":    "Test",
	}
	b, _ := json.Marshal(body)
	req := httptest.NewRequest(http.MethodPost, "/api/resources", bytes.NewReader(b))
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("want 400, got %d", rr.Code)
	}
}

func TestResourceHandler_Create_MissingFields(t *testing.T) {
	h := handlers.NewResourceHandler(setupTestDB(t))
	body := map[string]any{"class_id": uuid.New().String()}
	b, _ := json.Marshal(body)
	req := httptest.NewRequest(http.MethodPost, "/api/resources", bytes.NewReader(b))
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("want 400, got %d", rr.Code)
	}
}

func TestResourceHandler_Get_NotFound(t *testing.T) {
	h := handlers.NewResourceHandler(setupTestDB(t))
	req := httptest.NewRequest(http.MethodGet, "/api/resources/"+uuid.New().String(), nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusNotFound {
		t.Fatalf("want 404, got %d", rr.Code)
	}
}

func TestResourceHandler_Get_Found(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewResourceHandler(db)
	res := &models.GeneratedResource{
		ClassID: uuid.MustParse(classID),
		Type:    "quiz",
		Topic:   "Tenses",
		Content: models.JSONB{},
	}
	db.Create(res)
	req := httptest.NewRequest(http.MethodGet, "/api/resources/"+res.ID.String(), nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("want 200, got %d", rr.Code)
	}
}

func TestResourceHandler_Delete(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewResourceHandler(db)
	res := &models.GeneratedResource{
		ClassID: uuid.MustParse(classID),
		Type:    "activity",
		Topic:   "Delete me",
		Content: models.JSONB{},
	}
	db.Create(res)

	req := httptest.NewRequest(http.MethodDelete, "/api/resources/"+res.ID.String(), nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusNoContent {
		t.Fatalf("want 204, got %d", rr.Code)
	}

	req2 := httptest.NewRequest(http.MethodGet, "/api/resources/"+res.ID.String(), nil)
	req2.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr2 := httptest.NewRecorder()
	h.ServeHTTP(rr2, req2)
	if rr2.Code != http.StatusNotFound {
		t.Fatalf("want 404 after delete, got %d", rr2.Code)
	}
}

func TestResourceHandler_List_FilterByType(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewResourceHandler(db)
	classUUID := uuid.MustParse(classID)
	db.Create(&models.GeneratedResource{ClassID: classUUID, Type: "presentation", Topic: "A", Content: models.JSONB{}})
	db.Create(&models.GeneratedResource{ClassID: classUUID, Type: "quiz", Topic: "B", Content: models.JSONB{}})

	req := httptest.NewRequest(http.MethodGet, "/api/resources?class_id="+classID+"&type=presentation", nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("want 200, got %d", rr.Code)
	}
	var list []models.GeneratedResource
	json.NewDecoder(rr.Body).Decode(&list)
	if len(list) != 1 {
		t.Fatalf("want 1 result after type filter, got %d", len(list))
	}
	if list[0].Type != "presentation" {
		t.Fatalf("want type 'presentation', got %q", list[0].Type)
	}
}

func TestResourceHandler_Get_DeniesOtherTeacherResource(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-owner")
	h := handlers.NewResourceHandler(db)
	res := &models.GeneratedResource{
		ClassID: uuid.MustParse(classID),
		Type:    "presentation",
		Topic:   "Private",
		Content: models.JSONB{},
	}
	db.Create(res)

	req := httptest.NewRequest(http.MethodGet, "/api/resources/"+res.ID.String(), nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-other")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)

	if rr.Code != http.StatusNotFound {
		t.Fatalf("want 404, got %d", rr.Code)
	}
}
