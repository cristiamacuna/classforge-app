-- 000001: full initial schema for class-service
-- All statements use IF NOT EXISTS so running against an existing DB is a no-op.
-- Note: gen_random_uuid() is built-in since Postgres 13; no extension needed.

CREATE TABLE IF NOT EXISTS teachers (
    id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    clerk_id      TEXT        NOT NULL,
    email         TEXT        NOT NULL,
    full_name     TEXT        NOT NULL,
    admin_seen_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Named indexes so migration 003 can reliably drop and replace them
-- with partial unique indexes (WHERE deleted_at IS NULL).
CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_clerk_id ON teachers(clerk_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_email    ON teachers(email);

CREATE TABLE IF NOT EXISTS classes (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id  UUID        NOT NULL REFERENCES teachers(id),
    name        TEXT        NOT NULL,
    subject     TEXT        NOT NULL DEFAULT 'English',
    level       TEXT        NOT NULL,
    topic       TEXT,
    description TEXT,
    start_date  TIMESTAMPTZ,
    end_date    TIMESTAMPTZ,
    ended_at    TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_classes_teacher_id ON classes(teacher_id);

CREATE TABLE IF NOT EXISTS students (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    first_name  TEXT        NOT NULL,
    last_name   TEXT        NOT NULL,
    email       TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_classes (
    student_id  UUID        NOT NULL REFERENCES students(id),
    class_id    UUID        NOT NULL REFERENCES classes(id),
    joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at     TIMESTAMPTZ,
    PRIMARY KEY (student_id, class_id)
);

-- GORM pluralizes struct names: Feedback → feedbacks
CREATE TABLE IF NOT EXISTS feedbacks (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    clerk_id    TEXT        NOT NULL,
    message     TEXT        NOT NULL,
    category    TEXT        NOT NULL DEFAULT 'general',
    status      TEXT        NOT NULL DEFAULT 'open',
    admin_note  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_feedbacks_clerk_id ON feedbacks(clerk_id);

CREATE TABLE IF NOT EXISTS impersonation_sessions (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_clerk_id  TEXT        NOT NULL,
    target_clerk_id TEXT        NOT NULL,
    token_hash      TEXT        NOT NULL UNIQUE,
    expires_at      TIMESTAMPTZ NOT NULL,
    ended_at        TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_impersonation_sessions_admin   ON impersonation_sessions(admin_clerk_id);
CREATE INDEX IF NOT EXISTS idx_impersonation_sessions_target  ON impersonation_sessions(target_clerk_id);

CREATE TABLE IF NOT EXISTS ai_usage_events (
    id                  UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_clerk_id    TEXT    NOT NULL,
    service             TEXT    NOT NULL,
    feature             TEXT    NOT NULL,
    prompt_tokens       INT     NOT NULL DEFAULT 0,
    completion_tokens   INT     NOT NULL DEFAULT 0,
    audio_seconds       INT     NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_events_teacher ON ai_usage_events(teacher_clerk_id);

CREATE TABLE IF NOT EXISTS whats_new_releases (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    version     TEXT        NOT NULL UNIQUE,
    content     TEXT        NOT NULL DEFAULT '',
    published   BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
