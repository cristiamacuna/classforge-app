DROP INDEX IF EXISTS idx_teachers_clerk_id_active;
DROP INDEX IF EXISTS idx_teachers_email_active;

CREATE UNIQUE INDEX IF NOT EXISTS uni_teachers_clerk_id ON teachers(clerk_id);
CREATE UNIQUE INDEX IF NOT EXISTS uni_teachers_email    ON teachers(email);

ALTER TABLE teachers DROP COLUMN IF EXISTS deleted_at;
