package repository

import (
	"classforge/class-service/internal/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type StudentRepo struct {
	db *gorm.DB
}

func NewStudentRepo(db *gorm.DB) *StudentRepo {
	return &StudentRepo{db: db}
}

// ListByClass returns all currently enrolled students in a class,
// ordered alphabetically by last then first name.
func (r *StudentRepo) ListByClass(classID uuid.UUID) ([]models.Student, error) {
	var students []models.Student
	err := r.db.
		Joins("JOIN student_classes ON students.id = student_classes.student_id").
		Where("student_classes.class_id = ? AND student_classes.left_at IS NULL", classID).
		Order("students.last_name, students.first_name").
		Find(&students).Error
	return students, err
}

func (r *StudentRepo) ListByClassForTeacher(classID uuid.UUID, teacherID uuid.UUID) ([]models.Student, error) {
	var students []models.Student
	err := r.db.
		Joins("JOIN student_classes ON students.id = student_classes.student_id").
		Joins("JOIN classes ON classes.id = student_classes.class_id").
		Where("student_classes.class_id = ? AND student_classes.left_at IS NULL AND classes.teacher_id = ?", classID, teacherID).
		Order("students.last_name, students.first_name").
		Find(&students).Error
	return students, err
}

func (r *StudentRepo) FindByID(id uuid.UUID) (*models.Student, error) {
	var s models.Student
	err := r.db.First(&s, "id = ?", id).Error
	return &s, err
}

func (r *StudentRepo) FindByIDForTeacher(id uuid.UUID, teacherID uuid.UUID) (*models.Student, error) {
	var s models.Student
	err := r.db.
		Joins("JOIN student_classes ON students.id = student_classes.student_id").
		Joins("JOIN classes ON classes.id = student_classes.class_id").
		Where("students.id = ? AND student_classes.left_at IS NULL AND classes.teacher_id = ?", id, teacherID).
		First(&s).Error
	return &s, err
}

// Create inserts the student and enrolls them in the given class atomically.
func (r *StudentRepo) Create(s *models.Student, classID uuid.UUID) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(s).Error; err != nil {
			return err
		}
		join := models.StudentClass{StudentID: s.ID, ClassID: classID}
		return tx.Create(&join).Error
	})
}

func (r *StudentRepo) CreateForTeacher(s *models.Student, classID uuid.UUID, teacherID uuid.UUID) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		var count int64
		if err := tx.Model(&models.Class{}).
			Where("id = ? AND teacher_id = ?", classID, teacherID).
			Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			return gorm.ErrRecordNotFound
		}
		if err := tx.Create(s).Error; err != nil {
			return err
		}
		join := models.StudentClass{StudentID: s.ID, ClassID: classID}
		return tx.Create(&join).Error
	})
}

func (r *StudentRepo) Update(s *models.Student) error {
	return r.db.Save(s).Error
}

func (r *StudentRepo) UpdateForTeacher(s *models.Student, teacherID uuid.UUID) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		var count int64
		if err := tx.Model(&models.Student{}).
			Joins("JOIN student_classes ON students.id = student_classes.student_id").
			Joins("JOIN classes ON classes.id = student_classes.class_id").
			Where("students.id = ? AND student_classes.left_at IS NULL AND classes.teacher_id = ?", s.ID, teacherID).
			Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			return gorm.ErrRecordNotFound
		}
		return tx.Save(s).Error
	})
}

// Delete removes the student and all their class enrollments.
func (r *StudentRepo) Delete(id uuid.UUID) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Delete(&models.StudentClass{}, "student_id = ?", id).Error; err != nil {
			return err
		}
		return tx.Delete(&models.Student{}, "id = ?", id).Error
	})
}

func (r *StudentRepo) DeleteForTeacher(id uuid.UUID, teacherID uuid.UUID) error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		var count int64
		if err := tx.Model(&models.Student{}).
			Joins("JOIN student_classes ON students.id = student_classes.student_id").
			Joins("JOIN classes ON classes.id = student_classes.class_id").
			Where("students.id = ? AND student_classes.left_at IS NULL AND classes.teacher_id = ?", id, teacherID).
			Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			return gorm.ErrRecordNotFound
		}
		if err := tx.Delete(&models.StudentClass{}, "student_id = ?", id).Error; err != nil {
			return err
		}
		return tx.Delete(&models.Student{}, "id = ?", id).Error
	})
}
