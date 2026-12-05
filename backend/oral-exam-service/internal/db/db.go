package db

import (
	"embed"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	migrate "github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/postgres"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

var DB *gorm.DB

// OralExamRecord mirrors store.OralExamRecord for GORM queries.
// Kept here to avoid circular imports; store.go is the source of truth for logic.
type OralExamRecord struct {
	ID               string `gorm:"primaryKey"`
	ClassID          string `gorm:"index;not null"`
	TeacherClerkID   string `gorm:"index"`
	Title            string `gorm:"not null"`
	Status           string `gorm:"not null;default:'pending'"`
	Error            string
	AudioFile        string
	TeacherInAudio   bool
	SpeakersExpected int
	SpeakerNames     []byte     `gorm:"type:jsonb;default:'{}'"`
	Transcripts      []byte     `gorm:"type:jsonb;default:'[]'"`
	Scores           []byte     `gorm:"type:jsonb;default:'[]'"`
	SuggestedNames   []byte     `gorm:"type:jsonb;default:'[]'"`
	DeletedAt        *time.Time `gorm:"index"`
	CreatedAt        time.Time
	UpdatedAt        time.Time
}

func (OralExamRecord) TableName() string { return "oral_exam_records" }

func Connect() {
	host := getenv("DB_HOST", "localhost")
	port := getenv("DB_PORT", "5432")
	user := getenv("DB_USER", "classforge")
	password := getenv("DB_PASSWORD", "change-me-local-only")
	dbname := getenv("DB_NAME", "classforge")
	sslmode := getenv("DB_SSLMODE", "require")

	dsn := fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=%s TimeZone=UTC",
		host, port, user, password, dbname, sslmode,
	)
	// x-migrations-table isolates this service's migration history from other
	// services that share the same database.
	pgURL := fmt.Sprintf(
		"postgres://%s:%s@%s:%s/%s?sslmode=%s&x-migrations-table=oral_exam_migrations",
		user, password, host, port, dbname, sslmode,
	)

	if err := runMigrations(pgURL); err != nil {
		log.Fatalf("oral-exam-service: migrations failed: %v", err)
	}

	var err error
	DB, err = gorm.Open(postgres.Open(dsn), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Warn),
	})
	if err != nil {
		log.Fatalf("oral-exam-service: failed to connect to database: %v", err)
	}

	log.Println("oral-exam-service: database connected and migrated")
}

func runMigrations(pgURL string) error {
	d, err := iofs.New(migrationsFS, "migrations")
	if err != nil {
		return fmt.Errorf("load migration files: %w", err)
	}
	m, err := migrate.NewWithSourceInstance("iofs", d, pgURL)
	if err != nil {
		return fmt.Errorf("init migrate: %w", err)
	}
	defer m.Close()

	if err := m.Up(); err != nil && err != migrate.ErrNoChange {
		return fmt.Errorf("run migrations: %w", err)
	}

	v, _, _ := m.Version()
	log.Printf("oral-exam-service: schema at migration version %d", v)
	return nil
}

func getenv(key, def string) string {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return def
	}
	switch strings.ToLower(v) {
	case "null", "<nil>", "nil", "undefined":
		return def
	default:
		return v
	}
}
