-- 000002 rollback: remove soft-delete column
ALTER TABLE oral_exam_records DROP COLUMN IF EXISTS deleted_at;
