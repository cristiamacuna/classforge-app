package main

import "time"

type ExamStatus string

const (
	StatusPendingReview ExamStatus = "pending_review"
	StatusPending       ExamStatus = "pending"
	StatusProcessing    ExamStatus = "processing"
	StatusCompleted     ExamStatus = "completed"
	StatusFailed        ExamStatus = "failed"
)

type TimeSegment struct {
	StartMs int64 `json:"start_ms"`
	EndMs   int64 `json:"end_ms"`
}

type Exam struct {
	ID               string            `json:"id"`
	ClassID          string            `json:"class_id"`
	TeacherClerkID   string            `json:"teacher_clerk_id,omitempty"`
	Title            string            `json:"title"`
	Status           ExamStatus        `json:"status"`
	Error            string            `json:"error,omitempty"`
	CreatedAt        time.Time         `json:"created_at"`
	UpdatedAt        time.Time         `json:"updated_at"`
	AudioFile        string            `json:"-"`
	TeacherInAudio   bool              `json:"teacher_in_audio"`
	SpeakersExpected int               `json:"speakers_expected"`
	SpeakerNames     map[string]string `json:"speaker_names,omitempty"`
	SuggestedNames   []string          `json:"suggested_names,omitempty"`
	Transcripts      []Transcript      `json:"transcripts,omitempty"`
	Scores           []SpeakerScore    `json:"scores,omitempty"`
}

type Transcript struct {
	SpeakerID            string      `json:"speaker_id"`
	Text                 string      `json:"text"`
	SpokenText           string      `json:"spoken_text,omitempty"`
	RawText              string      `json:"raw_text,omitempty"`
	LikelyIntendedText   string      `json:"likely_intended_text,omitempty"`
	LowConfidence        bool        `json:"low_confidence,omitempty"`
	LowConfidenceReason  string      `json:"low_confidence_reason,omitempty"`
	LowConfidenceLogProb float64     `json:"low_confidence_logprob,omitempty"`
	OffsetMs             int64       `json:"offset_ms"`
	DurationMs           int64       `json:"duration_ms"`
	Words                []WordScore `json:"words,omitempty"`
}

type WordScore struct {
	Word                string     `json:"word"`
	RawWord             string     `json:"raw_word,omitempty"`
	LowConfidence       bool       `json:"low_confidence,omitempty"`
	LowConfidenceReason string     `json:"low_confidence_reason,omitempty"`
	AccuracyScore       float64    `json:"accuracy_score"`
	ErrorType           string     `json:"error_type,omitempty"`
	Syllables           []Syllable `json:"syllables,omitempty"`
}

type Syllable struct {
	Syllable      string  `json:"syllable"`
	AccuracyScore float64 `json:"accuracy_score"`
}

type Phoneme struct {
	Phoneme       string  `json:"phoneme"`
	AccuracyScore float64 `json:"accuracy_score"`
}

type SpeakerScore struct {
	SpeakerID         string         `json:"speaker_id"`
	AccuracyScore     float64        `json:"accuracy_score"`
	FluencyScore      float64        `json:"fluency_score"`
	ProsodyScore      float64        `json:"prosody_score"`
	CompletenessScore float64        `json:"completeness_score"`
	PronScore         float64        `json:"pron_score"`
	GrammarScore      float64        `json:"grammar_score"`
	VocabularyScore   float64        `json:"vocabulary_score"`
	TopicScore        float64        `json:"topic_score"`
	GrammarErrors     []GrammarError `json:"grammar_errors,omitempty"`
	Feedback          string         `json:"feedback,omitempty"`
	Words             []WordScore    `json:"words"`
}

type ExamEvent struct {
	ID        string     `json:"id"`
	Status    ExamStatus `json:"status"`
	UpdatedAt time.Time  `json:"updated_at"`
}
