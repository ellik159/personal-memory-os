import {
  AuditAction,
  AuditLog,
  Client,
  CreateClientInput,
  CreateMemoryInput,
  Memory,
  MemoryRow,
  MemoryVersionRow,
  SearchMemoryInput,
  SensitivityLevel,
  UpdateMemoryInput,
} from './types';
import {
  buildAad,
  decryptText,
  encryptText,
  generateId,
  importAesKey,
} from './crypto';

export type CipherKit = {
  key: CryptoKey;
  keyVersion: string;
};

function nowIso(): string {
  return new Date().toISOString();
}

function parseTags(tagsJson: string): string[] {
  try {
    return JSON.parse(tagsJson) as string[];
  } catch {
    return [];
  }
}

function serializeTags(tags: string[]): string {
  return JSON.stringify(tags);
}

function parseScopes(scopesJson: string): ('memory:read' | 'memory:write' | 'memory:admin')[] {
  try {
    return JSON.parse(scopesJson) as ('memory:read' | 'memory:write' | 'memory:admin')[];
  } catch {
    return [];
  }
}

function serializeScopes(scopes: ('memory:read' | 'memory:write' | 'memory:admin')[]): string {
  return JSON.stringify(scopes);
}

function parseNamespaces(nsJson: string | null): string[] | undefined {
  if (!nsJson) return undefined;
  try {
    return JSON.parse(nsJson) as string[];
  } catch {
    return undefined;
  }
}

function serializeNamespaces(namespaces: string[] | undefined): string | null {
  return namespaces && namespaces.length > 0 ? JSON.stringify(namespaces) : null;
}

function shouldEncryptTitle(sensitivity: SensitivityLevel): boolean {
  return sensitivity === 'high' || sensitivity === 'critical';
}

export async function rowToMemory(row: MemoryRow, kit: CipherKit): Promise<Memory> {
  const contentEnvelope = {
    ciphertext: row.content_cipher,
    nonce: row.content_nonce,
    aad: row.content_aad,
    keyVersion: row.content_key_version,
  };
  const contentJson = await decryptText(contentEnvelope, kit.key);
  const content: string | Record<string, unknown> =
    contentJson.startsWith('{') || contentJson.startsWith('[')
      ? (JSON.parse(contentJson) as Record<string, unknown>)
      : contentJson;

  let title = row.title_plain ?? '';
  if (shouldEncryptTitle(row.sensitivity_level) && row.title_cipher) {
    const titleEnvelope = {
      ciphertext: row.title_cipher,
      nonce: row.title_nonce ?? '',
      aad: row.title_aad ?? '',
      keyVersion: row.title_key_version ?? '',
    };
    title = await decryptText(titleEnvelope, kit.key);
  }

  return {
    id: row.id,
    namespace: row.namespace,
    category: row.category,
    subcategory: row.subcategory,
    logicalKey: row.logical_key,
    title,
    content,
    tags: parseTags(row.tags),
    source: row.source,
    sensitivityLevel: row.sensitivity_level,
    confidenceLevel: row.confidence_level,
    validUntil: row.valid_until,
    status: row.status,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    relationships: [],
  };
}

export async function memoryToRow(
  memory: Memory,
  kit: CipherKit,
): Promise<Omit<MemoryRow, 'relationships'>> {
  const contentJson = typeof memory.content === 'string' ? memory.content : JSON.stringify(memory.content);
  const contentAad = buildAad(kit.keyVersion, memory.id, `v${memory.version}`);
  const contentEnvelope = await encryptText(contentJson, contentAad, kit.keyVersion, kit.key);

  let titlePlain: string | null = memory.title;
  let titleCipher: string | null = null;
  let titleNonce: string | null = null;
  let titleAad: string | null = null;
  let titleKeyVersion: string | null = null;

  if (shouldEncryptTitle(memory.sensitivityLevel)) {
    const titleAadValue = buildAad(kit.keyVersion, memory.id, `title-v${memory.version}`);
    const titleEnvelope = await encryptText(memory.title, titleAadValue, kit.keyVersion, kit.key);
    titlePlain = null;
    titleCipher = titleEnvelope.ciphertext;
    titleNonce = titleEnvelope.nonce;
    titleAad = titleEnvelope.aad;
    titleKeyVersion = titleEnvelope.keyVersion;
  }

  return {
    id: memory.id,
    namespace: memory.namespace,
    category: memory.category,
    subcategory: memory.subcategory,
    logical_key: memory.logicalKey,
    title_plain: titlePlain,
    title_cipher: titleCipher,
    title_nonce: titleNonce,
    title_aad: titleAad,
    title_key_version: titleKeyVersion,
    content_cipher: contentEnvelope.ciphertext,
    content_nonce: contentEnvelope.nonce,
    content_aad: contentEnvelope.aad,
    content_key_version: contentEnvelope.keyVersion,
    tags: serializeTags(memory.tags),
    source: memory.source,
    sensitivity_level: memory.sensitivityLevel,
    confidence_level: memory.confidenceLevel,
    valid_until: memory.validUntil,
    status: memory.status,
    version: memory.version,
    created_at: memory.createdAt,
    updated_at: memory.updatedAt,
  };
}

