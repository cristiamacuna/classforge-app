package main

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"log"
	"sort"
	"sync"
	"time"

	"gorm.io/gorm"
)

// ── JSONB helper ─────────────────────────────────────────────────────────────

// JSONRaw stores arbitrary JSON in a Postgres JSONB column.
type JSONRaw []byte

func (j JSONRaw) Value() (driver.Value, error) {
	if len(j) == 0 {
		return nil, nil
	}
	return []byte(j), nil
}

func (j *JSONRaw) Scan(value interface{}) error {
	if value == nil {
		*j = nil
		return nil
	}
	switch v := value.(type) {
	case []byte:
		*j = make(JSONRaw, len(v))
		copy(*j, v)
	case string:
		*j = JSONRaw(v)
	default:
		return fmt.Errorf("cannot scan %T into JSONRaw", value)
	}
	return nil
}

func (j JSONRaw) MarshalJSON() ([]byte, error) {
	if len(j) == 0 {
		return []byte("null"), nil
	}
	return j, nil
}

func (j *JSONRaw) UnmarshalJSON(data []byte) error {
	*j = make(JSONRaw, len(data))
	copy(*j, data)
	return nil
}

// ── DB record ─────────────────────────────────────────────────────────────────

// OralExamRecord is the Postgres-persisted representation of an Exam.
// Complex nested data is stored as JSONB so the rich structure is preserved
// without requiring many join tables.
// DeletedAt is set on soft-delete; nil means the record is live.
type OralExamRecord struct {
	ID               string `gorm:"primaryKey"`
	ClassID          string `gorm:"index;not null"`
	TeacherClerkID   string `gorm:"index"`
	Title            string `gorm:"not null"`
	Status           string `gorm:"not null;default:'pending'"`
	Error            string
	AudioFile        string
	TeacherInAudio   bool
	SpeakersExpected int
	SpeakerNames     JSONRaw    `gorm:"type:jsonb;default:'{}'"`
	Transcripts      JSONRaw    `gorm:"type:jsonb;default:'[]'"`
	Scores           JSONRaw    `gorm:"type:jsonb;default:'[]'"`
	SuggestedNames   JSONRaw    `gorm:"type:jsonb;default:'[]'"`
	DeletedAt        *time.Time `gorm:"index"`
	CreatedAt        time.Time
	UpdatedAt        time.Time
}

func (OralExamRecord) TableName() string { return "oral_exam_records" }

// ── Conversion ────────────────────────────────────────────────────────────────

func examToRecord(e *Exam) *OralExamRecord {
	snJSON, _ := json.Marshal(e.SpeakerNames)
	tJSON, _ := json.Marshal(e.Transcripts)
	sJSON, _ := json.Marshal(e.Scores)
	sugJSON, _ := json.Marshal(e.SuggestedNames)
	return &OralExamRecord{
		ID:               e.ID,
		ClassID:          e.ClassID,
		TeacherClerkID:   e.TeacherClerkID,
		Title:            e.Title,
		Status:           string(e.Status),
		Error:            e.Error,
		AudioFile:        e.AudioFile,
		TeacherInAudio:   e.TeacherInAudio,
		SpeakersExpected: e.SpeakersExpected,
		SpeakerNames:     JSONRaw(snJSON),
		Transcripts:      JSONRaw(tJSON),
		Scores:           JSONRaw(sJSON),
		SuggestedNames:   JSONRaw(sugJSON),
		CreatedAt:        e.CreatedAt,
		UpdatedAt:        e.UpdatedAt,
	}
}

