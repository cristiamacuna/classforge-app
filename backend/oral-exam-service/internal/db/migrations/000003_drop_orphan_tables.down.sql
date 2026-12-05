-- 000003 rollback: recreate exam_reports shell (data is unrecoverable)
CREATE TABLE IF NOT EXISTS exam_reports (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_id     TEXT        NOT NULL,
    speaker_id  TEXT        NOT NULL,
    speaker_name TEXT       NOT NULL DEFAULT '',
    html        TEXT        NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
