package repository

import (
	"classforge/class-service/internal/models"
	"gorm.io/gorm"
)

type AdminRepo struct{ db *gorm.DB }

func NewAdminRepo(db *gorm.DB) *AdminRepo { return &AdminRepo{db: db} }

type PlatformStats struct {
	TotalTeachers int64 `json:"total_teachers"`
	TotalClasses  int64 `json:"total_classes"`
	TotalStudents int64 `json:"total_students"`
	OpenFeedback  int64 `json:"open_feedback"`
}

func (r *AdminRepo) PlatformStats() (*PlatformStats, error) {
	var s PlatformStats
	if err := r.db.Model(&models.Teacher{}).Count(&s.TotalTeachers).Error; err != nil {
		return nil, err
	}
	if err := r.db.Model(&models.Class{}).Count(&s.TotalClasses).Error; err != nil {
		return nil, err
	}
	if err := r.db.Model(&models.Student{}).Count(&s.TotalStudents).Error; err != nil {
		return nil, err
	}
	if err := r.db.Model(&models.Feedback{}).Where("status = ?", "open").Count(&s.OpenFeedback).Error; err != nil {
		return nil, err
	}
	return &s, nil
}

func (r *AdminRepo) ListTeachers() ([]models.Teacher, error) {
	var teachers []models.Teacher
	err := r.db.Preload("Classes").Order("created_at desc").Find(&teachers).Error
	return teachers, err
}

func (r *AdminRepo) CreateImpersonationSession(sess *models.ImpersonationSession) error {
	return r.db.Create(sess).Error
}

func (r *AdminRepo) FindImpersonationSession(tokenHash string) (*models.ImpersonationSession, error) {
	var s models.ImpersonationSession
	if err := r.db.Where("token_hash = ? AND ended_at IS NULL", tokenHash).First(&s).Error; err != nil {
		return nil, err
	}
	return &s, nil
}

func (r *AdminRepo) EndImpersonationSession(id string) error {
	return r.db.Model(&models.ImpersonationSession{}).
		Where("id = ?", id).
		Update("ended_at", gorm.Expr("NOW()")).Error
}

type AdminNotifications struct {
	NewTeachers  int64 `json:"new_teachers"`
	OpenFeedback int64 `json:"open_feedback"`
}

func (r *AdminRepo) Notifications() (*AdminNotifications, error) {
	var n AdminNotifications
	if err := r.db.Model(&models.Teacher{}).Where("admin_seen_at IS NULL").Count(&n.NewTeachers).Error; err != nil {
		return nil, err
	}
	if err := r.db.Model(&models.Feedback{}).Where("status = ?", "open").Count(&n.OpenFeedback).Error; err != nil {
		return nil, err
	}
	return &n, nil
}

func (r *AdminRepo) MarkTeacherSeen(clerkID string) error {
	return r.db.Model(&models.Teacher{}).
		Where("clerk_id = ?", clerkID).
		Update("admin_seen_at", gorm.Expr("NOW()")).Error
}

