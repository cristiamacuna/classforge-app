-- 000002: add soft-delete column to user-visible tables.

ALTER TABLE generated_resources  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE agent_conversations   ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE agent_messages        ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_generated_resources_deleted_at ON generated_resources(deleted_at);
CREATE INDEX IF NOT EXISTS idx_agent_conversations_deleted_at  ON agent_conversations(deleted_at);
CREATE INDEX IF NOT EXISTS idx_agent_messages_deleted_at       ON agent_messages(deleted_at);
