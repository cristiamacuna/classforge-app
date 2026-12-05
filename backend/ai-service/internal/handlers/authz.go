package handlers

import (
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func teacherOwnsClass(db *gorm.DB, clerkID string, classID uuid.UUID) (bool, error) {
	var count int64
	err := db.Table("classes").
		Joins("JOIN teachers ON teachers.id = classes.teacher_id").
		Where("classes.id = ? AND teachers.clerk_id = ? AND teachers.deleted_at IS NULL AND classes.deleted_at IS NULL", classID, clerkID).
		Count(&count).Error
	return count > 0, err
}

func teacherOwnsResource(db *gorm.DB, clerkID string, resourceID uuid.UUID) (bool, error) {
	var count int64
	err := db.Table("generated_resources").
		Joins("JOIN classes ON classes.id = generated_resources.class_id").
		Joins("JOIN teachers ON teachers.id = classes.teacher_id").
		Where("generated_resources.id = ? AND teachers.clerk_id = ? AND generated_resources.deleted_at IS NULL AND teachers.deleted_at IS NULL AND classes.deleted_at IS NULL", resourceID, clerkID).
		Count(&count).Error
	return count > 0, err
}

func teacherOwnsConversation(db *gorm.DB, clerkID string, conversationID uuid.UUID) (bool, error) {
	var count int64
	err := db.Table("agent_conversations").
		Joins("JOIN classes ON classes.id = agent_conversations.class_id").
		Joins("JOIN teachers ON teachers.id = classes.teacher_id").
		Where("agent_conversations.id = ? AND teachers.clerk_id = ? AND agent_conversations.deleted_at IS NULL AND teachers.deleted_at IS NULL AND classes.deleted_at IS NULL", conversationID, clerkID).
		Count(&count).Error
	return count > 0, err
}

func teacherOwnsOralExam(db *gorm.DB, clerkID, examID string) (bool, error) {
	var count int64
	err := db.Table("oral_exam_records").
		Where("id = ? AND teacher_clerk_id = ? AND deleted_at IS NULL", examID, clerkID).
		Count(&count).Error
	return count > 0, err
}
