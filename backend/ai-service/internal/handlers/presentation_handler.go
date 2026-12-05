package handlers

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math/rand"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strings"
	"time"

	"classforge/ai-service/internal/models"
	"github.com/google/uuid"
	"github.com/ledongthuc/pdf"
	"gorm.io/gorm"
)

// ── Config ────────────────────────────────────────────────────────────────────

type PresentationConfig struct {
	AzureEndpoint   string
	AzureKey        string
	AzureDeployment string
	MiniDeployment  string
	AzureAPIVersion string
	UnsplashKey     string
}

func LoadPresentationConfig() PresentationConfig {
	return PresentationConfig{
		AzureEndpoint:   mustPresentationEnv("AZURE_OPENAI_ENDPOINT"),
		AzureKey:        mustPresentationEnv("AZURE_OPENAI_KEY"),
		AzureDeployment: getPresentationEnv("AZURE_OPENAI_DEPLOYMENT", "gpt-4o"),
		MiniDeployment:  getPresentationEnv("AZURE_OPENAI_MINI_DEPLOYMENT", "gpt-4o-mini"),
		AzureAPIVersion: getPresentationEnv("AZURE_OPENAI_API_VERSION", "2024-02-01"),
		UnsplashKey:     mustPresentationEnv("UNSPLASH_ACCESS_KEY"),
	}
}

func mustPresentationEnv(key string) string {
	v := os.Getenv(key)
	if v == "" {
		log.Fatalf("missing required env var: %s", key)
	}
	return v
}