func recordToExam(r *OralExamRecord) *Exam {
	e := &Exam{
		ID:               r.ID,
		ClassID:          r.ClassID,
		TeacherClerkID:   r.TeacherClerkID,
		Title:            r.Title,
		Status:           ExamStatus(r.Status),
		Error:            r.Error,
		AudioFile:        r.AudioFile,
		TeacherInAudio:   r.TeacherInAudio,
		SpeakersExpected: r.SpeakersExpected,
		SpeakerNames:     make(map[string]string),
		CreatedAt:        r.CreatedAt,
		UpdatedAt:        r.UpdatedAt,
	}
	if len(r.SpeakerNames) > 0 {
		json.Unmarshal([]byte(r.SpeakerNames), &e.SpeakerNames)
	}
	if len(r.Transcripts) > 0 {
		json.Unmarshal([]byte(r.Transcripts), &e.Transcripts)
	}
	if len(r.Scores) > 0 {
		json.Unmarshal([]byte(r.Scores), &e.Scores)
	}
	if len(r.SuggestedNames) > 0 {
		json.Unmarshal([]byte(r.SuggestedNames), &e.SuggestedNames)
	}
	return e
}

// ── Store ─────────────────────────────────────────────────────────────────────

// Store is a hybrid in-memory + Postgres store.
// In-flight exams (processing) are held in memory for low-latency updates.
// All writes are persisted to Postgres so data survives restarts.
type Store struct {
	mu          sync.RWMutex
	exams       map[string]*Exam // hot cache
	db          *gorm.DB
	subscribers map[chan ExamEvent]struct{}
	subMu       sync.RWMutex
}

func NewStore(db *gorm.DB) *Store {
	return &Store{
		exams:       make(map[string]*Exam),
		db:          db,
		subscribers: make(map[chan ExamEvent]struct{}),
	}
}

func (s *Store) Create(exam *Exam) {
	s.mu.Lock()
	s.exams[exam.ID] = exam
	s.mu.Unlock()
	s.db.Create(examToRecord(exam))
}

func (s *Store) Get(id string) (*Exam, bool) {
	s.mu.RLock()
	e, ok := s.exams[id]
	s.mu.RUnlock()
	if ok {
		cp := *e
		return &cp, true
	}
	// Fall back to DB (only live records)
	var rec OralExamRecord
	if err := s.db.First(&rec, "id = ? AND deleted_at IS NULL", id).Error; err != nil {
		return nil, false
	}
	exam := recordToExam(&rec)
	s.mu.Lock()
	s.exams[id] = exam
	s.mu.Unlock()
	cp := *exam
	return &cp, true
}

func (s *Store) GetForTeacher(id, teacherClerkID string) (*Exam, bool) {
	exam, ok := s.Get(id)
	if !ok || exam.TeacherClerkID != teacherClerkID {
		return nil, false
	}
	return exam, true
}

// List returns live (non-deleted) exams for a given class, stripped of heavy fields.
func (s *Store) List(classID string) []*Exam {
	var recs []OralExamRecord
	q := s.db.Where("deleted_at IS NULL").Order("created_at DESC")
	if classID != "" {
		q = q.Where("class_id = ?", classID)
	}
	q.Find(&recs)

	list := make([]*Exam, 0, len(recs))
	for i := range recs {
		e := recordToExam(&recs[i])
		e.Transcripts = nil
		e.Scores = nil
		list = append(list, e)
	}

	// Merge any in-flight exams not yet persisted / recently updated
	s.mu.RLock()
	for _, e := range s.exams {
		if classID != "" && e.ClassID != classID {
			continue
		}
		found := false
		for _, l := range list {
			if l.ID == e.ID {
				found = true
				break
			}
		}
		if !found {
			cp := *e
			cp.Transcripts = nil
			cp.Scores = nil
			list = append(list, &cp)
		}
	}
	s.mu.RUnlock()

	sort.Slice(list, func(i, j int) bool {
		return list[i].CreatedAt.After(list[j].CreatedAt)
	})
	return list
}

func (s *Store) ListForTeacher(teacherClerkID, classID string) []*Exam {
	all := s.List(classID)
	filtered := make([]*Exam, 0, len(all))
	for _, exam := range all {
		if exam.TeacherClerkID == teacherClerkID {
			filtered = append(filtered, exam)
		}
	}
	return filtered
}

