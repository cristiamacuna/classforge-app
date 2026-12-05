package main

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"classforge/oral-exam-service/internal/db"

	"github.com/google/uuid"
	"github.com/joho/godotenv"
)

func main() {
	if os.Getenv("PROCESSOR_MODE") == "true" {
		RunProcessor()
		return
	}
	_ = godotenv.Load()

	port := getenv("PORT", "8083")
	uploadDir := getenv("UPLOAD_DIR", "./uploads")
	speechKey := getenv("SPEECH_KEY", "")
	region := getenv("SPEECH_REGION", "")

	if speechKey == "" || region == "" {
		log.Fatal("SPEECH_KEY and SPEECH_REGION environment variables are required")
	}

	openAIEndpoint := getenv("AZURE_OPENAI_ENDPOINT", "")
	openAIKey := getenv("AZURE_OPENAI_API_KEY", getenv("OPENAI_API_KEY", ""))
	whisperDeployment := getenv("AZURE_OPENAI_TRANSCRIPTION_DEPLOYMENT", "gpt-4o-transcribe")
	openAIDeployment := getenv("AZURE_OPENAI_DEPLOYMENT", "gpt-4o")
	openAIMiniDeployment := getenv("AZURE_OPENAI_MINI_DEPLOYMENT", "gpt-4o-mini")
	openAIVersion := getenv("AZURE_OPENAI_API_VERSION", "2024-02-01")
	transcriptionAPIVersion := getenv("AZURE_OPENAI_TRANSCRIPTION_API_VERSION", openAIVersion)
	if openAIKey == "" {
		log.Println("[main] AZURE_OPENAI_API_KEY not set — Azure OpenAI transcription and language assessment will be unavailable")
	} else {
		log.Printf(
			"[main] Azure OpenAI configured — endpoint_host=%s transcription_deployment=%s transcription_api_version=%s chat_api_version=%s",
			endpointHostForLog(openAIEndpoint),
			whisperDeployment,
			transcriptionAPIVersion,
			openAIVersion,
		)
	}

	storageConnStr := getenv("AZURE_STORAGE_CONNECTION_STRING", "")
	storageContainer := getenv("AZURE_STORAGE_CONTAINER", "oral-exams")
	appEnv := getenv("APP_ENV", "prod")

	os.MkdirAll(uploadDir, 0755)
	SetEnrollmentDir(uploadDir)

	if storageConnStr != "" {
		if err := InitBlobStorage(storageConnStr, storageContainer); err != nil {
			log.Fatalf("[main] blob storage init failed: %v", err)
		}
		log.Printf("[main] Azure Blob Storage enabled — container: %s (Cool tier)", storageContainer)
	} else {
		log.Println("[main] AZURE_STORAGE_CONNECTION_STRING not set — using local disk")
	}

	jobSecret := getenv("JOB_SECRET", "")
	callbackURL := getenv("CALLBACK_URL", "")
	subscriptionID := getenv("AZURE_SUBSCRIPTION_ID", "")
	resourceGroup := getenv("AZURE_RESOURCE_GROUP", "")
	jobName := getenv("AZURE_JOB_NAME", "")
	jobImage := getenv("AZURE_JOB_IMAGE", "YOUR_REGISTRY.azurecr.io/oral-exam-processor:latest")
	if jobName != "" {
		if err := InitJobRunner(subscriptionID, resourceGroup, jobName, callbackURL, jobSecret, jobImage, storageContainer, appEnv); err != nil {
			log.Fatalf("[main] job runner init failed: %v", err)
		}
		log.Printf("[main] Azure Container Apps Job enabled — job: %s", jobName)
	}

	db.Connect()
	store := NewStore(db.DB)
	pipeline := NewPipeline(store, speechKey, region, openAIEndpoint, openAIKey, whisperDeployment, openAIDeployment, openAIMiniDeployment, openAIVersion, transcriptionAPIVersion)
	queue := NewProcessingQueue(pipeline)

	// On startup: recover any exams that were processing when the pod last died
	if stuck := store.RecoverStuckExams(); len(stuck) > 0 {
		log.Printf("[main] Recovering %d stuck exams from previous run", len(stuck))
		for _, r := range stuck {
			queue.Enqueue(r.ID, r.AudioFile, r.TeacherClerkID, r.SpeakersExpected, nil)
		}
	}

	// Watchdog: re-enqueue any exam stuck in processing for over 30 minutes
	queue.StartWatchdog(store, 15*time.Minute, 30*time.Minute)

	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "service": "oral-exam-service"})
	})

	// ── Upload ──────────────────────────────────────────────────────────────────
	mux.HandleFunc("POST /api/exams/upload", func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseMultipartForm(100 << 20); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "failed to parse form: " + err.Error()})
			return
		}

		classID := r.FormValue("class_id")
		if classID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "class_id is required"})
			return
		}
		teacherClerkID := r.Header.Get("X-Clerk-User-ID")

		files := r.MultipartForm.File["files"]
		if len(files) == 0 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "no files uploaded"})
			return
		}

		teacherInAudio := r.FormValue("teacher_in_audio") != "false"
		var speakersExpected int
		fmt.Sscanf(r.FormValue("speakers_expected"), "%d", &speakersExpected)

		var exams []*Exam
		for _, fh := range files {
			src, err := fh.Open()
			if err != nil {
				continue
			}

			examID := uuid.New().String()
			ext := filepath.Ext(fh.Filename)

			// Persist audio to blob storage or local disk.
			var audioRef string
			if BlobStorageEnabled() {
				tmp, err := os.CreateTemp("", "upload-*"+ext)
				if err != nil {
					src.Close()
					log.Printf("[upload] create temp: %v", err)
					continue
				}
				io.Copy(tmp, src)
				tmp.Close()
				src.Close()

				blobName := examID + ext
				if err := UploadToBlob(tmp.Name(), blobName); err != nil {
					os.Remove(tmp.Name())
					log.Printf("[upload] upload to blob: %v", err)
					continue
				}
				os.Remove(tmp.Name())
				audioRef = blobName
			} else {
				dstPath := filepath.Join(uploadDir, examID+ext)
				dst, err := os.Create(dstPath)
				if err != nil {
					src.Close()
					continue
				}
				io.Copy(dst, src)
				dst.Close()
				src.Close()
				audioRef = dstPath
			}

			title := strings.TrimSuffix(fh.Filename, ext)
			useEnrollment := EnrollmentExists(teacherClerkID)
			status := StatusPending
			if teacherInAudio && !useEnrollment {
				status = StatusPendingReview
			}

			exam := &Exam{
				ID:               examID,
				ClassID:          classID,
				TeacherClerkID:   teacherClerkID,
				Title:            title,
				Status:           status,
				AudioFile:        audioRef,
				TeacherInAudio:   teacherInAudio,
				SpeakersExpected: speakersExpected,
				SpeakerNames:     make(map[string]string),
				CreatedAt:        time.Now(),
				UpdatedAt:        time.Now(),
			}
			store.Create(exam)
			exams = append(exams, exam)

			if !teacherInAudio || useEnrollment {
				if JobRunnerEnabled() {
					if err := TriggerJob(examID, audioRef, speakersExpected, nil, teacherClerkID); err != nil {
						log.Printf("[upload] trigger job failed: %v", err)
					}
				} else {
					queue.Enqueue(examID, audioRef, teacherClerkID, speakersExpected, nil)
				}
			}
		}

		writeJSON(w, http.StatusCreated, exams)
	})

	// ── List (filtered by class_id) ─────────────────────────────────────────────
	mux.HandleFunc("GET /api/exams", func(w http.ResponseWriter, r *http.Request) {
		classID := r.URL.Query().Get("class_id")
		teacherClerkID := r.Header.Get("X-Clerk-User-ID")
		writeJSON(w, http.StatusOK, store.ListForTeacher(teacherClerkID, classID))
	})

	// ── Get ─────────────────────────────────────────────────────────────────────
	mux.HandleFunc("GET /api/exams/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		teacherClerkID := r.Header.Get("X-Clerk-User-ID")
		exam, ok := store.GetForTeacher(id, teacherClerkID)
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "exam not found"})
			return
		}
		writeJSON(w, http.StatusOK, exam)
	})

	// ── Delete ──────────────────────────────────────────────────────────────────
	mux.HandleFunc("DELETE /api/exams/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		teacherClerkID := r.Header.Get("X-Clerk-User-ID")
		exam, ok := store.GetForTeacher(id, teacherClerkID)
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "exam not found"})
			return
		}
		if BlobStorageEnabled() {
			if err := DeleteFromBlob(exam.AudioFile); err != nil {
				log.Printf("[delete] failed to remove blob for exam %s: %v", id, err)
			}
		} else {
			if err := os.Remove(exam.AudioFile); err != nil {
				log.Printf("[delete] failed to remove file for exam %s: %v", id, err)
			}
		}
		convertedPath := filepath.Join(uploadDir, exam.ID+"_converted.wav")
		if err := os.Remove(convertedPath); err != nil && !os.IsNotExist(err) {
			log.Printf("[delete] failed to remove converted cache for exam %s: %v", id, err)
		}
		segmentPattern := filepath.Join(uploadDir, exam.ID+"_seg_*.wav")
		segmentPaths, err := filepath.Glob(segmentPattern)
		if err != nil {
			log.Printf("[delete] failed to glob segment caches for exam %s: %v", id, err)
		} else {
			for _, segPath := range segmentPaths {
				if err := os.Remove(segPath); err != nil {
					log.Printf("[delete] failed to remove segment cache %s for exam %s: %v", segPath, id, err)
				}
			}
		}
		store.Delete(id)
		w.WriteHeader(http.StatusNoContent)
	})

	// ── Bulk delete ─────────────────────────────────────────────────────────────
	mux.HandleFunc("DELETE /api/exams", func(w http.ResponseWriter, r *http.Request) {
		teacherClerkID := r.Header.Get("X-Clerk-User-ID")
		var body struct {
			IDs []string `json:"ids"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.IDs) == 0 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ids required"})
			return
		}
		for _, id := range body.IDs {
			exam, ok := store.GetForTeacher(id, teacherClerkID)
			if !ok {
				continue
			}
			if BlobStorageEnabled() {
				if err := DeleteFromBlob(exam.AudioFile); err != nil {
					log.Printf("[bulk-delete] failed to remove blob for exam %s: %v", id, err)
				}
			} else {
				if err := os.Remove(exam.AudioFile); err != nil {
					log.Printf("[bulk-delete] failed to remove file for exam %s: %v", id, err)
				}
			}
			convertedPath := filepath.Join(uploadDir, exam.ID+"_converted.wav")
			if err := os.Remove(convertedPath); err != nil && !os.IsNotExist(err) {
				log.Printf("[bulk-delete] failed to remove converted cache for exam %s: %v", id, err)
			}
			segmentPaths, err := filepath.Glob(filepath.Join(uploadDir, exam.ID+"_seg_*.wav"))
			if err == nil {
				for _, p := range segmentPaths {
					os.Remove(p)
				}
			}
			store.Delete(id)
		}
		w.WriteHeader(http.StatusNoContent)
	})

	// ── Process (teacher segment review) ────────────────────────────────────────
	mux.HandleFunc("POST /api/exams/{id}/process", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		teacherClerkID := r.Header.Get("X-Clerk-User-ID")
		exam, ok := store.GetForTeacher(id, teacherClerkID)
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "exam not found"})
			return
		}
		if exam.Status != StatusPendingReview {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "exam is not awaiting review"})
			return
		}

		var body struct {
			ExcludedSegments []TimeSegment `json:"excluded_segments"`
		}
		json.NewDecoder(r.Body).Decode(&body)

		speakers := exam.SpeakersExpected
		if len(body.ExcludedSegments) > 0 && speakers > 0 {
			speakers--
		}

		store.Update(id, func(e *Exam) { e.Status = StatusPending })
		if JobRunnerEnabled() {
			if err := TriggerJob(id, exam.AudioFile, speakers, body.ExcludedSegments, exam.TeacherClerkID); err != nil {
				log.Printf("[process] trigger job failed: %v", err)
			}
		} else {
			queue.Enqueue(id, exam.AudioFile, exam.TeacherClerkID, speakers, body.ExcludedSegments)
		}
		writeJSON(w, http.StatusAccepted, map[string]string{"status": "processing"})
	})

	// POST /api/exams/{id}/complete — internal callback from processor job
	mux.HandleFunc("POST /api/exams/{id}/complete", func(w http.ResponseWriter, r *http.Request) {
		if jobSecret != "" && r.Header.Get("X-Job-Secret") != jobSecret {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
			return
		}
		id := r.PathValue("id")
		var body struct {
			Transcripts             []Transcript   `json:"transcripts"`
			Scores                  []SpeakerScore `json:"scores"`
			Error                   string         `json:"error"`
			TeacherClerkID          string         `json:"teacher_clerk_id"`
			AudioSeconds            int            `json:"audio_seconds"`
			LanguageAssessmentCount int            `json:"language_assessment_count"`
			SuggestedNames          []string       `json:"suggested_names"`
		}
		json.NewDecoder(r.Body).Decode(&body)
		if body.Error != "" {
			store.Update(id, func(e *Exam) {
				e.Status = StatusFailed
				e.Error = body.Error
			})
		} else {
			store.Update(id, func(e *Exam) {
				e.Transcripts = body.Transcripts
				e.Scores = body.Scores
				e.Status = StatusCompleted
				e.SuggestedNames = body.SuggestedNames
			})
			reportUsage(body.TeacherClerkID, "transcription", 0, 0, body.AudioSeconds)
			for i := 0; i < body.LanguageAssessmentCount; i++ {
				reportUsage(body.TeacherClerkID, "language_assessment", 0, 0, 0)
			}
		}
		w.WriteHeader(http.StatusNoContent)
	})

	// ── Rename speakers ─────────────────────────────────────────────────────────
	mux.HandleFunc("PATCH /api/exams/{id}/speakers", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		var names map[string]string
		if err := json.NewDecoder(r.Body).Decode(&names); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid body"})
			return
		}
		teacherClerkID := r.Header.Get("X-Clerk-User-ID")
		_, ok := store.GetForTeacher(id, teacherClerkID)
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "exam not found"})
			return
		}
		store.Update(id, func(e *Exam) {
			if e.SpeakerNames == nil {
				e.SpeakerNames = make(map[string]string)
			}
			for k, v := range names {
				e.SpeakerNames[k] = v
			}
			seenIDs := map[string]struct{}{}
			var orderedIDs []string
			for _, t := range e.Transcripts {
				if _, ok := seenIDs[t.SpeakerID]; !ok {
					seenIDs[t.SpeakerID] = struct{}{}
					orderedIDs = append(orderedIDs, t.SpeakerID)
				}
			}
			var orderedNames []string
			for _, sid := range orderedIDs {
				if name, ok := e.SpeakerNames[sid]; ok {
					name = strings.TrimSpace(name)
					if name != "" {
						orderedNames = append(orderedNames, name)
					}
				}
			}
			if len(orderedNames) > 0 {
				e.Title = strings.Join(orderedNames, " & ")
			}
		})
		exam, _ := store.Get(id)
		writeJSON(w, http.StatusOK, exam)
	})

	// ── Full audio ──────────────────────────────────────────────────────────────
	mux.HandleFunc("GET /api/exams/{id}/audio", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		teacherClerkID := r.Header.Get("X-Clerk-User-ID")
		exam, ok := store.GetForTeacher(id, teacherClerkID)
		if !ok {
			http.Error(w, "exam not found", http.StatusNotFound)
			return
		}
		if BlobStorageEnabled() {
			tmp, err := os.CreateTemp("", "audio-*"+filepath.Ext(exam.AudioFile))
			if err != nil {
				http.Error(w, "internal error", http.StatusInternalServerError)
				return
			}
			tmp.Close()
			defer os.Remove(tmp.Name())
			if err := DownloadFromBlob(exam.AudioFile, tmp.Name()); err != nil {
				http.Error(w, "audio not available", http.StatusInternalServerError)
				return
			}
			http.ServeFile(w, r, tmp.Name())
			return
		}
		http.ServeFile(w, r, exam.AudioFile)
	})

	// ── Audio segment ───────────────────────────────────────────────────────────
	mux.HandleFunc("GET /api/exams/{id}/audio/{index}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		indexStr := r.PathValue("index")
		var idx int
		fmt.Sscanf(indexStr, "%d", &idx)

		teacherClerkID := r.Header.Get("X-Clerk-User-ID")
		exam, ok := store.GetForTeacher(id, teacherClerkID)
		if !ok {
			http.Error(w, "exam not found", http.StatusNotFound)
			return
		}
		if idx < 0 || idx >= len(exam.Transcripts) {
			http.Error(w, "invalid segment index", http.StatusBadRequest)
			return
		}

		t := exam.Transcripts[idx]

		segCachePath := filepath.Join(uploadDir, exam.ID+fmt.Sprintf("_seg_%d.wav", idx))
		if _, err := os.Stat(segCachePath); err == nil {
			w.Header().Set("Content-Type", "audio/wav")
			w.Header().Set("Cache-Control", "public, max-age=3600")
			http.ServeFile(w, r, segCachePath)
			return
		}

		// Resolve the audio to a local path, downloading from blob when needed.
		audioPath := exam.AudioFile
		if BlobStorageEnabled() {
			tmpDir, err := os.MkdirTemp("", "seg-dl-*")
			if err != nil {
				http.Error(w, "internal error", http.StatusInternalServerError)
				return
			}
			defer os.RemoveAll(tmpDir)

			ext := filepath.Ext(exam.AudioFile)
			localAudio := filepath.Join(tmpDir, "audio"+ext)
			if err := DownloadFromBlob(exam.AudioFile, localAudio); err != nil {
				http.Error(w, "audio not available", http.StatusInternalServerError)
				return
			}
			audioPath = localAudio
		}

		wavCachePath := filepath.Join(uploadDir, exam.ID+"_converted.wav")
		wavPath := ""
		if _, err := os.Stat(wavCachePath); err == nil {
			wavPath = wavCachePath
		} else if filepath.Ext(audioPath) == ".wav" {
			wavPath = audioPath
		} else {
			if err := convertToWavAt(audioPath, wavCachePath); err != nil {
				http.Error(w, "audio not available", http.StatusInternalServerError)
				return
			}
			wavPath = wavCachePath
		}

		if err := ExtractAudioSegment(wavPath, t.OffsetMs, t.DurationMs, segCachePath); err != nil {
			http.Error(w, "failed to extract segment", http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "audio/wav")
		w.Header().Set("Cache-Control", "public, max-age=3600")
		http.ServeFile(w, r, segCachePath)
	})

	// ── Teacher voice enrollment ─────────────────────────────────────────────────
	mux.HandleFunc("GET /api/teacher/enrollment", func(w http.ResponseWriter, r *http.Request) {
		teacherID := r.Header.Get("X-Clerk-User-ID")
		if teacherID == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing teacher id"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"enrolled": EnrollmentExists(teacherID)})
	})

	mux.HandleFunc("POST /api/teacher/enroll", func(w http.ResponseWriter, r *http.Request) {
		// Block re-enrollment while any of THIS teacher's exams are pending or
		// processing to avoid corrupting the enrollment reference mid-pipeline.
		enrollTeacherID := r.Header.Get("X-Clerk-User-ID")
		if store.HasActiveExams(enrollTeacherID) {
			writeJSON(w, http.StatusConflict, map[string]string{
				"error": "cannot re-enroll while exams are being processed",
			})
			return
		}

		if err := r.ParseMultipartForm(50 << 20); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "parse form: " + err.Error()})
			return
		}
		file, header, err := r.FormFile("audio")
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "get file: " + err.Error()})
			return
		}
		defer file.Close()

		ext := filepath.Ext(header.Filename)
		if ext == "" {
			ext = ".webm"
		}
		tmpPath := filepath.Join(os.TempDir(), "enrollment_upload"+ext)
		dst, err := os.Create(tmpPath)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "create temp: " + err.Error()})
			return
		}
		io.Copy(dst, file)
		dst.Close()
		defer os.Remove(tmpPath)

		teacherID := r.Header.Get("X-Clerk-User-ID")
		if teacherID == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing teacher id"})
			return
		}
		if err := SaveEnrollmentAudio(tmpPath, teacherID); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "save enrollment: " + err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"enrolled": true})
	})

	mux.HandleFunc("DELETE /api/teacher/enrollment", func(w http.ResponseWriter, r *http.Request) {
		teacherID := r.Header.Get("X-Clerk-User-ID")
		if teacherID == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing teacher id"})
			return
		}
		if !EnrollmentExists(teacherID) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "no enrollment found"})
			return
		}
		if err := DeleteEnrollment(teacherID); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "delete enrollment: " + err.Error()})
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})

	// Internal: delete enrollment by teacher ID (called by class-service on teacher deletion)
	mux.HandleFunc("DELETE /api/internal/enrollment/{teacherID}", func(w http.ResponseWriter, r *http.Request) {
		teacherID := r.PathValue("teacherID")
		if teacherID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "missing teacher id"})
			return
		}
		if !EnrollmentExists(teacherID) {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if err := DeleteEnrollment(teacherID); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "delete enrollment: " + err.Error()})
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})

	// ── SSE ─────────────────────────────────────────────────────────────────────
	mux.HandleFunc("GET /api/events", func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "streaming not supported", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")
		flusher.Flush()

		ch := store.Subscribe()
		defer store.Unsubscribe(ch)

		for {
			select {
			case event := <-ch:
				data, _ := json.Marshal(event)
				fmt.Fprintf(w, "data: %s\n\n", data)
				flusher.Flush()
			case <-r.Context().Done():
				return
			}
		}
	})

	log.Printf("oral-exam-service starting on :%s", port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatal(err)
	}
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func getenv(key, def string) string {
	if v, ok := lookupEnv(key); ok {
		return v
	}
	return def
}

func lookupEnv(key string) (string, bool) {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return "", false
	}
	switch strings.ToLower(v) {
	case "null", "<nil>", "nil", "undefined":
		return "", false
	default:
		return v, true
	}
}