func getPresentationEnv(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

// ── Domain types ──────────────────────────────────────────────────────────────

type LessonImage struct {
	Base64 string `json:"base64"`
	Mime   string `json:"mime"`
}

type VocabItem struct {
	Word         string `json:"word"`
	Definition   string `json:"definition"`
	Example      string `json:"example"`
	ImageKeyword string `json:"imageKeyword"`
	ImageURL     string `json:"imageUrl"`
}

type Slide struct {
	Title               string      `json:"title"`
	Subtitle            string      `json:"subtitle"`
	Bullets             []string    `json:"bullets"`
	Note                string      `json:"note"`
	Vocabulary          []VocabItem `json:"vocabulary"`
	Examples            []string    `json:"examples"`
	Exercise            []string    `json:"exercise"`
	ContentImageKeyword string      `json:"contentImageKeyword"`
	ContentImageURL     string      `json:"contentImageUrl"`
	SpeakerNotes        string      `json:"speakerNotes"`
	ImageKeyword        string      `json:"imageKeyword"`
	ImageURL            string      `json:"imageUrl"`
}

type Presentation struct {
	Title  string  `json:"title"`
	Slides []Slide `json:"slides"`
}

type gptVocabItem struct {
	Word         string `json:"word"`
	Definition   string `json:"definition"`
	Example      string `json:"example"`
	ImageKeyword string `json:"imageKeyword"`
}

type gptSlide struct {
	Title               string         `json:"title"`
	Subtitle            string         `json:"subtitle"`
	Bullets             []string       `json:"bullets"`
	Note                string         `json:"note"`
	Vocabulary          []gptVocabItem `json:"vocabulary"`
	Examples            []string       `json:"examples"`
	Exercise            []string       `json:"exercise"`
	ContentImageKeyword string         `json:"contentImageKeyword"`
	SpeakerNotes        string         `json:"speakerNotes"`
	ImageKeyword        string         `json:"imageKeyword"`
}

type gptPresentation struct {
	Title  string     `json:"title"`
	Slides []gptSlide `json:"slides"`
}

type SlidePlanItem struct {
	ID            string `json:"id"`
	Type          string `json:"type"`
	ProposedTitle string `json:"proposedTitle"`
	Description   string `json:"description"`
}

type ContentSummary struct {
	VocabularyFound []string `json:"vocabularyFound"`
	GrammarPoints   []string `json:"grammarPoints"`
	ExercisesFound  bool     `json:"exercisesFound"`
}

type SlidePlan struct {
	SuggestedTitle string          `json:"suggestedTitle"`
	Summary        ContentSummary  `json:"summary"`
	Slides         []SlidePlanItem `json:"slides"`
}

type GenerateRequest struct {
	ClassID      string          `json:"class_id"`
	Topic        string          `json:"topic"`
	Level        string          `json:"level"`
	Description  string          `json:"description"`
	LessonText   string          `json:"lesson_text"`
	LessonImages []LessonImage   `json:"lesson_images"`
	NumSlides    int             `json:"num_slides"`
	SlidePlan    []SlidePlanItem `json:"slide_plan"`
}

type ContentRequest struct {
	ClassID     string `json:"class_id"`
	Topic       string `json:"topic"`
	Level       string `json:"level"`
	Description string `json:"description"`
}

// ── Azure OpenAI types ────────────────────────────────────────────────────────

type oaiTextPart struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

type oaiImagePart struct {
	Type     string      `json:"type"`
	ImageURL oaiImageURL `json:"image_url"`
}

type oaiImageURL struct {
	URL    string `json:"url"`
	Detail string `json:"detail,omitempty"`
}

// ── Unsplash types ────────────────────────────────────────────────────────────

type unsplashResponse struct {
	Results []struct {
		URLs struct {
			Regular string `json:"regular"`
		} `json:"urls"`
	} `json:"results"`
}

// ── Rating storage ────────────────────────────────────────────────────────────

type ratingFeedback struct {
	Good []models.PresentationRating
	Bad  []models.PresentationRating
}

// ── Handler ───────────────────────────────────────────────────────────────────

type PresentationHandler struct {
	db  *gorm.DB
	cfg PresentationConfig
}

func NewPresentationHandler(db *gorm.DB, cfg PresentationConfig) *PresentationHandler {
	return &PresentationHandler{db: db, cfg: cfg}
}

func (h *PresentationHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/presentations")
	path = strings.TrimPrefix(path, "/")
	parts := strings.SplitN(path, "/", 3)
	id := parts[0]

	// No ID — collection-level actions
	if id == "" {
		switch r.Method {
		case http.MethodPost:
			// Dispatch by query param action
			action := r.URL.Query().Get("action")
			switch action {
			case "generate-content":
				h.handleGenerateContent(w, r)
			case "analyze":
				h.handleAnalyze(w, r)
			case "generate":
				h.handleGenerate(w, r)
			case "extract-pdf":
				h.handleExtractPDF(w, r)
			default:
				writeError(w, http.StatusBadRequest, "unknown action; use ?action=generate-content|analyze|generate|extract-pdf")
			}
		default:
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	// /{id}/rate
	if len(parts) >= 2 && parts[1] == "rate" {
		if r.Method == http.MethodPost {
			h.handleRate(w, r, id)
		} else {
			writeError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	writeError(w, http.StatusNotFound, "not found")
}

// ── POST /api/presentations?action=generate-content ───────────────────────────

func (h *PresentationHandler) handleGenerateContent(w http.ResponseWriter, r *http.Request) {
	var req ContentRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	req.Topic = strings.TrimSpace(req.Topic)
	if req.Topic == "" {
		writeError(w, http.StatusBadRequest, "topic is required")
		return
	}
	if req.Level == "" {
		req.Level = "B1"
	}

	teacherClerkID := r.Header.Get("X-Clerk-User-ID")
	if teacherClerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	if req.ClassID != "" {
		classID, err := uuid.Parse(req.ClassID)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid class_id")
			return
		}
		ok, err := teacherOwnsClass(h.db, teacherClerkID, classID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to authorize class")
			return
		}
		if !ok {
			writeError(w, http.StatusNotFound, "class not found")
			return
		}
	}

	text, err := h.generateLessonContent(req, teacherClerkID)
	if err != nil {
		log.Printf("generate-content error: %v", err)
		writeError(w, http.StatusInternalServerError, "failed to generate content")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"lessonText": text})
}

// ── POST /api/presentations?action=analyze ────────────────────────────────────

func (h *PresentationHandler) handleAnalyze(w http.ResponseWriter, r *http.Request) {
	var req GenerateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	req.Topic = strings.TrimSpace(req.Topic)
	if req.Topic == "" {
		writeError(w, http.StatusBadRequest, "topic is required")
		return
	}
	if req.Level == "" {
		req.Level = "B1"
	}
	if req.NumSlides < 4 {
		req.NumSlides = 8
	}
	if req.NumSlides > 30 {
		req.NumSlides = 30
	}

	teacherClerkID := r.Header.Get("X-Clerk-User-ID")
	if teacherClerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	if req.ClassID != "" {
		classID, err := uuid.Parse(req.ClassID)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid class_id")
			return
		}
		ok, err := teacherOwnsClass(h.db, teacherClerkID, classID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to authorize class")
			return
		}
		if !ok {
			writeError(w, http.StatusNotFound, "class not found")
			return
		}
	}
	plan, err := h.analyzeLesson(req, teacherClerkID)
	if err != nil {
		log.Printf("analyze error: %v", err)
		writeError(w, http.StatusInternalServerError, "failed to analyze lesson")
		return
	}
	writeJSON(w, http.StatusOK, plan)
}

// ── POST /api/presentations?action=generate ───────────────────────────────────

func (h *PresentationHandler) handleGenerate(w http.ResponseWriter, r *http.Request) {
	var req GenerateRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	req.Topic = strings.TrimSpace(req.Topic)
	if req.Topic == "" {
		writeError(w, http.StatusBadRequest, "topic is required")
		return
	}
	if req.Level == "" {
		req.Level = "B1"
	}
	if req.NumSlides < 4 {
		req.NumSlides = 8
	}
	if req.NumSlides > 30 {
		req.NumSlides = 30
	}
	if len(req.SlidePlan) > 0 {
		req.NumSlides = len(req.SlidePlan)
	}
	teacherClerkID := r.Header.Get("X-Clerk-User-ID")
	if teacherClerkID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	if req.ClassID != "" {
		classID, err := uuid.Parse(req.ClassID)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid class_id")
			return
		}
		ok, err := teacherOwnsClass(h.db, teacherClerkID, classID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to authorize class")
			return
		}
		if !ok {
			writeError(w, http.StatusNotFound, "class not found")
			return
		}
	}

	gptResult, err := h.generateSlides(req, teacherClerkID)
	if err != nil {
		log.Printf("GPT error: %v", err)
		writeError(w, http.StatusInternalServerError, "failed to generate slides")
		return
	}

	// Fan-out Unsplash fetches in parallel
	type fetchJob struct {
		kind     int // 0 background, 1 content, 2 vocab
		slideIdx int
		vocabIdx int
		keyword  string
	}
	type fetchResult struct {
		kind     int
		slideIdx int
		vocabIdx int
		url      string
	}

	var jobs []fetchJob
	for i, s := range gptResult.Slides {
		jobs = append(jobs, fetchJob{0, i, -1, s.ImageKeyword})
		if s.ContentImageKeyword != "" {
			jobs = append(jobs, fetchJob{1, i, -1, s.ContentImageKeyword})
		}
		limit := len(s.Vocabulary)
		if limit > 6 {
			limit = 6
		}
		for j := 0; j < limit; j++ {
			if s.Vocabulary[j].ImageKeyword != "" {
				jobs = append(jobs, fetchJob{2, i, j, s.Vocabulary[j].ImageKeyword})
			}
		}
	}

	resCh := make(chan fetchResult, len(jobs))
	for _, job := range jobs {
		go func(j fetchJob) {
			resCh <- fetchResult{j.kind, j.slideIdx, j.vocabIdx, h.fetchUnsplashImage(j.keyword)}
		}(job)
	}

	bgURLs := make([]string, len(gptResult.Slides))
	contentURLs := make([]string, len(gptResult.Slides))
	vocabURLs := make(map[[2]int]string)

	for range jobs {
		res := <-resCh
		switch res.kind {
		case 0:
			bgURLs[res.slideIdx] = res.url
		case 1:
			contentURLs[res.slideIdx] = res.url
		case 2:
			vocabURLs[[2]int{res.slideIdx, res.vocabIdx}] = res.url
		}
	}

	slides := make([]Slide, len(gptResult.Slides))
	for i, s := range gptResult.Slides {
		vocab := make([]VocabItem, len(s.Vocabulary))
		for j, v := range s.Vocabulary {
			vocab[j] = VocabItem{
				Word:         v.Word,
				Definition:   v.Definition,
				Example:      v.Example,
				ImageKeyword: v.ImageKeyword,
				ImageURL:     vocabURLs[[2]int{i, j}],
			}
		}
		slides[i] = Slide{
			Title:               s.Title,
			Subtitle:            s.Subtitle,
			Bullets:             s.Bullets,
			Note:                s.Note,
			Vocabulary:          vocab,
			Examples:            s.Examples,
			Exercise:            s.Exercise,
			ContentImageKeyword: s.ContentImageKeyword,
			ContentImageURL:     contentURLs[i],
			SpeakerNotes:        s.SpeakerNotes,
			ImageKeyword:        s.ImageKeyword,
			ImageURL:            bgURLs[i],
		}
	}

	pres := Presentation{Title: gptResult.Title, Slides: slides}

	// Auto-save to generated_resources if class_id provided
	var resourceID string
	if req.ClassID != "" {
		classID, err := uuid.Parse(req.ClassID)
		if err == nil {
			content := models.JSONB{}
			if b, err := json.Marshal(pres); err == nil {
				json.Unmarshal(b, &content) //nolint:errcheck
			}
			resource := &models.GeneratedResource{
				ClassID: classID,
				Type:    "presentation",
				Topic:   req.Topic,
				Content: content,
			}
			if err := h.db.Create(resource).Error; err != nil {
				log.Printf("failed to save presentation resource: %v", err)
			} else {
				resourceID = resource.ID.String()
			}
		}
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"resource_id": resourceID,
		"title":       pres.Title,
		"slides":      pres.Slides,
	})
}

