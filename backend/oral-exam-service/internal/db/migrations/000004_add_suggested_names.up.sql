ALTER TABLE oral_exam_records ADD COLUMN IF NOT EXISTS suggested_names jsonb DEFAULT '[]';