export class MemoryRepository {
  constructor(
    private readonly db: D1Database,
    private readonly kit: CipherKit,
  ) {}

  static async create(db: D1Database, rawKey: string, keyVersion: string): Promise<MemoryRepository> {
    const key = await importAesKey(rawKey);
    return new MemoryRepository(db, { key, keyVersion });
  }

  async createMemory(input: CreateMemoryInput): Promise<Memory> {
    const now = nowIso();
    const memory: Memory = {
      id: input.id ?? generateId(),
      namespace: input.namespace,
      category: input.category,
      subcategory: input.subcategory,
      logicalKey: input.logicalKey,
      title: input.title,
      content: input.content,
      tags: input.tags ?? [],
      source: input.source ?? 'unknown',
      sensitivityLevel: input.sensitivityLevel ?? 'medium',
      confidenceLevel: input.confidenceLevel ?? 1,
      validUntil: input.validUntil ?? null,
      status: input.status ?? 'active',
      version: 1,
      createdAt: now,
      updatedAt: now,
      relationships: input.relationships ?? [],
    };

    const row = await memoryToRow(memory, this.kit);
    await this.db
      .prepare(
        `INSERT INTO memories (
          id, namespace, category, subcategory, logical_key,
          title_plain, title_cipher, title_nonce, title_aad, title_key_version,
          content_cipher, content_nonce, content_aad, content_key_version,
          tags, source, sensitivity_level, confidence_level, valid_until, status, version, created_at, updated_at
        ) VALUES (
          ?1, ?2, ?3, ?4, ?5,
          ?6, ?7, ?8, ?9, ?10,
          ?11, ?12, ?13, ?14,
          ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23
        )`,
      )
      .bind(
        row.id,
        row.namespace,
        row.category,
        row.subcategory,
        row.logical_key,
        row.title_plain,
        row.title_cipher,
        row.title_nonce,
        row.title_aad,
        row.title_key_version,
        row.content_cipher,
        row.content_nonce,
        row.content_aad,
        row.content_key_version,
        row.tags,
        row.source,
        row.sensitivity_level,
        row.confidence_level,
        row.valid_until,
        row.status,
        row.version,
        row.created_at,
        row.updated_at,
      )
      .run();

    await this.saveVersion(memory, null);
    await this.setRelationships(memory.id, memory.relationships);
    return memory;
  }

  async getMemoryById(id: string): Promise<Memory | null> {
    const row = await this.db
      .prepare('SELECT * FROM memories WHERE id = ?1')
      .bind(id)
      .first<MemoryRow>();
    if (!row) return null;
    return this.hydrate(row);
  }

  async getMemoryByKey(
    namespace: string,
    category: string,
    subcategory: string,
    logicalKey: string,
  ): Promise<Memory | null> {
    const row = await this.db
      .prepare(
        'SELECT * FROM memories WHERE namespace = ?1 AND category = ?2 AND subcategory = ?3 AND logical_key = ?4',
      )
      .bind(namespace, category, subcategory, logicalKey)
      .first<MemoryRow>();
    if (!row) return null;
    return this.hydrate(row);
  }

  async searchMemories(input: SearchMemoryInput): Promise<{ items: Memory[]; total: number }> {
    const conditions: string[] = ['1 = 1'];
    const params: (string | number)[] = [];
    let idx = 1;

    if (input.namespace) {
      conditions.push(`namespace = ?${idx++}`);
      params.push(input.namespace);
    }
    if (input.category) {
      conditions.push(`category = ?${idx++}`);
      params.push(input.category);
    }
    if (input.subcategory) {
      conditions.push(`subcategory = ?${idx++}`);
      params.push(input.subcategory);
    }
    if (input.logicalKey) {
      conditions.push(`logical_key = ?${idx++}`);
      params.push(input.logicalKey);
    }
    if (input.sensitivityLevel) {
      conditions.push(`sensitivity_level = ?${idx++}`);
      params.push(input.sensitivityLevel);
    }
    if (input.status) {
      conditions.push(`status = ?${idx++}`);
      params.push(input.status);
    }

    const where = conditions.join(' AND ');
    const countRow = await this.db
      .prepare(`SELECT COUNT(*) as total FROM memories WHERE ${where}`)
      .bind(...params)
      .first<{ total: number }>();
    const total = countRow?.total ?? 0;

    const rows = await this.db
      .prepare(
        `SELECT * FROM memories WHERE ${where} ORDER BY updated_at DESC LIMIT ?${idx++} OFFSET ?${idx++}`,
      )
      .bind(...params, input.limit, input.offset)
      .all<MemoryRow>();

    const items = await Promise.all((rows.results ?? []).map((row) => this.hydrate(row)));
    return { items, total };
  }

