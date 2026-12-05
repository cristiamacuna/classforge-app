package repository

import (
	"classforge/class-service/internal/models"
	"gorm.io/gorm"
)

type TeacherRepo struct {
	db *gorm.DB
}

func NewTeacherRepo(db *gorm.DB) *TeacherRepo {
	return &TeacherRepo{db: db}
}

func (r *TeacherRepo) FindByClerkID(clerkID string) (*models.Teacher, error) {
	var t models.Teacher
	err := r.db.Where("clerk_id = ?", clerkID).First(&t).Error
	return &t, err
}

func (r *TeacherRepo) Create(t *models.Teacher) error {
	return r.db.Create(t).Error
}

func (r *TeacherRepo) FindOrCreate(clerkID, email, fullName string) (*models.Teacher, error) {
	var t models.Teacher
	// Check live records first.
	result := r.db.Where("clerk_id = ?", clerkID).First(&t)
	if result.Error == nil {
		return &t, nil
	}
	if result.Error != gorm.ErrRecordNotFound {
		return nil, result.Error
	}

	// Not found among live records — check if this clerk_id was previously soft-deleted
	// (teacher deleted their account and is re-registering).
	var deleted models.Teacher
	reactivate := r.db.Unscoped().Where("clerk_id = ? AND deleted_at IS NOT NULL", clerkID).First(&deleted)
	if reactivate.Error == nil {
		// Restore the existing record rather than creating a duplicate.
		if err := r.db.Unscoped().Model(&deleted).Updates(map[string]interface{}{
			"email":      email,
			"full_name":  fullName,
			"deleted_at": nil,
		}).Error; err != nil {
			return nil, err
		}
		deleted.Email = email
		deleted.FullName = fullName
		deleted.DeletedAt = gorm.DeletedAt{}
		return &deleted, nil
	}

	// Genuinely new teacher.
	t = models.Teacher{ClerkID: clerkID, Email: email, FullName: fullName}
	if err := r.db.Create(&t).Error; err != nil {
		return nil, err
	}
	return &t, nil
}

func (r *TeacherRepo) Delete(clerkID string) error {
	// Cascade: soft-delete all classes belonging to this teacher first.
	if err := r.db.Where("teacher_id = (SELECT id FROM teachers WHERE clerk_id = ?)", clerkID).
		Delete(&models.Class{}).Error; err != nil {
		return err
	}
	return r.db.Where("clerk_id = ?", clerkID).Delete(&models.Teacher{}).Error
}
