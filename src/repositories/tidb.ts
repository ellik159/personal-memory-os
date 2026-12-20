import { connect, Connection } from '@tidbcloud/serverless';
import { buildAad, encryptText, generateId, importAesKey } from '../crypto';
import {
  AuditAction,
  AuditLog,
  type CipherKit,
  Client,
  CreateClientInput,
  CreateMemoryInput,
  Memory,
  MemoryRow,
  MemoryVersionRow,
  SearchMemoryInput,
  SensitivityLevel,
  UpdateMemoryInput,
} from '../types';
import { IMemoryRepository } from './types';
import {
  inputToMemory,
  memoryToRow,
  nowIso,
  parseNamespaces,
  parseRedirectUris,
  parseScopes,
  rowToMemory,
  serializeNamespaces,
  serializeRedirectUris,
  serializeScopes,
} from '../repository/mapping';

type ClientRow = {
  id: string;
  name: string;
  description: string | null;
  scopes: string | string[];
  max_sensitivity: SensitivityLevel;
  allowed_namespaces: string | string[] | null;
  redirect_uris: string | string[] | null;
  client_secret_hash: string | null;
  revoked_at: string | null;
  created_at: string;
};

function normalizeCount(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  return Number(value);
}

export class TiDBMemoryRepository implements IMemoryRepository {
  private readonly conn: Connection<{ url: string }>;
  private readonly kit: CipherKit;

  constructor(conn: Connection<{ url: string }>, kit: CipherKit) {
    this.conn = conn;
    this.kit = kit;
  }

  static async create(databaseUrl: string, rawKey: string, keyVersion: string): Promise<TiDBMemoryRepository> {
    const conn = connect({ url: databaseUrl });
    const key = await importAesKey(rawKey);
    return new TiDBMemoryRepository(conn, { key, keyVersion });
  }

  async createMemory(input: CreateMemoryInput): Promise<Memory> {
    const memory = inputToMemory(input);
    const row = await memoryToRow(memory, this.kit);

    await this.conn.execute(
      `INSERT INTO memories (
        id, namespace, category, subcategory, logical_key,
        title_plain, title_cipher, title_nonce, title_aad, title_key_version,
        content_cipher, content_nonce, content_aad, content_key_version,
        tags, source, sensitivity_level, confidence_level, valid_until, status, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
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
      ],
    );

    await this.saveVersion(memory, null);
    await this.setRelationships(memory.id, memory.relationships);
    return memory;
  }

  async getMemoryById(id: string): Promise<Memory | null> {
    const rows = (await this.conn.execute('SELECT * FROM memories WHERE id = ?', [id])) as MemoryRow[];
    const row = rows.length > 0 ? rows[0] : null;
    if (!row) return null;
    return this.hydrate(row);
  }

  async getMemoryByKey(
    namespace: string,
    category: string,
    subcategory: string,
    logicalKey: string,
  ): Promise<Memory | null> {
    const rows = (await this.conn.execute(
      'SELECT * FROM memories WHERE namespace = ? AND category = ? AND subcategory = ? AND logical_key = ?',
      [namespace, category, subcategory, logicalKey],
    )) as MemoryRow[];
    const row = rows.length > 0 ? rows[0] : null;
    if (!row) return null;
    return this.hydrate(row);
  }

  async getMemoriesByIds(ids: string[]): Promise<Memory[]> {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(', ');
    const rows = (await this.conn.execute(
      `SELECT * FROM memories WHERE id IN (${placeholders})`,
      ids,
    )) as MemoryRow[];
    return this.hydrateMany(rows);
  }

  async searchMemories(input: SearchMemoryInput): Promise<{ items: Memory[]; total: number }> {
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (input.namespace) {
      conditions.push('namespace = ?');
      params.push(input.namespace);
    }
    if (input.category) {
      conditions.push('category = ?');
      params.push(input.category);
    }
    if (input.categories && input.categories.length > 0) {
      const placeholders = input.categories.map(() => '?').join(', ');
      conditions.push(`category IN (${placeholders})`);
      params.push(...input.categories);
    }
    if (input.subcategory) {
      conditions.push('subcategory = ?');
      params.push(input.subcategory);
    }
    if (input.logicalKey) {
      conditions.push('logical_key = ?');
      params.push(input.logicalKey);
    }
    if (input.sensitivityLevel) {
      conditions.push('sensitivity_level = ?');
      params.push(input.sensitivityLevel);
    }
    if (input.status) {
      conditions.push('status = ?');
      params.push(input.status);
    }
    if (input.tags && input.tags.length > 0) {
      conditions.push('JSON_OVERLAPS(tags, ?)');
      params.push(JSON.stringify(input.tags));
    }
    if (input.query && input.query.trim().length > 0) {
      conditions.push('(logical_key LIKE ? OR title_plain LIKE ? OR source LIKE ?)');
      const like = `%${input.query.trim()}%`;
      params.push(like, like, like);
    }

    const where = conditions.length > 0 ? conditions.join(' AND ') : '1 = 1';
    const countRows = (await this.conn.execute(`SELECT COUNT(*) as total FROM memories WHERE ${where}`, params)) as {
      total: string | number;
    }[];
    const total = normalizeCount(countRows[0]?.total);

    const rows = (await this.conn.execute(
      `SELECT * FROM memories WHERE ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
      [...params, input.limit, input.offset],
    )) as MemoryRow[];