  async updateMemory(
    id: string,
    input: UpdateMemoryInput,
    reason?: string,
  ): Promise<Memory> {
    const current = await this.getMemoryById(id);
    if (!current) throw new Error('Memory not found');

    const next: Memory = {
      ...current,
      title: input.title ?? current.title,
      content: input.content ?? current.content,
      tags: input.tags ?? current.tags,
      source: input.source ?? current.source,
      sensitivityLevel: input.sensitivityLevel ?? current.sensitivityLevel,
      confidenceLevel: input.confidenceLevel ?? current.confidenceLevel,
      validUntil: input.validUntil !== undefined ? input.validUntil : current.validUntil,
      status: input.status ?? current.status,
      relationships: input.relationships ?? current.relationships,
      version: current.version + 1,
      updatedAt: nowIso(),
    };

    const row = await memoryToRow(next, this.kit);
    await this.db
      .prepare(
        `UPDATE memories SET
          title_plain = ?1, title_cipher = ?2, title_nonce = ?3, title_aad = ?4, title_key_version = ?5,
          content_cipher = ?6, content_nonce = ?7, content_aad = ?8, content_key_version = ?9,
          tags = ?10, source = ?11, sensitivity_level = ?12, confidence_level = ?13,
          valid_until = ?14, status = ?15, version = ?16, updated_at = ?17
        WHERE id = ?18`,
      )
      .bind(
        row.title_plain,
        row.title_cipher,
        row.title_nonce,
        row.title_aad,
        row.title_key_version,
        row.content_cipher,
        row.content_nonce,
        row.content_aad,
        row.content_key_version,
        row.tags,
        row.source,
        row.sensitivity_level,
        row.confidence_level,
        row.valid_until,
        row.status,
        row.version,
        row.updated_at,
        id,
      )
      .run();

    await this.saveVersion(next, reason ?? null);
    await this.setRelationships(next.id, next.relationships);
    return next;
  }

  async deleteMemory(id: string): Promise<void> {
    await this.db.prepare('DELETE FROM memories WHERE id = ?1').bind(id).run();
  }

  async listVersions(memoryId: string): Promise<MemoryVersionRow[]> {
    const result = await this.db
      .prepare('SELECT * FROM memory_versions WHERE memory_id = ?1 ORDER BY version DESC')
      .bind(memoryId)
      .all<MemoryVersionRow>();
    return result.results ?? [];
  }

  async addRelationship(sourceId: string, targetId: string, type = 'related'): Promise<void> {
    const id = generateId();
    await this.db
      .prepare(
        `INSERT OR IGNORE INTO memory_relationships (id, source_memory_id, target_memory_id, relationship_type, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)`,
      )
      .bind(id, sourceId, targetId, type, nowIso())
      .run();
  }

  async removeRelationship(sourceId: string, targetId: string, type = 'related'): Promise<void> {
    await this.db
      .prepare(
        `DELETE FROM memory_relationships WHERE source_memory_id = ?1 AND target_memory_id = ?2 AND relationship_type = ?3`,
      )
      .bind(sourceId, targetId, type)
      .run();
  }

  async getRelationships(memoryId: string): Promise<string[]> {
    const result = await this.db
      .prepare('SELECT target_memory_id FROM memory_relationships WHERE source_memory_id = ?1')
      .bind(memoryId)
      .all<{ target_memory_id: string }>();
    return (result.results ?? []).map((r) => r.target_memory_id);
  }

