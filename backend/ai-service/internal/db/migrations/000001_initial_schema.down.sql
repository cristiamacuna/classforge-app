-- 000001 rollback: drop all tables in reverse dependency order
DROP TABLE IF EXISTS presentation_ratings;
DROP TABLE IF EXISTS agent_messages;
DROP TABLE IF EXISTS agent_conversations;
DROP TABLE IF EXISTS generated_resources;