func (s *Store) Update(id string, fn func(*Exam)) {
	s.mu.Lock()
	e, ok := s.exams[id]
	if !ok {
		// Load from DB into hot cache
		var rec OralExamRecord
		if err := s.db.First(&rec, "id = ?", id).Error; err != nil {
			s.mu.Unlock()
			return
		}
		e = recordToExam(&rec)
		s.exams[id] = e
	}
	oldStatus := e.Status
	fn(e)
	e.UpdatedAt = time.Now()
	newStatus := e.Status
	s.mu.Unlock()

	// Persist to DB
	s.db.Save(examToRecord(e))

	if oldStatus != newStatus {
		s.broadcast(ExamEvent{ID: id, Status: newStatus, UpdatedAt: e.UpdatedAt})
	}
}

// HasActiveExams returns true when the given teacher has any live exam currently
// pending, queued, or being processed. Used to block teacher re-enrollment
// during active reviews.
func (s *Store) HasActiveExams(teacherClerkID string) bool {
	var count int64
	q := s.db.Model(&OralExamRecord{}).
		Where("deleted_at IS NULL").
		Where("status NOT IN ?", []string{
			string(StatusCompleted),
			string(StatusFailed),
		})
	if teacherClerkID != "" {
		q = q.Where("teacher_clerk_id = ?", teacherClerkID)
	}
	q.Count(&count)
	return count > 0
}

// Delete soft-deletes the exam record by setting deleted_at.
// The audio file is still removed immediately (blob storage cost), but
// the DB row is preserved for audit / accidental-delete recovery.
func (s *Store) Delete(id string) bool {
	s.mu.Lock()
	_, inMem := s.exams[id]
	delete(s.exams, id)
	s.mu.Unlock()

	now := time.Now()
	res := s.db.Model(&OralExamRecord{}).
		Where("id = ? AND deleted_at IS NULL", id).
		Update("deleted_at", now)
	return inMem || res.RowsAffected > 0
}

// RecoverStuckExams finds all exams with status='processing' in the DB,
// resets their status to 'pending', and returns them for re-enqueueing.
func (s *Store) RecoverStuckExams() []*OralExamRecord {
	var recs []*OralExamRecord
	if err := s.db.Where("status = ? AND deleted_at IS NULL", "processing").Find(&recs).Error; err != nil {
		log.Printf("[store] failed to query stuck exams: %v", err)
		return nil
	}
	var recovered []*OralExamRecord
	now := time.Now()
	for _, r := range recs {
		if err := s.db.Model(&OralExamRecord{}).
			Where("id = ?", r.ID).
			Updates(map[string]interface{}{
				"status":     "pending",
				"updated_at": now,
			}).Error; err != nil {
			log.Printf("[store] failed to reset exam %s: %v", r.ID, err)
			continue
		}
		r.Status = "pending"
		r.UpdatedAt = now
		recovered = append(recovered, r)
	}
	if len(recovered) == 0 {
		return nil
	}
	s.mu.Lock()
	for _, r := range recovered {
		delete(s.exams, r.ID)
	}
	s.mu.Unlock()
	return recovered
}

func (s *Store) Subscribe() chan ExamEvent {
	ch := make(chan ExamEvent, 16)
	s.subMu.Lock()
	s.subscribers[ch] = struct{}{}
	s.subMu.Unlock()
	return ch
}

func (s *Store) Unsubscribe(ch chan ExamEvent) {
	s.subMu.Lock()
	delete(s.subscribers, ch)
	s.subMu.Unlock()
	close(ch)
}

func (s *Store) broadcast(event ExamEvent) {
	s.subMu.RLock()
	defer s.subMu.RUnlock()
	for ch := range s.subscribers {
		select {
		case ch <- event:
		default:
		}
	}
}
