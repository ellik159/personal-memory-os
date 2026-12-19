-- Migration: 0001_initial
-- Creates the core schema for Personal Memory OS.

CREATE TABLE IF NOT EXISTS memories (
    id TEXT PRIMARY KEY,
    namespace TEXT NOT NULL,
    category TEXT NOT NULL,
    subcategory TEXT NOT NULL,
    logical_key TEXT NOT NULL,
    title_plain TEXT,
    title_cipher TEXT,
    title_nonce TEXT,
    title_aad TEXT,
    title_key_version TEXT,
    content_cipher TEXT NOT NULL,
    content_nonce TEXT NOT NULL,
    content_aad TEXT NOT NULL,
    content_key_version TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL DEFAULT 'unknown',
    sensitivity_level TEXT NOT NULL CHECK(sensitivity_level IN ('low', 'medium', 'high', 'critical')),
    confidence_level REAL NOT NULL DEFAULT 1.0 CHECK(confidence_level BETWEEN 0 AND 1),
    valid_until TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived', 'forgotten')),
    version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(namespace, category, subcategory, logical_key)
);

CREATE INDEX IF NOT EXISTS idx_memories_namespace ON memories(namespace);
CREATE INDEX IF NOT EXISTS idx_memories_category ON memories(category);
CREATE INDEX IF NOT EXISTS idx_memories_subcategory ON memories(subcategory);
CREATE INDEX IF NOT EXISTS idx_memories_logical_key ON memories(logical_key);
CREATE INDEX IF NOT EXISTS idx_memories_status ON memories(status);
CREATE INDEX IF NOT EXISTS idx_memories_sensitivity ON memories(sensitivity_level);
CREATE INDEX IF NOT EXISTS idx_memories_updated ON memories(updated_at);
CREATE INDEX IF NOT EXISTS idx_memories_ns_cat_sub_key ON memories(namespace, category, subcategory, logical_key);

CREATE TABLE IF NOT EXISTS memory_versions (
    id TEXT PRIMARY KEY,
    memory_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    title_plain TEXT,
    title_cipher TEXT,
    title_nonce TEXT,
    title_aad TEXT,
    title_key_version TEXT,
    content_cipher TEXT NOT NULL,
    content_nonce TEXT NOT NULL,
    content_aad TEXT NOT NULL,
    content_key_version TEXT NOT NULL,
    update_reason TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_versions_memory_id ON memory_versions(memory_id);
CREATE INDEX IF NOT EXISTS idx_versions_memory_version ON memory_versions(memory_id, version);

CREATE TABLE IF NOT EXISTS memory_relationships (
    id TEXT PRIMARY KEY,
    source_memory_id TEXT NOT NULL,
    target_memory_id TEXT NOT NULL,
    relationship_type TEXT NOT NULL DEFAULT 'related',
    created_at TEXT NOT NULL,
    FOREIGN KEY (source_memory_id) REFERENCES memories(id) ON DELETE CASCADE,
    FOREIGN KEY (target_memory_id) REFERENCES memories(id) ON DELETE CASCADE,
    UNIQUE(source_memory_id, target_memory_id, relationship_type)
);

CREATE INDEX IF NOT EXISTS idx_relationships_source ON memory_relationships(source_memory_id);
CREATE INDEX IF NOT EXISTS idx_relationships_target ON memory_relationships(target_memory_id);

CREATE TABLE IF NOT EXISTS memory_events (
    id TEXT PRIMARY KEY,
    memory_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    payload TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_events_memory ON memory_events(memory_id);

CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    scopes TEXT NOT NULL,
    max_sensitivity TEXT NOT NULL CHECK(max_sensitivity IN ('low', 'medium', 'high', 'critical')),
    allowed_namespaces TEXT,
    revoked_at TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clients_revoked ON clients(revoked_at);

CREATE TABLE IF NOT EXISTS permissions (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    action TEXT NOT NULL,
    granted_at TEXT NOT NULL,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_permissions_client ON permissions(client_id);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    actor TEXT NOT NULL,
    client_id TEXT,
    memory_id TEXT,
    details TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_client ON audit_logs(client_id);