    const items = await this.hydrateMany(rows);
    return { items, total };
  }

  async updateMemory(id: string, input: UpdateMemoryInput, reason?: string): Promise<Memory> {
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
    await this.conn.execute(
      `UPDATE memories SET
        title_plain = ?, title_cipher = ?, title_nonce = ?, title_aad = ?, title_key_version = ?,
        content_cipher = ?, content_nonce = ?, content_aad = ?, content_key_version = ?,
        tags = ?, source = ?, sensitivity_level = ?, confidence_level = ?,
        valid_until = ?, status = ?, version = ?, updated_at = ?
      WHERE id = ?`,
      [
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
      ],
    );

    await this.saveVersion(next, reason ?? null);
    await this.setRelationships(next.id, next.relationships);
    return next;
  }

  async deleteMemory(id: string): Promise<void> {
    await this.conn.execute('DELETE FROM memories WHERE id = ?', [id]);
  }

  async listVersions(memoryId: string): Promise<MemoryVersionRow[]> {
    const rows = (await this.conn.execute(
      'SELECT * FROM memory_versions WHERE memory_id = ? ORDER BY version DESC',
      [memoryId],
    )) as MemoryVersionRow[];
    return rows;
  }

  async addRelationship(sourceId: string, targetId: string, type = 'related'): Promise<void> {
    const id = generateId();
    const now = nowIso();
    await this.conn.execute(
      `INSERT IGNORE INTO memory_relationships (id, source_memory_id, target_memory_id, relationship_type, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [id, sourceId, targetId, type, now],
    );
  }

  async removeRelationship(sourceId: string, targetId: string, type = 'related'): Promise<void> {
    await this.conn.execute(
      'DELETE FROM memory_relationships WHERE source_memory_id = ? AND target_memory_id = ? AND relationship_type = ?',
      [sourceId, targetId, type],
    );
  }

  async getRelationships(memoryId: string): Promise<string[]> {
    const rows = (await this.conn.execute(
      'SELECT target_memory_id FROM memory_relationships WHERE source_memory_id = ?',
      [memoryId],
    )) as { target_memory_id: string }[];
    return rows.map((r) => r.target_memory_id);
  }

  async getRelationshipsForMemoryIds(memoryIds: string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (memoryIds.length === 0) return map;

    const placeholders = memoryIds.map(() => '?').join(', ');
    const rows = (await this.conn.execute(
      `SELECT source_memory_id, target_memory_id FROM memory_relationships WHERE source_memory_id IN (${placeholders})`,
      memoryIds,
    )) as { source_memory_id: string; target_memory_id: string }[];

    for (const row of rows) {
      const list = map.get(row.source_memory_id) ?? [];
      list.push(row.target_memory_id);
      map.set(row.source_memory_id, list);
    }
    return map;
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
    await this.conn.execute(
      `INSERT INTO clients (id, name, description, scopes, max_sensitivity, allowed_namespaces, redirect_uris, revoked_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        client.id,
        client.name,
        client.description ?? null,
        serializeScopes(client.scopes),
        client.maxSensitivity,
        serializeNamespaces(client.allowedNamespaces),
        serializeRedirectUris(client.redirectUris),
        client.revokedAt,
        client.createdAt,
      ],
    );
    return client;
  }

  private rowToClient(row: ClientRow): Client {
    return {
      id: row.id,
      name: row.name,
      description: row.description ?? undefined,
      scopes: parseScopes(row.scopes),
      maxSensitivity: row.max_sensitivity,
      allowedNamespaces: parseNamespaces(row.allowed_namespaces),
      redirectUris: parseRedirectUris(row.redirect_uris),
      revokedAt: row.revoked_at,
      createdAt: row.created_at,
    };
  }

  async getClient(id: string): Promise<Client | null> {
    const rows = (await this.conn.execute('SELECT * FROM clients WHERE id = ?', [id])) as ClientRow[];
    const row = rows[0];
    if (!row) return null;
    return this.rowToClient(row);
  }

  async getClientWithSecret(id: string): Promise<(Client & { clientSecretHash: string | null }) | null> {
    const rows = (await this.conn.execute('SELECT * FROM clients WHERE id = ?', [id])) as ClientRow[];
    const row = rows[0];
    if (!row) return null;
    return { ...this.rowToClient(row), clientSecretHash: row.client_secret_hash ?? null };
  }

  async listClients(): Promise<Client[]> {
    const rows = (await this.conn.execute('SELECT * FROM clients ORDER BY created_at DESC')) as ClientRow[];
    return rows.map((row) => this.rowToClient(row));
  }

  async updateClientOAuth(id: string, data: { clientSecretHash?: string; redirectUris?: string[] }): Promise<void> {
    const sets: string[] = [];
    const params: (string | null)[] = [];
    if (data.clientSecretHash !== undefined) {
      sets.push('client_secret_hash = ?');
      params.push(data.clientSecretHash);
    }
    if (data.redirectUris !== undefined) {
      sets.push('redirect_uris = ?');
      params.push(serializeRedirectUris(data.redirectUris));
    }
    if (sets.length === 0) return;
    params.push(id);
    await this.conn.execute(`UPDATE clients SET ${sets.join(', ')} WHERE id = ?`, params);
  }

  async revokeClient(id: string): Promise<void> {
    await this.conn.execute('UPDATE clients SET revoked_at = ? WHERE id = ?', [nowIso(), id]);
  }

  async logAudit(
    action: AuditAction,
    actor: string,
    clientId: string | null,
    memoryId: string | null,
    details: Record<string, unknown> | null,
  ): Promise<void> {
    await this.conn.execute(
      'INSERT INTO audit_logs (id, action, actor, client_id, memory_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [generateId(), action, actor, clientId, memoryId, details ? JSON.stringify(details) : null, nowIso()],
    );
  }

  async listAuditLogs(limit: number, offset: number): Promise<AuditLog[]> {
    const rows = (await this.conn.execute('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ? OFFSET ?', [
      limit,
      offset,
    ])) as AuditLog[];
    return rows;
  }

  async purgeAuditLogs(cutoffDate: string): Promise<number> {
    const result = (await this.conn.execute('DELETE FROM audit_logs WHERE created_at < ?', [cutoffDate])) as {
      affectedRows?: number | string;
    };
    return Number(result.affectedRows ?? 0);
  }

  async saveEmbedding(input: {
    memoryId: string;
    chunkKey: string;
    embedding: number[];
    contentFingerprint: string;
    model: string;
    dimensions: number;
  }): Promise<void> {
    const now = nowIso();
    await this.conn.execute(
      `INSERT INTO memory_embeddings (
        id, memory_id, chunk_key, embedding, content_fingerprint, embedding_model, embedding_dimensions, is_current, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?)
      ON DUPLICATE KEY UPDATE
        embedding = VALUES(embedding),
        content_fingerprint = VALUES(content_fingerprint),
        embedding_model = VALUES(embedding_model),
        embedding_dimensions = VALUES(embedding_dimensions),
        is_current = TRUE,
        created_at = VALUES(created_at)`,
      [
        generateId(),
        input.memoryId,
        input.chunkKey,
        vectorToString(input.embedding),
        input.contentFingerprint,
        input.model,
        input.dimensions,
        now,
      ],
    );
  }

  async invalidateEmbeddings(memoryId: string): Promise<void> {
    await this.conn.execute('UPDATE memory_embeddings SET is_current = FALSE WHERE memory_id = ?', [memoryId]);
  }

  async findSimilarEmbeddings(
    embedding: number[],
    limit: number,
    filters?: { namespace?: string },
  ): Promise<{ memoryId: string; distance: number }[]> {
    const conditions = ['e.is_current = TRUE', 'm.status = \'active\''];
    const params: (string | number)[] = [vectorToString(embedding)];

    if (filters?.namespace) {
      conditions.push('m.namespace = ?');
      params.push(filters.namespace);
    }

    const where = conditions.join(' AND ');
    const rows = (await this.conn.execute(
      `SELECT e.memory_id, VEC_COSINE_DISTANCE(e.embedding, ?) AS distance
       FROM memory_embeddings e
       JOIN memories m ON m.id = e.memory_id
       WHERE ${where}
       ORDER BY distance
       LIMIT ?`,
      [...params, limit],
    )) as { memory_id: string; distance: number }[];

    return rows.map((r) => ({ memoryId: r.memory_id, distance: r.distance }));
  }

  async createEmbeddingJob(memoryId: string): Promise<void> {
    const now = nowIso();
    await this.conn.execute(
      `INSERT IGNORE INTO embedding_jobs (id, memory_id, status, attempts, created_at, updated_at)
       VALUES (?, ?, 'pending', 0, ?, ?)`,
      [generateId(), memoryId, now, now],
    );
  }

  async getPendingEmbeddingJobs(limit: number): Promise<{ id: string; memoryId: string; attempts: number }[]> {
    const rows = (await this.conn.execute(
      `SELECT id, memory_id, attempts FROM embedding_jobs
       WHERE status IN ('pending', 'failed') AND attempts < 5
       ORDER BY updated_at ASC LIMIT ?`,
      [limit],
    )) as { id: string; memory_id: string; attempts: number }[];
    return rows.map((r) => ({ id: r.id, memoryId: r.memory_id, attempts: r.attempts }));
  }

  async updateEmbeddingJobStatus(
    id: string,
    status: 'pending' | 'processing' | 'indexed' | 'stale' | 'failed' | 'disabled',
    updates?: { errorMessage?: string; attempts?: number },
  ): Promise<void> {
    const sets: string[] = ['status = ?', 'updated_at = ?'];
    const params: (string | number | null)[] = [status, nowIso()];

    if (updates?.errorMessage !== undefined) {
      sets.push('error_message = ?');
      params.push(updates.errorMessage);
    }
    if (updates?.attempts !== undefined) {
      sets.push('attempts = ?');
      params.push(updates.attempts);
    }
    params.push(id);

    await this.conn.execute(`UPDATE embedding_jobs SET ${sets.join(', ')} WHERE id = ?`, params);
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

    if (memory.sensitivityLevel === 'high' || memory.sensitivityLevel === 'critical') {
      const titleAadValue = buildAad(this.kit.keyVersion, memory.id, `title-v${memory.version}`);
      const titleEnvelope = await encryptText(memory.title, titleAadValue, this.kit.keyVersion, this.kit.key);
      titlePlain = null;
      titleCipher = titleEnvelope.ciphertext;
      titleNonce = titleEnvelope.nonce;
      titleAad = titleEnvelope.aad;
      titleKeyVersion = titleEnvelope.keyVersion;
    }

    await this.conn.execute(
      `INSERT INTO memory_versions (
        id, memory_id, version,
        title_plain, title_cipher, title_nonce, title_aad, title_key_version,
        content_cipher, content_nonce, content_aad, content_key_version,
        update_reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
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
      ],
    );
  }

  private async setRelationships(memoryId: string, relationships: string[]): Promise<void> {
    const tx = await this.conn.begin();
    try {
      await tx.execute('DELETE FROM memory_relationships WHERE source_memory_id = ?', [memoryId]);
      if (relationships.length > 0) {
        const now = nowIso();
        for (const targetId of relationships) {
          await tx.execute(
            `INSERT IGNORE INTO memory_relationships (id, source_memory_id, target_memory_id, relationship_type, created_at)
             VALUES (?, ?, ?, ?, ?)`,
            [generateId(), memoryId, targetId, 'related', now],
          );
        }
      }
      await tx.commit();
    } catch (err) {
      await tx.rollback();
      throw err;
    }
  }

  private async hydrate(row: MemoryRow): Promise<Memory> {
    const memory = await rowToMemory(row, this.kit);
    memory.relationships = await this.getRelationships(memory.id);
    return memory;
  }

  private async hydrateMany(rows: MemoryRow[]): Promise<Memory[]> {
    if (rows.length === 0) return [];
    const memories = await Promise.all(rows.map((row) => rowToMemory(row, this.kit)));
    const relationships = await this.getRelationshipsForMemoryIds(memories.map((m) => m.id));
    for (const memory of memories) {
      memory.relationships = relationships.get(memory.id) ?? [];
    }
    return memories;
  }
}

function vectorToString(embedding: number[]): string {
  return `[${embedding.join(',')}]`;
}
