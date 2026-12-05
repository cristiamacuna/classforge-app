-- 000001: full initial schema for ai-service
-- All statements use IF NOT EXISTS so running against an existing DB is a no-op.
-- Note: gen_random_uuid() is built-in since Postgres 13; no extension needed.

CREATE TABLE IF NOT EXISTS generated_resources (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id    UUID        NOT NULL,
    type        TEXT        NOT NULL,
    topic       TEXT        NOT NULL,
    content     JSONB       NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_generated_resources_class_id ON generated_resources(class_id);

CREATE TABLE IF NOT EXISTS agent_conversations (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id    UUID        NOT NULL,
    title       TEXT        NOT NULL DEFAULT 'New Conversation',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_agent_conversations_class_id ON agent_conversations(class_id);

CREATE TABLE IF NOT EXISTS agent_messages (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id     UUID        NOT NULL REFERENCES agent_conversations(id),
    role                TEXT        NOT NULL,
    content             TEXT        NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_agent_messages_conversation_id ON agent_messages(conversation_id);

CREATE TABLE IF NOT EXISTS presentation_ratings (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    resource_id         UUID        NOT NULL,
    teacher_id          TEXT        NOT NULL,
    liked               BOOLEAN     NOT NULL,
    comment             TEXT        NOT NULL DEFAULT '',
    slides_snapshot     JSONB,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_presentation_ratings_resource_id ON presentation_ratings(resource_id);
CREATE INDEX IF NOT EXISTS idx_presentation_ratings_teacher_id  ON presentation_ratings(teacher_id);