// ── POST /api/presentations?action=extract-pdf ───────────────────────────────

func (h *PresentationHandler) handleExtractPDF(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(10 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "file too large (max 10 MB)")
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "missing file field")
		return
	}
	defer file.Close()

	if !strings.HasSuffix(strings.ToLower(header.Filename), ".pdf") {
		writeError(w, http.StatusBadRequest, "only PDF files are accepted")
		return
	}

	tmp, err := os.CreateTemp("", "upload-*.pdf")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create temp file")
		return
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()

	if _, err := io.Copy(tmp, file); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save upload")
		return
	}

	text, err := extractPDFText(tmp.Name())
	if err != nil {
		log.Printf("PDF extraction error: %v", err)
		writeError(w, http.StatusInternalServerError, "failed to extract text from PDF")
		return
	}

	if strings.TrimSpace(text) == "" {
		writeError(w, http.StatusUnprocessableEntity, "no text found — this may be a scanned PDF; try uploading a photo instead")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{"text": text})
}

func extractPDFText(path string) (string, error) {
	f, reader, err := pdf.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()

	plainText, err := reader.GetPlainText()
	if err != nil {
		return "", err
	}

	var buf strings.Builder
	if _, err := io.Copy(&buf, plainText); err != nil {
		return "", err
	}
	return buf.String(), nil
}

