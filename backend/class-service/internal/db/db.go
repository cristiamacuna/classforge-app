package db

import (
	"embed"
	"fmt"
	"log"
	"os"

	"classforge/class-service/internal/models"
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

// Connect runs SQL migrations then opens a GORM connection.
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
	// golang-migrate expects a URL-style DSN.
	// x-migrations-table isolates this service's migration history from other
	// services that share the same database.
	pgURL := fmt.Sprintf(
		"postgres://%s:%s@%s:%s/%s?sslmode=%s&x-migrations-table=class_service_migrations",
		user, password, host, port, dbname, sslmode,
	)

	if err := runMigrations(pgURL); err != nil {
		log.Fatalf("class-service: migrations failed: %v", err)
	}

	var err error
	DB, err = gorm.Open(postgres.Open(dsn), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Info),
	})
	if err != nil {
		log.Fatalf("class-service: failed to connect to database: %v", err)
	}

	// Register StudentClass as the custom join table so GORM uses our schema
	// (with JoinedAt, LeftAt) instead of auto-generating one.
	if err := DB.SetupJoinTable(&models.Class{}, "Students", &models.StudentClass{}); err != nil {
		log.Fatalf("class-service: setup join table failed: %v", err)
	}

	log.Println("class-service: database connected and migrated")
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
	log.Printf("class-service: schema at migration version %d", v)
	return nil
}

func getenv(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}
