-- 000002: add soft-delete column to user-visible tables.
-- GORM's gorm.DeletedAt type will use this column automatically.
-- Rows are never physically removed; deleted_at IS NULL means live.
--
-- Teachers are handled separately in migration 003 (requires index changes).

ALTER TABLE classes   ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE students  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_classes_deleted_at  ON classes(deleted_at);
CREATE INDEX IF NOT EXISTS idx_students_deleted_at ON students(deleted_at);
