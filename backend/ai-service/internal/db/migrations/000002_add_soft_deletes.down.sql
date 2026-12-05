ALTER TABLE agent_messages        DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE agent_conversations   DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE generated_resources   DROP COLUMN IF EXISTS deleted_at;
