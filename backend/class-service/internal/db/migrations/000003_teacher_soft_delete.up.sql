-- 000003: add soft-delete to teachers + fix unique indexes so deleted teachers
-- can re-register. Full unique indexes are replaced with partial ones that
-- only enforce uniqueness on live (non-deleted) rows.

ALTER TABLE teachers ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_teachers_deleted_at ON teachers(deleted_at);

-- Drop the old full unique indexes created by GORM AutoMigrate
-- (GORM names them uni_* or idx_* depending on version)
DROP INDEX IF EXISTS uni_teachers_clerk_id;
DROP INDEX IF EXISTS uni_teachers_email;
DROP INDEX IF EXISTS idx_teachers_clerk_id;
DROP INDEX IF EXISTS idx_teachers_email;

-- Partial unique indexes: only live rows must be unique
CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_clerk_id_active
    ON teachers(clerk_id) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_email_active
    ON teachers(email) WHERE deleted_at IS NULL;
