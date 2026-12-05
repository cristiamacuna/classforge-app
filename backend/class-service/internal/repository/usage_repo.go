package repository

import (
	"classforge/class-service/internal/models"
	"gorm.io/gorm"
)

type UsageRepo struct{ db *gorm.DB }

func NewUsageRepo(db *gorm.DB) *UsageRepo { return &UsageRepo{db: db} }

func (r *UsageRepo) Record(e *models.AIUsageEvent) error {
	return r.db.Create(e).Error
}

type TeacherSummary struct {
	TeacherClerkID   string `json:"teacher_clerk_id"`
	Email            string `json:"email"`
	TotalCalls       int64  `json:"total_calls"`
	PromptTokens     int64  `json:"prompt_tokens"`
	CompletionTokens int64  `json:"completion_tokens"`
	TotalTokens      int64  `json:"total_tokens"`
	AudioSeconds     int64  `json:"audio_seconds"`
}

func (r *UsageRepo) Summary() ([]TeacherSummary, error) {
	var rows []TeacherSummary
	err := r.db.Model(&models.AIUsageEvent{}).
		Select("ai_usage_events.teacher_clerk_id, COALESCE(teachers.email, ai_usage_events.teacher_clerk_id) as email, COUNT(*) as total_calls, SUM(ai_usage_events.prompt_tokens) as prompt_tokens, SUM(ai_usage_events.completion_tokens) as completion_tokens, SUM(ai_usage_events.prompt_tokens)+SUM(ai_usage_events.completion_tokens) as total_tokens, SUM(ai_usage_events.audio_seconds) as audio_seconds").
		Joins("LEFT JOIN teachers ON teachers.clerk_id = ai_usage_events.teacher_clerk_id").
		Group("ai_usage_events.teacher_clerk_id, teachers.email").
		Order("total_tokens DESC").
		Scan(&rows).Error
	return rows, err
}

type FeatureRow struct {
	Service          string `json:"service"`
	Feature          string `json:"feature"`
	TotalCalls       int64  `json:"total_calls"`
	PromptTokens     int64  `json:"prompt_tokens"`
	CompletionTokens int64  `json:"completion_tokens"`
	AudioSeconds     int64  `json:"audio_seconds"`
}

func (r *UsageRepo) FeatureBreakdown(teacherClerkID string) ([]FeatureRow, error) {
	var rows []FeatureRow
	err := r.db.Model(&models.AIUsageEvent{}).
		Where("teacher_clerk_id = ?", teacherClerkID).
		Select("service, feature, COUNT(*) as total_calls, SUM(prompt_tokens) as prompt_tokens, SUM(completion_tokens) as completion_tokens, SUM(audio_seconds) as audio_seconds").
		Group("service, feature").
		Order("total_calls DESC").
		Scan(&rows).Error
	return rows, err
}
