package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"classforge/ai-service/internal/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type ConversationHandler struct {
	db  *gorm.DB
	cfg PresentationConfig
}

func NewConversationHandler(db *gorm.DB, cfg PresentationConfig) *ConversationHandler {
	return &ConversationHandler{db: db, cfg: cfg}
}

func (h *ConversationHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// Routes:
	//   /api/conversations              -> list / create
	//   /api/conversations/{id}         -> get
	//   /api/conversations/{id}/messages -> list / post messages
	path := strings.TrimPrefix(r.URL.Path, "/api/conversations")
	path = strings.TrimPrefix(path, "/")
	parts := strings.SplitN(path, "/", 2)
	id := parts[0]
	sub := ""
	if len(parts) > 1 {
		sub = parts[1]
	}

	if id == "" {
		switch r.Method {
		case http.MethodGet:
			h.list(w, r)
		case http.MethodPost:
			h.create(w, r)
		default:
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	if sub == "messages" {
		switch r.Method {
		case http.MethodGet:
			h.listMessages(w, r, id)
		case http.MethodPost:
			h.addMessage(w, r, id)
		default:
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	if sub == "chat" {
		if r.Method == http.MethodPost {
			h.chat(w, r, id)
		} else {
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	if r.Method == http.MethodGet {
		h.get(w, r, id)
	} else {
		writeError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

// GET /api/conversations?class_id={id}
func (h *ConversationHandler) list(w http.ResponseWriter, r *http.Request) {
	clerkID := r.Header.Get("X-Clerk-User-ID")
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	rawClassID := r.URL.Query().Get("class_id")
	if rawClassID == "" {
		writeError(w, http.StatusBadRequest, "class_id query param is required")
		return
	}
	classID, err := uuid.Parse(rawClassID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid class_id")
		return
	}
	ok, err := teacherOwnsClass(h.db, clerkID, classID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize class")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "class not found")
		return
	}

	var conversations []models.AgentConversation
	if err := h.db.Where("class_id = ?", classID).Order("updated_at DESC").Find(&conversations).Error; err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch conversations")
		return
	}

	writeJSON(w, http.StatusOK, conversations)
}

// POST /api/conversations
func (h *ConversationHandler) create(w http.ResponseWriter, r *http.Request) {
	clerkID := r.Header.Get("X-Clerk-User-ID")
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	var body struct {
		ClassID string `json:"class_id"`
		Title   string `json:"title"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	classID, err := uuid.Parse(body.ClassID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid class_id")
		return
	}
	ok, err := teacherOwnsClass(h.db, clerkID, classID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize class")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "class not found")
		return
	}

	title := body.Title
	if title == "" {
		title = "New Conversation"
	}

	conv := &models.AgentConversation{ClassID: classID, Title: title}
	if err := h.db.Create(conv).Error; err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create conversation")
		return
	}

	writeJSON(w, http.StatusCreated, conv)
}

// GET /api/conversations/{id}
func (h *ConversationHandler) get(w http.ResponseWriter, r *http.Request, rawID string) {
	clerkID := r.Header.Get("X-Clerk-User-ID")
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	id, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid conversation id")
		return
	}

	ok, err := teacherOwnsConversation(h.db, clerkID, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize conversation")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "conversation not found")
		return
	}

	var conv models.AgentConversation
	if err := h.db.Preload("Messages").First(&conv, "id = ?", id).Error; err != nil {
		writeError(w, http.StatusNotFound, "conversation not found")
		return
	}

	writeJSON(w, http.StatusOK, conv)
}

// GET /api/conversations/{id}/messages
func (h *ConversationHandler) listMessages(w http.ResponseWriter, r *http.Request, rawID string) {
	clerkID := r.Header.Get("X-Clerk-User-ID")
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	id, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid conversation id")
		return
	}

	ok, err := teacherOwnsConversation(h.db, clerkID, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize conversation")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "conversation not found")
		return
	}

	var messages []models.AgentMessage
	if err := h.db.Where("conversation_id = ?", id).Order("created_at ASC").Find(&messages).Error; err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch messages")
		return
	}

	writeJSON(w, http.StatusOK, messages)
}

// POST /api/conversations/{id}/messages
func (h *ConversationHandler) addMessage(w http.ResponseWriter, r *http.Request, rawID string) {
	clerkID := r.Header.Get("X-Clerk-User-ID")
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	convID, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid conversation id")
		return
	}

	ok, err := teacherOwnsConversation(h.db, clerkID, convID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize conversation")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "conversation not found")
		return
	}

	var body struct {
		Role    string `json:"role"`
		Content string `json:"content"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Content == "" {
		writeError(w, http.StatusBadRequest, "role and content are required")
		return
	}

	if body.Role != "user" && body.Role != "assistant" {
		writeError(w, http.StatusBadRequest, "role must be 'user' or 'assistant'")
		return
	}

	msg := &models.AgentMessage{
		ConversationID: convID,
		Role:           body.Role,
		Content:        body.Content,
	}
	if err := h.db.Create(msg).Error; err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save message")
		return
	}

	// Update conversation updated_at
	h.db.Model(&models.AgentConversation{}).Where("id = ?", convID).Update("updated_at", msg.CreatedAt)

	writeJSON(w, http.StatusCreated, msg)
}

// POST /api/conversations/{id}/chat
// Accepts a user message, runs an Azure OpenAI tool-calling loop, persists both turns.
func (h *ConversationHandler) chat(w http.ResponseWriter, r *http.Request, rawID string) {
	convID, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid conversation id")
		return
	}

	var conv models.AgentConversation
	if err := h.db.First(&conv, "id = ?", convID).Error; err != nil {
		writeError(w, http.StatusNotFound, "conversation not found")
		return
	}

	clerkID := r.Header.Get("X-Clerk-User-ID")
	if clerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}

	ok, err := teacherOwnsConversation(h.db, clerkID, convID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize conversation")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "conversation not found")
		return
	}

	var body struct {
		Message     string            `json:"message"`
		Context     map[string]string `json:"context,omitempty"`
		PageContext struct {
			PageType   string `json:"page_type"`
			ResourceID string `json:"resource_id,omitempty"`
		} `json:"page_context,omitempty"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Message) == "" {
		writeError(w, http.StatusBadRequest, "message is required")
		return
	}

	// Persist user message
	userMsg := &models.AgentMessage{
		ConversationID: convID,
		Role:           "user",
		Content:        strings.TrimSpace(body.Message),
		CreatedAt:      time.Now(),
	}
	if err := h.db.Create(userMsg).Error; err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save user message")
		return
	}

	// Load last 20 messages for the context window (newest first, then reverse for chronological order)
	var history []models.AgentMessage
	h.db.Where("conversation_id = ?", convID).Order("created_at DESC").Limit(20).Find(&history)
	for i, j := 0, len(history)-1; i < j; i, j = i+1, j-1 {
		history[i], history[j] = history[j], history[i]
	}

	// ── System prompt ─────────────────────────────────────────────────────────
	lengthRule := "LENGTH RULE: Keep every response short — 3 to 5 sentences maximum, or a brief bullet list of 3–4 items. " +
		"Never write long explanations. If more detail is needed, offer to expand rather than doing it unprompted. "
	toolNote := "You have tools to look up the teacher's full class roster and presentation history — use them whenever the question would benefit from that context."

	ctx := body.Context
	pc := body.PageContext
	var systemContent string
	switch pc.PageType {
	case "oral_exam":
		systemContent = lengthRule + "You are ClassForge AI, an oral exam analysis assistant. " +
			"Tone: objective, analytical, and supportive. Use markdown (bold, bullets). "
		if len(ctx) > 0 && ctx["level"] != "" {
			systemContent += fmt.Sprintf(
				"You are assisting with Class: %s | Level: %s | Topic: %s. Class ID: %s.\n"+
					"When asked about oral exams in this class, use get_class_oral_exams with the class_id above.\n",
				ctx["class_name"], ctx["level"], ctx["topic"], ctx["class_id"],
			)
		}
		if pc.ResourceID != "" {
			examJSON := h.toolGetOralExamDetail(clerkID, pc.ResourceID)
			systemContent += "\n\nORAL EXAM DATA (always use this to answer questions about this exam):\n" + examJSON + "\n\n" +
				"The speaker_names field maps speaker IDs to student names. " +
				"The scores field has per-speaker pronunciation, grammar, vocabulary, fluency, and topic scores. " +
				"The transcripts field has the full conversation. " +
				"Use this data directly — do not call get_oral_exam_detail, it is already loaded above."
		}
	case "class":
		if len(ctx) > 0 && ctx["level"] != "" {
			systemContent = lengthRule + fmt.Sprintf(
				"You are ClassForge AI, a warm and encouraging teaching assistant. "+
					"You are currently helping with: Class: %s | Level: %s | Topic: %s. Class ID: %s.\n"+
					"Tone: friendly and enthusiastic, like a helpful colleague. "+
					"Use markdown (bold, bullets) — it renders in the UI. Use emojis sparingly 🎉. "+
					"Tailor suggestions to %s learners studying \"%s\". %s"+
					"When the teacher asks about students or oral exams, use the class_id above directly — do not ask for it.",
				ctx["class_name"], ctx["level"], ctx["topic"], ctx["class_id"],
				ctx["level"], ctx["topic"], toolNote,
			)
		} else {
			systemContent = lengthRule +
				"You are ClassForge AI, a warm and encouraging teaching assistant. " +
				"Help teachers with lesson ideas, activities, grammar explanations, and classroom challenges. " +
				"Tone: friendly and supportive, like a knowledgeable colleague. " +
				"Use markdown (bold, bullets) — it renders in the UI. Use emojis sparingly. " + toolNote
		}
	default:
		systemContent = lengthRule +
			"You are ClassForge AI, a helpful teaching assistant. " +
			"Answer teacher questions concisely and clearly using markdown where helpful. " +
			"Tone: professional and supportive."
	}

	// ── Tool definitions ──────────────────────────────────────────────────────
	tools := []oaiTool{
		{
			Type: "function",
			Function: oaiFunction{
				Name:        "get_my_classes",
				Description: "Returns all classes the teacher currently teaches (id, name, level, topic, description). Call this when the teacher asks about their classes or you need to reference their teaching portfolio.",
				Parameters: map[string]any{
					"type":       "object",
					"properties": map[string]any{},
					"required":   []string{},
				},
			},
		},
		{
			Type: "function",
			Function: oaiFunction{
				Name:        "get_class_presentations",
				Description: "Returns the most recent AI-generated presentations for a given class. Call this when the teacher asks what has been generated or wants to build on previous material.",
				Parameters: map[string]any{
					"type": "object",
					"properties": map[string]any{
						"class_id": map[string]any{
							"type":        "string",
							"description": "UUID of the class to look up presentations for.",
						},
					},
					"required": []string{"class_id"},
				},
			},
		},
		{
			Type: "function",
			Function: oaiFunction{
				Name:        "get_class_students",
				Description: "Returns all students currently enrolled in a class. Call when teacher asks about students.",
				Parameters: map[string]any{
					"type": "object",
					"properties": map[string]any{
						"class_id": map[string]any{
							"type":        "string",
							"description": "UUID of the class to fetch students for.",
						},
					},
					"required": []string{"class_id"},
				},
			},
		},
		{
			Type: "function",
			Function: oaiFunction{
				Name:        "get_class_oral_exams",
				Description: "Returns all oral exams for a class (id, title, status). Call this when the teacher asks how many exams there are or wants to list exams for the class.",
				Parameters: map[string]any{
					"type": "object",
					"properties": map[string]any{
						"class_id": map[string]any{
							"type":        "string",
							"description": "UUID of the class to fetch oral exams for.",
						},
					},
					"required": []string{"class_id"},
				},
			},
		},
		{
			Type: "function",
			Function: oaiFunction{
				Name:        "get_oral_exam_detail",
				Description: "Returns full oral exam data: title, scores, transcripts, speaker names, grammar errors, feedback. Call before answering questions about a specific exam.",
				Parameters: map[string]any{
					"type": "object",
					"properties": map[string]any{
						"exam_id": map[string]any{
							"type":        "string",
							"description": "UUID of the oral exam to retrieve.",
						},
					},
					"required": []string{"exam_id"},
				},
			},
		},
	}

	// ── Build initial messages ────────────────────────────────────────────────
	msgs := []chatMessage{{Role: "system", Content: systemContent}}
	for _, m := range history {
		msgs = append(msgs, chatMessage{Role: m.Role, Content: m.Content})
	}

	// ── Tool-calling loop (max 5 round-trips) ─────────────────────────────────
	const maxRounds = 5
	var replyText string

	for round := 0; round < maxRounds; round++ {
		miniCfg := h.cfg
		miniCfg.AzureDeployment = h.cfg.MiniDeployment
		resp, err := callAzureChat(miniCfg, chatRequest{
			Messages:    msgs,
			Temperature: 0.7,
			MaxTokens:   1000,
			Tools:       tools,
		}, clerkID, "agent")
		if err != nil {
			writeError(w, http.StatusInternalServerError, "AI call failed: "+err.Error())
			return
		}

		choice := resp.Choices[0]

		// Model finished — extract text and break
		if len(choice.Message.ToolCalls) == 0 {
			replyText, err = extractContent(choice.Message.Content)
			if err != nil {
				writeError(w, http.StatusInternalServerError, "failed to extract response")
				return
			}
			break
		}

		// Append the assistant's tool-call turn to the message list
		msgs = append(msgs, choice.Message)

		// Execute each requested tool and append results
		for _, tc := range choice.Message.ToolCalls {
			result := h.executeTool(tc, clerkID)
			msgs = append(msgs, chatMessage{
				Role:       "tool",
				Content:    result,
				ToolCallID: tc.ID,
			})
		}
	}

	if replyText == "" {
		replyText = "I wasn't able to generate a response. Please try again."
	}

	// Persist assistant message
	assistantMsg := &models.AgentMessage{
		ConversationID: convID,
		Role:           "assistant",
		Content:        replyText,
		CreatedAt:      time.Now(),
	}
	if err := h.db.Create(assistantMsg).Error; err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save assistant message")
		return
	}

	h.db.Model(&models.AgentConversation{}).Where("id = ?", convID).Update("updated_at", assistantMsg.CreatedAt)

	writeJSON(w, http.StatusOK, map[string]any{
		"user_message":      userMsg,
		"assistant_message": assistantMsg,
	})
}

// ── Tool executor ─────────────────────────────────────────────────────────────

func (h *ConversationHandler) executeTool(tc oaiToolCall, clerkID string) string {
	switch tc.Function.Name {
	case "get_my_classes":
		return h.toolGetMyClasses(clerkID)
	case "get_class_presentations":
		var args struct {
			ClassID string `json:"class_id"`
		}
		if err := json.Unmarshal([]byte(tc.Function.Arguments), &args); err != nil || args.ClassID == "" {
			return `{"error":"invalid arguments"}`
		}
		return h.toolGetClassPresentations(clerkID, args.ClassID)
	case "get_class_students":
		var args struct {
			ClassID string `json:"class_id"`
		}
		if err := json.Unmarshal([]byte(tc.Function.Arguments), &args); err != nil || args.ClassID == "" {
			return `{"error":"invalid arguments"}`
		}
		return h.toolGetClassStudents(clerkID, args.ClassID)
	case "get_class_oral_exams":
		var args struct {
			ClassID string `json:"class_id"`
		}
		if err := json.Unmarshal([]byte(tc.Function.Arguments), &args); err != nil || args.ClassID == "" {
			return `{"error":"invalid arguments"}`
		}
		return h.toolGetClassOralExams(clerkID, args.ClassID)
	case "get_oral_exam_detail":
		var args struct {
			ExamID string `json:"exam_id"`
		}
		if err := json.Unmarshal([]byte(tc.Function.Arguments), &args); err != nil || args.ExamID == "" {
			return `{"error":"invalid arguments"}`
		}
		return h.toolGetOralExamDetail(clerkID, args.ExamID)
	default:
		return `{"error":"unknown tool"}`
	}
}

// Lightweight structs for cross-service DB reads (same Postgres, different service).
type dbClass struct {
	ID          string `gorm:"column:id"`
	Name        string `gorm:"column:name"`
	Level       string `gorm:"column:level"`
	Topic       string `gorm:"column:topic"`
	Description string `gorm:"column:description"`
}

type dbPresentation struct {
	ID        string    `gorm:"column:id"`
	Topic     string    `gorm:"column:topic"`
	CreatedAt time.Time `gorm:"column:created_at"`
}

type dbStudent struct {
	ID        string `gorm:"column:id" json:"id"`
	FirstName string `gorm:"column:first_name" json:"first_name"`
	LastName  string `gorm:"column:last_name" json:"last_name"`
	Email     string `gorm:"column:email" json:"email"`
}

func (h *ConversationHandler) toolGetMyClasses(clerkID string) string {
	if clerkID == "" {
		return `{"error":"no user id"}`
	}

	// Resolve clerk_id → teacher UUID
	var teacherID string
	h.db.Raw("SELECT id FROM teachers WHERE clerk_id = ? LIMIT 1", clerkID).Scan(&teacherID)
	if teacherID == "" {
		return `{"classes":[],"note":"no teacher record found"}`
	}

	var classes []dbClass
	h.db.Raw(
		"SELECT id, name, level, topic, description FROM classes WHERE teacher_id = ? ORDER BY name",
		teacherID,
	).Scan(&classes)

	out, _ := json.Marshal(map[string]any{"classes": classes})
	return string(out)
}

func (h *ConversationHandler) toolGetClassPresentations(clerkID, classID string) string {
	classUUID, err := uuid.Parse(classID)
	if err != nil {
		return `{"error":"invalid class_id"}`
	}
	ok, err := teacherOwnsClass(h.db, clerkID, classUUID)
	if err != nil {
		return `{"error":"authorization failed"}`
	}
	if !ok {
		return `{"error":"class not found"}`
	}
	var presentations []dbPresentation
	h.db.Raw(
		"SELECT id, topic, created_at FROM generated_resources WHERE class_id = ? AND type = 'presentation' ORDER BY created_at DESC LIMIT 10",
		classID,
	).Scan(&presentations)

	out, _ := json.Marshal(map[string]any{"class_id": classID, "presentations": presentations})
	return string(out)
}

type JSONRaw []byte

func (j *JSONRaw) Scan(value interface{}) error {
	if value == nil {
		*j = nil
		return nil
	}
	switch v := value.(type) {
	case []byte:
		*j = append((*j)[:0], v...)
		return nil
	case string:
		*j = append((*j)[:0], v...)
		return nil
	default:
		return fmt.Errorf("JSONRaw: unsupported type %T", value)
	}
}

func (h *ConversationHandler) toolGetClassStudents(clerkID, classID string) string {
	if classID == "" {
		return `{"error":"invalid class_id"}`
	}
	classUUID, err := uuid.Parse(classID)
	if err != nil {
		return `{"error":"invalid class_id"}`
	}
	ok, err := teacherOwnsClass(h.db, clerkID, classUUID)
	if err != nil {
		return `{"error":"authorization failed"}`
	}
	if !ok {
		return `{"error":"class not found"}`
	}
	var students []dbStudent
	h.db.Raw(
		"SELECT s.id, s.first_name, s.last_name, s.email FROM students s "+
			"JOIN student_classes sc ON sc.student_id = s.id "+
			"WHERE sc.class_id = ? AND sc.left_at IS NULL AND sc.deleted_at IS NULL "+
			"ORDER BY s.last_name, s.first_name",
		classID,
	).Scan(&students)

	out, _ := json.Marshal(map[string]any{"class_id": classID, "students": students})
	return string(out)
}

type dbOralExamSummary struct {
	ID     string `gorm:"column:id"     json:"id"`
	Title  string `gorm:"column:title"  json:"title"`
	Status string `gorm:"column:status" json:"status"`
}

func (h *ConversationHandler) toolGetClassOralExams(clerkID, classID string) string {
	if classID == "" {
		return `{"error":"invalid class_id"}`
	}
	classUUID, err := uuid.Parse(classID)
	if err != nil {
		return `{"error":"invalid class_id"}`
	}
	ok, err := teacherOwnsClass(h.db, clerkID, classUUID)
	if err != nil {
		return `{"error":"authorization failed"}`
	}
	if !ok {
		return `{"error":"class not found"}`
	}
	var exams []dbOralExamSummary
	h.db.Raw(
		"SELECT id, title, status FROM oral_exam_records WHERE class_id = ? AND deleted_at IS NULL ORDER BY created_at DESC",
		classID,
	).Scan(&exams)
	out, _ := json.Marshal(map[string]any{"class_id": classID, "total": len(exams), "exams": exams})
	return string(out)
}

type dbOralExam struct {
	ID           string  `gorm:"column:id"`
	Title        string  `gorm:"column:title"`
	Status       string  `gorm:"column:status"`
	SpeakerNames JSONRaw `gorm:"column:speaker_names"`
	Transcripts  JSONRaw `gorm:"column:transcripts"`
	Scores       JSONRaw `gorm:"column:scores"`
}

func (h *ConversationHandler) toolGetOralExamDetail(clerkID, examID string) string {
	if examID == "" {
		return `{"error":"invalid exam_id"}`
	}
	ok, err := teacherOwnsOralExam(h.db, clerkID, examID)
	if err != nil {
		return `{"error":"authorization failed"}`
	}
	if !ok {
		return `{"error":"oral exam not found"}`
	}
	var record dbOralExam
	h.db.Raw(
		"SELECT id, title, status, speaker_names, transcripts, scores FROM oral_exam_records WHERE id = ? AND deleted_at IS NULL",
		examID,
	).Scan(&record)

	if record.ID == "" {
		return `{"error":"oral exam not found"}`
	}

	out, _ := json.Marshal(map[string]any{
		"id":            record.ID,
		"title":         record.Title,
		"status":        record.Status,
		"speaker_names": json.RawMessage(record.SpeakerNames),
		"transcripts":   json.RawMessage(record.Transcripts),
		"scores":        json.RawMessage(record.Scores),
	})
	return string(out)
}
