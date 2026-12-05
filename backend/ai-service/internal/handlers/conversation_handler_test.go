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

func TestConversationHandler_List_MissingClassID(t *testing.T) {
	h := handlers.NewConversationHandler(setupTestDB(t), handlers.PresentationConfig{})
	req := httptest.NewRequest(http.MethodGet, "/api/conversations", nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("want 400, got %d", rr.Code)
	}
}

func TestConversationHandler_List_Empty(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewConversationHandler(db, handlers.PresentationConfig{})
	req := httptest.NewRequest(http.MethodGet, "/api/conversations?class_id="+classID, nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("want 200, got %d", rr.Code)
	}
	var list []models.AgentConversation
	json.NewDecoder(rr.Body).Decode(&list)
	if len(list) != 0 {
		t.Fatalf("want empty list, got %d", len(list))
	}
}

func TestConversationHandler_Create_HappyPath(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewConversationHandler(db, handlers.PresentationConfig{})
	body, _ := json.Marshal(map[string]string{
		"class_id": classID,
		"title":    "Test Conv",
	})
	req := httptest.NewRequest(http.MethodPost, "/api/conversations", bytes.NewReader(body))
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusCreated {
		t.Fatalf("want 201, got %d: %s", rr.Code, rr.Body.String())
	}
	var conv models.AgentConversation
	json.NewDecoder(rr.Body).Decode(&conv)
	if conv.Title != "Test Conv" {
		t.Fatalf("want title 'Test Conv', got %q", conv.Title)
	}
}

func TestConversationHandler_Create_DefaultTitle(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewConversationHandler(db, handlers.PresentationConfig{})
	body, _ := json.Marshal(map[string]string{
		"class_id": classID,
	})
	req := httptest.NewRequest(http.MethodPost, "/api/conversations", bytes.NewReader(body))
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusCreated {
		t.Fatalf("want 201, got %d", rr.Code)
	}
	var conv models.AgentConversation
	json.NewDecoder(rr.Body).Decode(&conv)
	if conv.Title != "New Conversation" {
		t.Fatalf("want 'New Conversation', got %q", conv.Title)
	}
}

func TestConversationHandler_Get_NotFound(t *testing.T) {
	h := handlers.NewConversationHandler(setupTestDB(t), handlers.PresentationConfig{})
	req := httptest.NewRequest(http.MethodGet, "/api/conversations/"+uuid.New().String(), nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusNotFound {
		t.Fatalf("want 404, got %d", rr.Code)
	}
}

func TestConversationHandler_Get_Found(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewConversationHandler(db, handlers.PresentationConfig{})
	conv := &models.AgentConversation{ClassID: uuid.MustParse(classID), Title: "Found"}
	db.Create(conv)
	req := httptest.NewRequest(http.MethodGet, "/api/conversations/"+conv.ID.String(), nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("want 200, got %d", rr.Code)
	}
}

func TestConversationHandler_ListMessages_Empty(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewConversationHandler(db, handlers.PresentationConfig{})
	conv := &models.AgentConversation{ClassID: uuid.MustParse(classID), Title: "MsgTest"}
	db.Create(conv)
	req := httptest.NewRequest(http.MethodGet, "/api/conversations/"+conv.ID.String()+"/messages", nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("want 200, got %d", rr.Code)
	}
	var msgs []models.AgentMessage
	json.NewDecoder(rr.Body).Decode(&msgs)
	if len(msgs) != 0 {
		t.Fatalf("want empty messages, got %d", len(msgs))
	}
}

func TestConversationHandler_AddMessage_HappyPath(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewConversationHandler(db, handlers.PresentationConfig{})
	conv := &models.AgentConversation{ClassID: uuid.MustParse(classID), Title: "AddMsg"}
	db.Create(conv)
	body, _ := json.Marshal(map[string]string{"role": "user", "content": "Hello"})
	req := httptest.NewRequest(http.MethodPost, "/api/conversations/"+conv.ID.String()+"/messages", bytes.NewReader(body))
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusCreated {
		t.Fatalf("want 201, got %d: %s", rr.Code, rr.Body.String())
	}
	var msg models.AgentMessage
	json.NewDecoder(rr.Body).Decode(&msg)
	if msg.Content != "Hello" {
		t.Fatalf("want content 'Hello', got %q", msg.Content)
	}
}

func TestConversationHandler_AddMessage_InvalidRole(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewConversationHandler(db, handlers.PresentationConfig{})
	conv := &models.AgentConversation{ClassID: uuid.MustParse(classID), Title: "RoleTest"}
	db.Create(conv)
	body, _ := json.Marshal(map[string]string{"role": "admin", "content": "Hi"})
	req := httptest.NewRequest(http.MethodPost, "/api/conversations/"+conv.ID.String()+"/messages", bytes.NewReader(body))
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("want 400 for invalid role, got %d", rr.Code)
	}
}

func TestConversationHandler_AddMessage_MissingContent(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-1")
	h := handlers.NewConversationHandler(db, handlers.PresentationConfig{})
	conv := &models.AgentConversation{ClassID: uuid.MustParse(classID), Title: "NoContent"}
	db.Create(conv)
	body, _ := json.Marshal(map[string]string{"role": "user"})
	req := httptest.NewRequest(http.MethodPost, "/api/conversations/"+conv.ID.String()+"/messages", bytes.NewReader(body))
	req.Header.Set("X-Clerk-User-ID", "teacher-1")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusBadRequest {
		t.Fatalf("want 400 for missing content, got %d", rr.Code)
	}
}

func TestConversationHandler_Get_DeniesOtherTeacherConversation(t *testing.T) {
	db := setupTestDB(t)
	classID := seedTeacherAndClass(t, db, "teacher-owner")
	h := handlers.NewConversationHandler(db, handlers.PresentationConfig{})
	conv := &models.AgentConversation{ClassID: uuid.MustParse(classID), Title: "Private"}
	db.Create(conv)

	req := httptest.NewRequest(http.MethodGet, "/api/conversations/"+conv.ID.String(), nil)
	req.Header.Set("X-Clerk-User-ID", "teacher-other")
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)

	if rr.Code != http.StatusNotFound {
		t.Fatalf("want 404, got %d", rr.Code)
	}
}
