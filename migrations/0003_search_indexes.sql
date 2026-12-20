-- Migration: 0003_search_indexes
-- Adds composite indexes to avoid full table scans and N+1 issues at scale.
-- Prefix lengths keep the key under TiDB's 3072-byte limit (utf8mb4 = 4 bytes/char).

-- Speed up exact key lookups (namespace/category/subcategory/logical_key).
CREATE INDEX IF NOT EXISTS idx_memories_key_lookup
    ON memories(namespace(128), category(64), subcategory(64), logical_key(255));

-- Common filtered listings ordered by updated_at.
CREATE INDEX IF NOT EXISTS idx_memories_ns_status_updated
    ON memories(namespace, status, updated_at);

CREATE INDEX IF NOT EXISTS idx_memories_status_updated
    ON memories(status, updated_at);

-- Source-based filtering (useful for agent-specific retrieval).
CREATE INDEX IF NOT EXISTS idx_memories_source
    ON memories(source);
