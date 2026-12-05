-- 000001: full initial schema for oral-exam-service
-- IF NOT EXISTS makes this safe to run against an existing DB.

CREATE TABLE IF NOT EXISTS oral_exam_records (
    id                  TEXT        PRIMARY KEY,
    class_id            TEXT        NOT NULL,
    teacher_clerk_id    TEXT,
    title               TEXT        NOT NULL,
    status              TEXT        NOT NULL DEFAULT 'pending',
    error               TEXT        NOT NULL DEFAULT '',
    audio_file          TEXT        NOT NULL DEFAULT '',
    teacher_in_audio    BOOLEAN     NOT NULL DEFAULT FALSE,
    speakers_expected   INT         NOT NULL DEFAULT 0,
    speaker_names       JSONB       NOT NULL DEFAULT '{}',
    transcripts         JSONB       NOT NULL DEFAULT '[]',
    scores              JSONB       NOT NULL DEFAULT '[]',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_oral_exam_records_class_id        ON oral_exam_records(class_id);
CREATE INDEX IF NOT EXISTS idx_oral_exam_records_teacher_clerk_id ON oral_exam_records(teacher_clerk_id);
