-- 000001 rollback: drop all tables in reverse dependency order
DROP TABLE IF EXISTS whats_new_releases;
DROP TABLE IF EXISTS ai_usage_events;
DROP TABLE IF EXISTS impersonation_sessions;
DROP TABLE IF EXISTS feedbacks;
DROP TABLE IF EXISTS student_classes;
DROP TABLE IF EXISTS students;
DROP TABLE IF EXISTS classes;
DROP TABLE IF EXISTS teachers;
