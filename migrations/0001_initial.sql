-- Migration: 0001_initial
-- Creates the core schema for Personal Memory OS on TiDB Cloud (MySQL-compatible).

CREATE TABLE IF NOT EXISTS memories (
    id CHAR(36) PRIMARY KEY,
    namespace VARCHAR(128) NOT NULL,
    category VARCHAR(128) NOT NULL,
    subcategory VARCHAR(128) NOT NULL,
    logical_key VARCHAR(512) NOT NULL,
    title_plain VARCHAR(512) DEFAULT NULL,
    title_cipher TEXT DEFAULT NULL,
    title_nonce VARCHAR(64) DEFAULT NULL,
    title_aad VARCHAR(512) DEFAULT NULL,
    title_key_version VARCHAR(16) DEFAULT NULL,
    content_cipher TEXT NOT NULL,
    content_nonce VARCHAR(64) NOT NULL,
    content_aad VARCHAR(512) NOT NULL,
    content_key_version VARCHAR(16) NOT NULL,
    tags JSON NOT NULL,
    source VARCHAR(256) NOT NULL DEFAULT 'unknown',
    sensitivity_level VARCHAR(16) NOT NULL CHECK(sensitivity_level IN ('low', 'medium', 'high', 'critical')),
    confidence_level DECIMAL(3,2) NOT NULL DEFAULT 1.00 CHECK(confidence_level BETWEEN 0 AND 1),
    valid_until VARCHAR(32) DEFAULT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived', 'forgotten')),
    version INT NOT NULL DEFAULT 1 CHECK(version >= 1),
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_memories_namespace ON memories(namespace);
CREATE INDEX IF NOT EXISTS idx_memories_category ON memories(category);
CREATE INDEX IF NOT EXISTS idx_memories_subcategory ON memories(subcategory);
CREATE INDEX IF NOT EXISTS idx_memories_logical_key ON memories(logical_key);
CREATE INDEX IF NOT EXISTS idx_memories_status ON memories(status);
CREATE INDEX IF NOT EXISTS idx_memories_sensitivity ON memories(sensitivity_level);
CREATE INDEX IF NOT EXISTS idx_memories_updated ON memories(updated_at);

CREATE TABLE IF NOT EXISTS memory_versions (
    id CHAR(36) PRIMARY KEY,
    memory_id CHAR(36) NOT NULL,
    version INT NOT NULL,
    title_plain VARCHAR(512) DEFAULT NULL,
    title_cipher TEXT DEFAULT NULL,
    title_nonce VARCHAR(64) DEFAULT NULL,
    title_aad VARCHAR(512) DEFAULT NULL,
    title_key_version VARCHAR(16) DEFAULT NULL,
    content_cipher TEXT NOT NULL,
    content_nonce VARCHAR(64) NOT NULL,
    content_aad VARCHAR(512) NOT NULL,
    content_key_version VARCHAR(16) NOT NULL,
    update_reason VARCHAR(512) DEFAULT NULL,
    created_at VARCHAR(32) NOT NULL,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_versions_memory_id ON memory_versions(memory_id);
CREATE INDEX IF NOT EXISTS idx_versions_memory_version ON memory_versions(memory_id, version);

CREATE TABLE IF NOT EXISTS memory_relationships (
    id CHAR(36) PRIMARY KEY,
    source_memory_id CHAR(36) NOT NULL,
    target_memory_id CHAR(36) NOT NULL,
    relationship_type VARCHAR(64) NOT NULL DEFAULT 'related',
    created_at VARCHAR(32) NOT NULL,
    FOREIGN KEY (source_memory_id) REFERENCES memories(id) ON DELETE CASCADE,
    FOREIGN KEY (target_memory_id) REFERENCES memories(id) ON DELETE CASCADE,
    UNIQUE(source_memory_id, target_memory_id, relationship_type)
);

CREATE INDEX IF NOT EXISTS idx_relationships_source ON memory_relationships(source_memory_id);
CREATE INDEX IF NOT EXISTS idx_relationships_target ON memory_relationships(target_memory_id);

CREATE TABLE IF NOT EXISTS memory_events (
    id CHAR(36) PRIMARY KEY,
    memory_id CHAR(36) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    payload JSON DEFAULT NULL,
    created_at VARCHAR(32) NOT NULL,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_events_memory ON memory_events(memory_id);

CREATE TABLE IF NOT EXISTS clients (
    id CHAR(36) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    description VARCHAR(512) DEFAULT NULL,
    scopes JSON NOT NULL,
    max_sensitivity VARCHAR(16) NOT NULL CHECK(max_sensitivity IN ('low', 'medium', 'high', 'critical')),
    allowed_namespaces JSON DEFAULT NULL,
    revoked_at VARCHAR(32) DEFAULT NULL,
    created_at VARCHAR(32) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clients_revoked ON clients(revoked_at);

CREATE TABLE IF NOT EXISTS permissions (
    id CHAR(36) PRIMARY KEY,
    client_id CHAR(36) NOT NULL,
    resource_type VARCHAR(64) NOT NULL,
    resource_id VARCHAR(256) DEFAULT NULL,
    action VARCHAR(64) NOT NULL,
    granted_at VARCHAR(32) NOT NULL,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_permissions_client ON permissions(client_id);

CREATE TABLE IF NOT EXISTS audit_logs (
    id CHAR(36) PRIMARY KEY,
    action VARCHAR(64) NOT NULL,
    actor VARCHAR(256) NOT NULL,
    client_id CHAR(36) DEFAULT NULL,
    memory_id CHAR(36) DEFAULT NULL,
    details JSON DEFAULT NULL,
    created_at VARCHAR(32) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_client ON audit_logs(client_id);
