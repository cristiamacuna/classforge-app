package handlers_test

import (
	"testing"

	"classforge/class-service/internal/models"
	"classforge/class-service/internal/repository"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

// setupTestDB opens a per-test in-memory SQLite database and creates all
// required tables using SQLite-compatible DDL.
// (GORM AutoMigrate emits `DEFAULT gen_random_uuid()` which is PostgreSQL-only
// and fails in SQLite; the BeforeCreate hooks handle UUID assignment instead.)
func setupTestDB(t *testing.T) *gorm.DB {
	t.Helper()

	// Each test gets its own in-memory DB via a unique DSN name.
	dsn := "file:" + t.Name() + "?mode=memory&cache=shared"
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("setupTestDB: open: %v", err)
	}

	sqlDB, _ := db.DB()
	t.Cleanup(func() { _ = sqlDB.Close() })

	ddl := []string{
		`CREATE TABLE IF NOT EXISTS teachers (
			id            TEXT PRIMARY KEY,
			clerk_id      TEXT NOT NULL UNIQUE,
			email         TEXT NOT NULL UNIQUE,
			full_name     TEXT NOT NULL,
			admin_seen_at DATETIME,
			created_at    DATETIME,
			updated_at    DATETIME,
			deleted_at    DATETIME
		)`,
		`CREATE TABLE IF NOT EXISTS classes (
			id          TEXT PRIMARY KEY,
			teacher_id  TEXT NOT NULL,
			name        TEXT NOT NULL,
			subject     TEXT NOT NULL DEFAULT 'English',
			level       TEXT NOT NULL,
			topic       TEXT,
			description TEXT,
			start_date  DATETIME,
			end_date    DATETIME,
			ended_at    DATETIME,
			created_at  DATETIME,
			updated_at  DATETIME,
			deleted_at  DATETIME
		)`,
		`CREATE TABLE IF NOT EXISTS students (
			id         TEXT PRIMARY KEY,
			first_name TEXT NOT NULL,
			last_name  TEXT NOT NULL,
			email      TEXT,
			created_at DATETIME,
			updated_at DATETIME,
			deleted_at DATETIME
		)`,
		`CREATE TABLE IF NOT EXISTS student_classes (
			student_id TEXT NOT NULL,
			class_id   TEXT NOT NULL,
			joined_at  DATETIME,
			left_at    DATETIME,
			PRIMARY KEY (student_id, class_id)
		)`,
		`CREATE TABLE IF NOT EXISTS feedbacks (
			id         TEXT PRIMARY KEY,
			clerk_id   TEXT NOT NULL,
			message    TEXT NOT NULL,
			category   TEXT NOT NULL DEFAULT 'general',
			status     TEXT NOT NULL DEFAULT 'open',
			admin_note TEXT,
			created_at DATETIME,
			updated_at DATETIME
		)`,
		`CREATE TABLE IF NOT EXISTS ai_usage_events (
			id                TEXT PRIMARY KEY,
			teacher_clerk_id  TEXT NOT NULL,
			service           TEXT NOT NULL,
			feature           TEXT NOT NULL,
			prompt_tokens     INTEGER NOT NULL DEFAULT 0,
			completion_tokens INTEGER NOT NULL DEFAULT 0,
			audio_seconds     INTEGER NOT NULL DEFAULT 0,
			created_at        DATETIME
		)`,
	}
	for _, stmt := range ddl {
		if err := db.Exec(stmt).Error; err != nil {
			t.Fatalf("setupTestDB: DDL failed: %v\nSQL: %s", err, stmt)
		}
	}
	return db
}

func seedTeacher(t *testing.T, repo *repository.TeacherRepo, clerkID string) *models.Teacher {
	t.Helper()
	teacher, err := repo.FindOrCreate(clerkID, clerkID+"@example.com", "Test Teacher")
	if err != nil {
		t.Fatalf("seedTeacher: %v", err)
	}
	return teacher
}