// ── POST /api/presentations/{id}/rate ─────────────────────────────────────────

func (h *PresentationHandler) handleRate(w http.ResponseWriter, r *http.Request, rawID string) {
	resourceID, err := uuid.Parse(rawID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid resource id")
		return
	}

	teacherID := r.Header.Get("X-Clerk-User-ID")
	if teacherID == "" {
		writeError(w, http.StatusUnauthorized, "missing teacher identity")
		return
	}
	ok, err := teacherOwnsResource(h.db, teacherID, resourceID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to authorize resource")
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, "resource not found")
		return
	}

	var body struct {
		Liked   bool            `json:"liked"`
		Comment string          `json:"comment"`
		Slides  json.RawMessage `json:"slides"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	rating := &models.PresentationRating{
		ResourceID:     resourceID,
		TeacherID:      teacherID,
		Liked:          body.Liked,
		Comment:        strings.TrimSpace(body.Comment),
		SlidesSnapshot: models.JSONRaw(body.Slides),
		CreatedAt:      time.Now(),
	}
	if err := h.db.Create(rating).Error; err != nil {
		log.Printf("rating save error: %v", err)
		writeError(w, http.StatusInternalServerError, "failed to save rating")
		return
	}

	vote := "👍"
	if !body.Liked {
		vote = "👎"
	}
	log.Printf("presentation rating saved: %s resource=%s teacher=%s", vote, rawID, teacherID)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// ── Rating feedback (few-shot learning) ──────────────────────────────────────

func (h *PresentationHandler) getRatingFeedback() ratingFeedback {
	var ratings []models.PresentationRating
	h.db.Order("created_at DESC").Limit(100).Find(&ratings)

	var good, bad []models.PresentationRating
	for _, r := range ratings {
		if r.Liked {
			good = append(good, r)
		} else if strings.TrimSpace(r.Comment) != "" {
			bad = append(bad, r)
		}
	}

	sort.Slice(good, func(i, j int) bool { return good[i].CreatedAt.After(good[j].CreatedAt) })
	if len(good) > 3 {
		good = good[:3]
	}
	sort.Slice(bad, func(i, j int) bool { return bad[i].CreatedAt.After(bad[j].CreatedAt) })
	if len(bad) > 3 {
		bad = bad[:3]
	}

	return ratingFeedback{Good: good, Bad: bad}
}

// ── Slide generation ──────────────────────────────────────────────────────────

func (h *PresentationHandler) generateSlides(req GenerateRequest, teacherClerkID string) (*gptPresentation, error) {
	systemMsg := oaiMessage{
		Role:    "system",
		Content: "You are a JSON-only presentation generator for English teachers. Never output anything except valid JSON.",
	}

	feedback := ratingFeedback{} // disabled: old PPTX feedback skews new Reveal.js output
	basePrompt := h.buildPrompt(req, feedback)

	var userMsg oaiMessage
	if len(req.LessonImages) > 0 {
		images := req.LessonImages
		if len(images) > 10 {
			images = images[:10]
		}
		imageWord := "image"
		if len(images) > 1 {
			imageWord = fmt.Sprintf("%d images", len(images))
		}
		parts := []any{
			oaiTextPart{
				Type: "text",
				Text: basePrompt + fmt.Sprintf(
					"\n\nThe teacher has uploaded %s of their textbook lesson pages. Read them carefully and use their content — vocabulary, grammar rules, exercises, examples — as the primary source for the presentation slides.",
					imageWord,
				),
			},
		}
		for _, img := range images {
			mime := img.Mime
			if mime == "" {
				mime = "image/jpeg"
			}
			parts = append(parts, oaiImagePart{
				Type:     "image_url",
				ImageURL: oaiImageURL{URL: fmt.Sprintf("data:%s;base64,%s", mime, img.Base64), Detail: "high"},
			})
		}
		userMsg = oaiMessage{Role: "user", Content: parts}
	} else {
		userMsg = oaiMessage{Role: "user", Content: basePrompt}
	}

	maxTokens := req.NumSlides * 400
	if maxTokens < 2000 {
		maxTokens = 2000
	}

	oaiReq := oaiRequest{
		Messages:       []oaiMessage{systemMsg, userMsg},
		Temperature:    0.7,
		MaxTokens:      maxTokens,
		ResponseFormat: &oaiFormat{Type: "json_object"},
	}

	content, err := callAzureOpenAI(h.cfg, oaiReq, teacherClerkID, "presentation_plan")
	if err != nil {
		return nil, err
	}

	var pres gptPresentation
	if err := json.Unmarshal([]byte(content), &pres); err != nil {
		return nil, fmt.Errorf("failed to parse GPT JSON: %w\nraw: %s", err, content)
	}
	return &pres, nil
}

func (h *PresentationHandler) analyzeLesson(req GenerateRequest, teacherClerkID string) (*SlidePlan, error) {
	systemMsg := oaiMessage{
		Role:    "system",
		Content: "You are a JSON-only lesson planner. Never output anything except valid JSON.",
	}

	prompt := h.buildAnalyzePrompt(req)

	var userMsg oaiMessage
	if len(req.LessonImages) > 0 {
		images := req.LessonImages
		if len(images) > 10 {
			images = images[:10]
		}
		parts := []any{oaiTextPart{Type: "text", Text: prompt}}
		for _, img := range images {
			mime := img.Mime
			if mime == "" {
				mime = "image/jpeg"
			}
			parts = append(parts, oaiImagePart{
				Type:     "image_url",
				ImageURL: oaiImageURL{URL: fmt.Sprintf("data:%s;base64,%s", mime, img.Base64), Detail: "high"},
			})
		}
		userMsg = oaiMessage{Role: "user", Content: parts}
	} else {
		userMsg = oaiMessage{Role: "user", Content: prompt}
	}

	analyzeTokens := req.NumSlides*150 + 600
	if analyzeTokens < 1500 {
		analyzeTokens = 1500
	}

	oaiReq := oaiRequest{
		Messages:       []oaiMessage{systemMsg, userMsg},
		Temperature:    0.4,
		MaxTokens:      analyzeTokens,
		ResponseFormat: &oaiFormat{Type: "json_object"},
	}

	content, err := callAzureOpenAI(h.cfg, oaiReq, teacherClerkID, "presentation_analysis")
	if err != nil {
		return nil, err
	}

	var plan SlidePlan
	if err := json.Unmarshal([]byte(content), &plan); err != nil {
		return nil, fmt.Errorf("failed to parse plan JSON: %w\nraw: %s", err, content)
	}
	for i := range plan.Slides {
		if plan.Slides[i].ID == "" {
			plan.Slides[i].ID = fmt.Sprintf("%d", i+1)
		}
	}
	return &plan, nil
}

func (h *PresentationHandler) generateLessonContent(req ContentRequest, teacherClerkID string) (string, error) {
	prompt := h.buildContentPrompt(req)
	systemMsg := oaiMessage{
		Role:    "system",
		Content: "You are an expert English language teacher creating lesson material. Write clear, accurate, classroom-ready content.",
	}
	userMsg := oaiMessage{Role: "user", Content: prompt}

	oaiReq := oaiRequest{
		Messages:    []oaiMessage{systemMsg, userMsg},
		Temperature: 0.6,
		MaxTokens:   4000,
	}

	return callAzureOpenAI(h.cfg, oaiReq, teacherClerkID, "presentation_content")
}

// ── Unsplash ──────────────────────────────────────────────────────────────────

func (h *PresentationHandler) fetchUnsplashImage(keyword string) string {
	if keyword == "" {
		keyword = "education"
	}
	apiURL := fmt.Sprintf(
		"https://api.unsplash.com/search/photos?query=%s&per_page=10&orientation=landscape",
		url.QueryEscape(keyword),
	)
	req, err := http.NewRequest(http.MethodGet, apiURL, nil)
	if err != nil {
		return fallbackImage()
	}
	req.Header.Set("Authorization", "Client-ID "+h.cfg.UnsplashKey)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fallbackImage()
	}
	defer resp.Body.Close()

	var result unsplashResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil || len(result.Results) == 0 {
		return fallbackImage()
	}
	return result.Results[rand.Intn(len(result.Results))].URLs.Regular
}

func fallbackImage() string {
	return "https://picsum.photos/1920/1080"
}

// ── Prompt builders ───────────────────────────────────────────────────────────

func (h *PresentationHandler) buildPrompt(req GenerateRequest, feedback ratingFeedback) string {
	var sb strings.Builder

	sb.WriteString("You are an expert English language teacher and presentation designer.\n")
	sb.WriteString("Generate a structured lesson presentation as JSON.\n\n")
	sb.WriteString("Class details:\n")
	sb.WriteString(fmt.Sprintf("- Topic: %s\n", req.Topic))
	sb.WriteString(fmt.Sprintf("- Level: %s\n", req.Level))
	if req.Description != "" {
		sb.WriteString(fmt.Sprintf("- Additional context: %s\n", req.Description))
	}

	if req.LessonText != "" {
		sb.WriteString("\nThe teacher provided this lesson content from their textbook.\n")
		sb.WriteString("Use it as the primary source — keep the vocabulary, grammar rules, and examples from it:\n\n")
		sb.WriteString("--- LESSON CONTENT ---\n")
		text := req.LessonText
		if len(text) > 6000 {
			text = text[:6000] + "\n[... truncated ...]"
		}
		sb.WriteString(text)
		sb.WriteString("\n--- END LESSON CONTENT ---\n")
	}

	if len(req.SlidePlan) > 0 {
		sb.WriteString("\n## TEACHER-APPROVED SLIDE STRUCTURE\n")
		sb.WriteString("Generate EXACTLY these slides in this EXACT order. Do NOT add, remove, or reorder slides:\n\n")
		for i, s := range req.SlidePlan {
			sb.WriteString(fmt.Sprintf("%d. [%s] \"%s\" — %s\n", i+1, s.Type, s.ProposedTitle, s.Description))
		}
		sb.WriteString(fmt.Sprintf("\nTotal: %d slides.\n", len(req.SlidePlan)))
	}

	if len(feedback.Good) > 0 {
		sb.WriteString("\n## TEACHER-APPROVED REFERENCE PRESENTATIONS\n")
		sb.WriteString("The following were liked by real teachers. Study their slide structure, depth, and style — use them as quality benchmarks:\n\n")
		for i, ex := range feedback.Good {
			sb.WriteString(fmt.Sprintf("### Reference %d 👍\n", i+1))
			if ex.Comment != "" {
				sb.WriteString(fmt.Sprintf("Teacher said: \"%s\"\n", ex.Comment))
			}
			if len(ex.SlidesSnapshot) > 0 {
				// Trim to keep context manageable: cap each snapshot at ~2000 chars
				snap := string(ex.SlidesSnapshot)
				if len(snap) > 2000 {
					snap = snap[:2000] + "... (truncated)"
				}
				sb.WriteString("Slide structure:\n")
				sb.WriteString(snap)
				sb.WriteString("\n")
			}
			sb.WriteString("\n")
		}
	}

	if len(feedback.Bad) > 0 {
		sb.WriteString("## WHAT TEACHERS DISLIKED — DO NOT REPEAT THESE MISTAKES\n")
		sb.WriteString("These presentations were disliked. Avoid the patterns described in the feedback:\n\n")
		for _, ex := range feedback.Bad {
			sb.WriteString(fmt.Sprintf("❌ 👎 — Teacher said: \"%s\"\n", ex.Comment))
		}
		sb.WriteString("\n")
	}

	sb.WriteString(fmt.Sprintf(`
⚠️ CRITICAL RULE: The teacher will have NO ACCESS to the book or lesson material while presenting. Every single concept, word, rule, example, and activity from the lesson MUST be fully written out in the slides. Nothing can be left as a reference to "see page X" or "from the book". The presentation must be a complete, self-contained teaching resource.

Return ONLY valid JSON (no markdown, no code blocks).

Each slide uses these fields — populate the RIGHT ones per slide type:
{
  "title": "Slide title",
  "subtitle": "Short label above title (e.g. 'Vocabulary', 'Grammar Focus', 'Practice')",
  "bullets": ["key point or instruction"],
  "note": "ONE grammar rule or formula — highlighted box. E.g. 'Subject + HAVE/HAS + past participle'",
  "vocabulary": [
    { "word": "acquire", "definition": "to gain or obtain something over time", "example": "She acquired fluency after living abroad.", "imageKeyword": "learn" }
  ],
  "examples": ["I have visited Paris three times.", "She hasn't finished yet.", "Have you ever tried sushi? — Yes, I have!"],
  "exercise": ["Complete the sentence: 'I _____ (visit) Paris twice.'"],
  "contentImageKeyword": "travel",
  "speakerNotes": "3-5 sentences: what to say, what to ask students, timing, and tips",
  "imageKeyword": "city"
}

SLIDE TYPE RULES — use ONLY the appropriate fields, omit the rest:
- Title slide        → title + one bullets hook. No other fields.
- Objectives         → title + bullets (3-5 clear, measurable learning goals)
- Warm-up            → title + bullets (2-3 discussion questions or activity steps) + contentImageKeyword
- Vocabulary         → title + subtitle:"Vocabulary" + vocabulary array (4-6 words with imageKeyword per word). No bullets.
- Grammar Focus      → title + subtitle:"Grammar Focus" + note (the complete rule/formula) + examples (5-7 sentences) + contentImageKeyword
- More Examples      → title + examples (6-8 varied sentences, including questions and negatives) + contentImageKeyword
- Common Mistakes    → title + subtitle:"Common Mistakes" + bullets (❌ wrong → ✅ correct pairs)
- Guided Practice    → title + subtitle:"Practice" + exercise (4-6 concrete tasks) + contentImageKeyword
- Student Activity   → title + subtitle:"Student Activity" + bullets (clear step-by-step instructions)
- Wrap-up & Homework → title + bullets (3-4 key takeaways) + exercise (1-2 homework tasks)

CONTENT QUALITY RULES:
1. Extract REAL vocabulary, grammar rules, and examples from the lesson content.
2. Examples must be complete, natural sentences — affirmative, negative, and question forms.
3. Vocabulary definitions must be simple for the target level. Examples show meaning in context.
4. Exercises must be immediately doable. Include the answer pattern in parentheses.
5. Activities must have numbered steps, specify pair/group work and time (e.g. "5 min").
6. Speaker notes: what to say, questions to ask, expected responses, timing.
7. contentImageKeyword: single English word for illustrative photo (e.g. "airport" for travel).
8. imageKeyword: single English word for background photo mood.
9. NEVER leave content implied — list all vocabulary words across multiple slides if needed.

Generate EXACTLY %d slides:
{
  "title": "Presentation title",
  "slides": [ ...all slide objects... ]
}

Slide order:
1. Title slide
2. Learning Objectives
3. Warm-up
[remaining: Vocabulary (can be multiple), Grammar Focus, More Examples, Common Mistakes, Guided Practice, Student Activity, Wrap-up & Homework]`, req.NumSlides))

	return sb.String()
}

func (h *PresentationHandler) buildAnalyzePrompt(req GenerateRequest) string {
	var sb strings.Builder
	sb.WriteString("Analyze this English lesson and produce a concise slide plan.\n\n")
	sb.WriteString(fmt.Sprintf("Topic: %s\nLevel: %s\n", req.Topic, req.Level))
	if req.Description != "" {
		sb.WriteString(fmt.Sprintf("Context: %s\n", req.Description))
	}
	if req.LessonText != "" {
		text := req.LessonText
		if len(text) > 4000 {
			text = text[:4000] + "\n[truncated]"
		}
		sb.WriteString("\nLesson content:\n" + text + "\n")
	}
	sb.WriteString(fmt.Sprintf(`
Return ONLY valid JSON — no markdown, no code blocks:
{
  "suggestedTitle": "Short presentation title",
  "summary": {
    "vocabularyFound": ["word1", "word2"],
    "grammarPoints": ["Present Perfect with ever/never"],
    "exercisesFound": true
  },
  "slides": [
    { "id": "1", "type": "title", "proposedTitle": "Slide title", "description": "One sentence: what this slide will cover" }
  ]
}

Slide types: title · objectives · warmup · vocabulary · grammar · examples · practice · activity · wrapup
Rules:
- Suggest EXACTLY %d slides
- If the lesson has 7+ vocabulary items, split into multiple vocabulary slides (4-6 words each)
- Always start with title + objectives, end with wrapup
- Base slide titles and descriptions on ACTUAL content found in the lesson
`, req.NumSlides))
	return sb.String()
}

func (h *PresentationHandler) buildContentPrompt(req ContentRequest) string {
	var sb strings.Builder
	sb.WriteString(fmt.Sprintf("Create a comprehensive, classroom-ready lesson guide for English level %s on the topic: \"%s\"\n", req.Level, req.Topic))
	if req.Description != "" {
		sb.WriteString(fmt.Sprintf("Focus: %s\n", req.Description))
	}
	sb.WriteString(fmt.Sprintf(`
Write rich, detailed lesson content with ALL of the following sections. Use plain text with clear section headers.
Be thorough — this content will be used to generate a full presentation with many slides.

VOCABULARY
List 12-16 key words and phrases appropriate for %s level. For each entry:
  word or phrase: clear definition written at %s level
  Example: a full, natural sentence that shows the word in context

KEY PHRASES & EXPRESSIONS
6-8 useful phrases, idioms, or fixed expressions related to the topic.
For each: phrase, meaning, and a natural example in context.

GRAMMAR FOCUS
- Identify the main grammar structure(s) for this topic
- Write the complete rule/formula clearly
- Explain when and why this structure is used (2-3 sentences)
- Give the negative and question forms explicitly
- List 3-4 common student mistakes with corrections (❌ wrong → ✅ correct)

EXAMPLE SENTENCES
Write 16-20 varied sentences demonstrating grammar and vocabulary in use.
Group them: Affirmative (6-7), Negative (4-5), Questions and short answers (4-5 pairs), Mixed/real-world (2-3).

READING PASSAGE
A 200-250 word text that uses at least 8 vocabulary words naturally, contains target grammar, has a clear title.
Include 3-4 comprehension questions.

EXERCISES
6-8 varied practice activities including gap-fill, grammar transformation, error correction, sentence completion, conversation questions, and a mini writing task.
Include answer keys for activities 1-4.

PRONUNCIATION NOTES
2-3 short notes on stress, intonation, or sounds that are commonly tricky for this topic/level.

Write everything clearly and accurately. All content must be appropriate for %s level students.`, req.Level, req.Level, req.Level))
	return sb.String()
}

// ── Slide type inference ──────────────────────────────────────────────────────

func inferSlideType(s Slide, idx int) string {
	if idx == 0 {
		return "Title"
	}
	if len(s.Vocabulary) > 0 {
		return "Vocabulary"
	}
	if s.Note != "" && len(s.Examples) > 0 {
		return "Grammar Focus"
	}
	if s.Note != "" {
		return "Grammar Rule"
	}
	if len(s.Exercise) > 0 && len(s.Examples) == 0 {
		return "Practice"
	}
	if len(s.Examples) > 0 {
		return "Examples"
	}
	sub := strings.ToLower(s.Subtitle)
	if strings.Contains(sub, "object") {
		return "Objectives"
	}
	if strings.Contains(sub, "warm") {
		return "Warm-up"
	}
	if strings.Contains(sub, "wrap") || strings.Contains(sub, "homework") {
		return "Wrap-up"
	}
	return "Content"
}
