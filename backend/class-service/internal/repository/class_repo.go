package repository

import (
	"classforge/class-service/internal/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type ClassRepo struct {
	db *gorm.DB
}

func NewClassRepo(db *gorm.DB) *ClassRepo {
	return &ClassRepo{db: db}
}

func (r *ClassRepo) ListByTeacher(teacherID uuid.UUID) ([]models.Class, error) {
	var classes []models.Class
	err := r.db.
		Where("teacher_id = ?", teacherID).
		Preload("Students").
		Order("created_at DESC").
		Find(&classes).Error
	return classes, err
}

func (r *ClassRepo) FindByID(id uuid.UUID) (*models.Class, error) {
	var c models.Class
	err := r.db.Preload("Students").First(&c, "id = ?", id).Error
	return &c, err
}

func (r *ClassRepo) FindByIDForTeacher(id uuid.UUID, teacherID uuid.UUID) (*models.Class, error) {
	var c models.Class
	err := r.db.
		Preload("Students").
		Where("id = ? AND teacher_id = ?", id, teacherID).
		First(&c).Error
	return &c, err
}

func (r *ClassRepo) Create(c *models.Class) error {
	return r.db.Create(c).Error
}

func (r *ClassRepo) Update(c *models.Class) error {
	return r.db.Save(c).Error
}

func (r *ClassRepo) Delete(id uuid.UUID) error {
	return r.db.Delete(&models.Class{}, "id = ?", id).Error
}

func (r *ClassRepo) DeleteForTeacher(id uuid.UUID, teacherID uuid.UUID) error {
	return r.db.Delete(&models.Class{}, "id = ? AND teacher_id = ?", id, teacherID).Error
}
