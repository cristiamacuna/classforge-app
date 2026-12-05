-- 000003 rollback: recreate teacher_templates shell (data is unrecoverable)
CREATE TABLE IF NOT EXISTS teacher_templates (
    id                UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_clerk_id  TEXT    NOT NULL,
    name              TEXT    NOT NULL DEFAULT '',
    files             JSONB   NOT NULL DEFAULT '{}',
    skeleton          TEXT    NOT NULL DEFAULT '',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
