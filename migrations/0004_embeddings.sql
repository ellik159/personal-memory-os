-- Migration: 0004_embeddings
-- Adds optional semantic embedding storage and indexing job tracking.
-- Embeddings are generated only for low-sensitivity memories and are never encrypted,
-- so they are treated as derived sensitive data with restricted access.

CREATE TABLE IF NOT EXISTS memory_embeddings (
    id CHAR(36) PRIMARY KEY,
    memory_id CHAR(36) NOT NULL,
    chunk_key VARCHAR(64) NOT NULL DEFAULT 'default',
    embedding VECTOR(1024) NOT NULL,
    content_fingerprint CHAR(64) NOT NULL,
    embedding_model VARCHAR(64) NOT NULL,
    embedding_dimensions INT NOT NULL,
    is_current BOOLEAN NOT NULL DEFAULT TRUE,
    created_at VARCHAR(32) NOT NULL,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE,
    UNIQUE(memory_id, chunk_key)
);

CREATE INDEX IF NOT EXISTS idx_embeddings_memory ON memory_embeddings(memory_id);
CREATE INDEX IF NOT EXISTS idx_embeddings_current ON memory_embeddings(is_current, memory_id);

CREATE TABLE IF NOT EXISTS embedding_jobs (
    id CHAR(36) PRIMARY KEY,
    memory_id CHAR(36) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'processing', 'indexed', 'stale', 'failed', 'disabled')),
    attempts INT NOT NULL DEFAULT 0 CHECK(attempts >= 0),
    error_message VARCHAR(512) DEFAULT NULL,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_jobs_status ON embedding_jobs(status, updated_at);
