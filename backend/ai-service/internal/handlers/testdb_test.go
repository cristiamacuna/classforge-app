package handlers_test

import (
	"testing"

	"github.com/google/uuid"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func setupTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	dsn := "file:" + t.Name() + "?mode=memory&cache=shared"
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	sqlDB, _ := db.DB()
	t.Cleanup(func() { _ = sqlDB.Close() })

	ddl := []string{
		`CREATE TABLE IF NOT EXISTS teachers (
			id         TEXT PRIMARY KEY,
			clerk_id   TEXT NOT NULL UNIQUE,
			email      TEXT,
			full_name  TEXT,
			deleted_at DATETIME
		)`,
		`CREATE TABLE IF NOT EXISTS classes (
			id         TEXT PRIMARY KEY,
			teacher_id TEXT NOT NULL,
			name       TEXT,
			level      TEXT,
			topic      TEXT,
			description TEXT,
			deleted_at DATETIME
		)`,
		`CREATE TABLE IF NOT EXISTS generated_resources (
			id         TEXT PRIMARY KEY,
			class_id   TEXT NOT NULL,
			type       TEXT NOT NULL,
			topic      TEXT NOT NULL,
			content    TEXT NOT NULL DEFAULT '{}',
			created_at DATETIME,
			deleted_at DATETIME
		)`,
		`CREATE TABLE IF NOT EXISTS agent_conversations (
			id         TEXT PRIMARY KEY,
			class_id   TEXT NOT NULL,
			title      TEXT NOT NULL DEFAULT 'New Conversation',
			created_at DATETIME,
			updated_at DATETIME,
			deleted_at DATETIME
		)`,
		`CREATE TABLE IF NOT EXISTS agent_messages (
			id              TEXT PRIMARY KEY,
			conversation_id TEXT NOT NULL,
			role            TEXT NOT NULL,
			content         TEXT NOT NULL,
			created_at      DATETIME,
			deleted_at      DATETIME
		)`,
	}
	for _, stmt := range ddl {
		if err := db.Exec(stmt).Error; err != nil {
			t.Fatalf("DDL failed: %v\nSQL: %s", err, stmt)
		}
	}
	return db
}

func seedTeacherAndClass(t *testing.T, db *gorm.DB, clerkID string) string {
	t.Helper()
	teacherID := uuid.NewString()
	classID := uuid.NewString()
	if err := db.Exec(
		`INSERT INTO teachers (id, clerk_id, email, full_name) VALUES (?, ?, ?, ?)`,
		teacherID, clerkID, clerkID+"@example.com", "Test Teacher",
	).Error; err != nil {
		t.Fatalf("insert teacher: %v", err)
	}
	if err := db.Exec(
		`INSERT INTO classes (id, teacher_id, name, level, topic, description) VALUES (?, ?, ?, ?, ?, ?)`,
		classID, teacherID, "Owned Class", "B1", "Topic", "Desc",
	).Error; err != nil {
		t.Fatalf("insert class: %v", err)
	}
	return classID
}
