-- 000002: add soft-delete support to oral_exam_records
-- After this migration, rows are never physically deleted — only marked with deleted_at.

ALTER TABLE oral_exam_records ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_oral_exam_records_deleted_at ON oral_exam_records(deleted_at);