  async createClient(input: CreateClientInput): Promise<Client> {
    const client: Client = {
      id: generateId(),
      name: input.name,
      description: input.description,
      scopes: input.scopes,
      maxSensitivity: input.maxSensitivity,
      allowedNamespaces: input.allowedNamespaces,
      revokedAt: null,
      createdAt: nowIso(),
    };
    await this.db
      .prepare(
        `INSERT INTO clients (id, name, description, scopes, max_sensitivity, allowed_namespaces, revoked_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      )
      .bind(
        client.id,
        client.name,
        client.description ?? null,
        serializeScopes(client.scopes),
        client.maxSensitivity,
        serializeNamespaces(client.allowedNamespaces),
        client.revokedAt,
        client.createdAt,
      )
      .run();
    return client;
  }

  async getClient(id: string): Promise<Client | null> {
    const row = await this.db.prepare('SELECT * FROM clients WHERE id = ?1').bind(id).first<{
      id: string;
      name: string;
      description: string | null;
      scopes: string;
      max_sensitivity: SensitivityLevel;
      allowed_namespaces: string | null;
      revoked_at: string | null;
      created_at: string;
    }>();
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      description: row.description ?? undefined,
      scopes: parseScopes(row.scopes),
      maxSensitivity: row.max_sensitivity,
      allowedNamespaces: parseNamespaces(row.allowed_namespaces),
      revokedAt: row.revoked_at,
      createdAt: row.created_at,
    };
  }

  async listClients(): Promise<Client[]> {
    const result = await this.db.prepare('SELECT * FROM clients ORDER BY created_at DESC').all<{
      id: string;
      name: string;
      description: string | null;
      scopes: string;
      max_sensitivity: SensitivityLevel;
      allowed_namespaces: string | null;
      revoked_at: string | null;
      created_at: string;
    }>();
    return (result.results ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description ?? undefined,
      scopes: parseScopes(row.scopes),
      maxSensitivity: row.max_sensitivity,
      allowedNamespaces: parseNamespaces(row.allowed_namespaces),
      revokedAt: row.revoked_at,
      createdAt: row.created_at,
    }));
  }

  async revokeClient(id: string): Promise<void> {
    await this.db
      .prepare('UPDATE clients SET revoked_at = ?1 WHERE id = ?2')
      .bind(nowIso(), id)
      .run();
  }

  async logAudit(
    action: AuditAction,
    actor: string,
    clientId: string | null,
    memoryId: string | null,
    details: Record<string, unknown> | null,
  ): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO audit_logs (id, action, actor, client_id, memory_id, details, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
      )
      .bind(
        generateId(),
        action,
        actor,
        clientId,
        memoryId,
        details ? JSON.stringify(details) : null,
        nowIso(),
      )
      .run();
  }

  async listAuditLogs(limit: number, offset: number): Promise<AuditLog[]> {
    const result = await this.db
      .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?1 OFFSET ?2')
      .bind(limit, offset)
      .all<AuditLog>();
    return result.results ?? [];
  }

  private async saveVersion(memory: Memory, reason: string | null): Promise<void> {
    const contentJson = typeof memory.content === 'string' ? memory.content : JSON.stringify(memory.content);
    const contentAad = buildAad(this.kit.keyVersion, memory.id, `v${memory.version}`);
    const contentEnvelope = await encryptText(contentJson, contentAad, this.kit.keyVersion, this.kit.key);

    let titlePlain: string | null = memory.title;
    let titleCipher: string | null = null;
    let titleNonce: string | null = null;
    let titleAad: string | null = null;
    let titleKeyVersion: string | null = null;

    if (shouldEncryptTitle(memory.sensitivityLevel)) {
      const titleAadValue = buildAad(this.kit.keyVersion, memory.id, `title-v${memory.version}`);
      const titleEnvelope = await encryptText(memory.title, titleAadValue, this.kit.keyVersion, this.kit.key);
      titlePlain = null;
      titleCipher = titleEnvelope.ciphertext;
      titleNonce = titleEnvelope.nonce;
      titleAad = titleEnvelope.aad;
      titleKeyVersion = titleEnvelope.keyVersion;
    }

    await this.db
      .prepare(
        `INSERT INTO memory_versions (
          id, memory_id, version,
          title_plain, title_cipher, title_nonce, title_aad, title_key_version,
          content_cipher, content_nonce, content_aad, content_key_version,
          update_reason, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)`,
      )
      .bind(
        generateId(),
        memory.id,
        memory.version,
        titlePlain,
        titleCipher,
        titleNonce,
        titleAad,
        titleKeyVersion,
        contentEnvelope.ciphertext,
        contentEnvelope.nonce,
        contentEnvelope.aad,
        contentEnvelope.keyVersion,
        reason,
        memory.updatedAt,
      )
      .run();
  }

  private async setRelationships(memoryId: string, relationships: string[]): Promise<void> {
    await this.db
      .prepare('DELETE FROM memory_relationships WHERE source_memory_id = ?1')
      .bind(memoryId)
      .run();
    if (relationships.length === 0) return;
    const stmt = this.db.prepare(
      'INSERT OR IGNORE INTO memory_relationships (id, source_memory_id, target_memory_id, relationship_type, created_at) VALUES (?1, ?2, ?3, ?4, ?5)',
    );
    const now = nowIso();
    const batch = relationships.map((targetId) =>
      stmt.bind(generateId(), memoryId, targetId, 'related', now),
    );
    await this.db.batch(batch);
  }

  private async hydrate(row: MemoryRow): Promise<Memory> {
    const memory = await rowToMemory(row, this.kit);
    memory.relationships = await this.getRelationships(memory.id);
    return memory;
  }
}
