package repository

import (
	"classforge/class-service/internal/models"
	"gorm.io/gorm"
)

type FeedbackRepo struct{ db *gorm.DB }

func NewFeedbackRepo(db *gorm.DB) *FeedbackRepo { return &FeedbackRepo{db: db} }

func (r *FeedbackRepo) Create(clerkID, message, category string) (*models.Feedback, error) {
	fb := &models.Feedback{
		ClerkID:  clerkID,
		Message:  message,
		Category: category,
	}
	if err := r.db.Create(fb).Error; err != nil {
		return nil, err
	}
	return fb, nil
}

func (r *FeedbackRepo) List(status string) ([]models.Feedback, error) {
	var items []models.Feedback
	q := r.db.Order("created_at desc")
	if status != "" {
		q = q.Where("status = ?", status)
	}
	return items, q.Find(&items).Error
}

func (r *FeedbackRepo) UpdateStatus(id, status string, adminNote *string) (*models.Feedback, error) {
	var fb models.Feedback
	if err := r.db.First(&fb, "id = ?", id).Error; err != nil {
		return nil, err
	}
	fb.Status = status
	if adminNote != nil {
		fb.AdminNote = adminNote
	}
	return &fb, r.db.Save(&fb).Error
}
