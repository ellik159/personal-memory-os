import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TiDBMemoryRepository } from '../../src/repositories/tidb';
import { importAesKey } from '../../src/crypto';
import type { Connection, Tx } from '@tidbcloud/serverless';

const TEST_KEY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'; // 32 bytes base64url (256 bits)

type Table = string;
type RowRecord = Record<string, unknown>;

class InMemoryTiDB {
  private tables = new Map<Table, RowRecord[]>();

  get(table: Table): RowRecord[] {
    return this.tables.get(table) ?? [];
  }

  insert(table: Table, row: RowRecord) {
    if (!this.tables.has(table)) this.tables.set(table, []);
    this.tables.get(table)!.push(row);
  }

  clear() {
    this.tables.clear();
  }
}

function parseInsert(sql: string, args: unknown[]): { table: string; row: RowRecord } | null {
  const match = sql.match(/INSERT\s+(?:IGNORE\s+)?INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i);
  if (!match) return null;
  const table = match[1];
  const columns = match[2].split(',').map((c) => c.trim());
  const row: RowRecord = {};
  columns.forEach((col, i) => {
    row[col] = args[i];
  });
  return { table, row };
}

function parseUpdate(sql: string, args: unknown[]): { table: string; set: RowRecord; where: RowRecord } | null {
  const match = sql.match(/UPDATE\s+(\w+)\s+SET\s+(.+?)\s+WHERE\s+(.+)/is);
  if (!match) return null;
  const table = match[1];
  const setPart = match[2];
  const wherePart = match[3];

  const set: RowRecord = {};
  let argIndex = 0;
  setPart.split(',').forEach((part) => {
    const colMatch = part.match(/(\w+)\s*=\s*\?/i);
    if (colMatch) {
      set[colMatch[1]] = args[argIndex++];
    }
  });

  const where: RowRecord = {};
  wherePart.split(/\s+AND\s+/i).forEach((part) => {
    const colMatch = part.match(/(\w+)\s*=\s*\?/i);
    if (colMatch) {
      where[colMatch[1]] = args[argIndex++];
    }
  });

  return { table, set, where };
}

function parseDelete(sql: string, args: unknown[]): { table: string; where: RowRecord } | null {
  const match = sql.match(/DELETE\s+FROM\s+(\w+)\s+WHERE\s+(.+)/is);
  if (!match) return null;
  const table = match[1];
  const wherePart = match[2];
  const where: RowRecord = {};
  let argIndex = 0;
  wherePart.split(/\s+AND\s+/i).forEach((part) => {
    const colMatch = part.match(/(\w+)\s*=\s*\?/i);
    if (colMatch) {
      where[colMatch[1]] = args[argIndex++];
    }
  });
  return { table, where };
}

function fakeConnection(): {
  db: InMemoryTiDB;
  calls: { sql: string; args: unknown[] }[];
  conn: Connection<{ url: string }>;
} {
  const db = new InMemoryTiDB();
  const calls: { sql: string; args: unknown[] }[] = [];

  const execute = vi.fn((sql: string, args?: unknown[]) => {
    const normalizedArgs = args ?? [];
    calls.push({ sql, args: normalizedArgs });
    const lower = sql.trim().toLowerCase();

    if (lower.startsWith('insert into')) {
      const parsed = parseInsert(sql, normalizedArgs);
      if (parsed) db.insert(parsed.table, parsed.row);
      return [];
    }

    if (lower.startsWith('insert ignore into memory_relationships')) {
      const parsed = parseInsert(sql.replace('IGNORE', ''), normalizedArgs);
      if (parsed) db.insert(parsed.table, parsed.row);
      return [];
    }

    if (lower.startsWith('update')) {
      const parsed = parseUpdate(sql, normalizedArgs);
      if (parsed) {
        const rows = db.get(parsed.table);
        const target = rows.find((r) => Object.entries(parsed.where).every(([k, v]) => r[k] === v));
        if (target) Object.assign(target, parsed.set);
      }
      return [];
    }

    if (lower.startsWith('delete from memory_relationships')) {
      const parsed = parseDelete(sql, normalizedArgs);
      if (parsed) {
        const rows = db.get(parsed.table);
        const kept = rows.filter(
          (r) => !Object.entries(parsed.where).every(([k, v]) => r[k] === v),
        );
        // mutar array in-place
        rows.length = 0;
        kept.forEach((r) => rows.push(r));
      }
      return [];
    }

    if (lower.startsWith('select * from memories where id = ?')) {
      return db.get('memories').filter((r) => r.id === normalizedArgs[0]);
    }

    if (lower.startsWith('select * from memories where namespace')) {
      return db.get('memories').filter(
        (r) =>
          r.namespace === normalizedArgs[0] &&
          r.category === normalizedArgs[1] &&
          r.subcategory === normalizedArgs[2] &&
          r.logical_key === normalizedArgs[3],
      );
    }

    if (lower.startsWith('select count(*) as total from memories')) {
      return [{ total: db.get('memories').length }];
    }

    if (lower.startsWith('select * from memories')) {
      const limit = Number(normalizedArgs[normalizedArgs.length - 2]);
      const offset = Number(normalizedArgs[normalizedArgs.length - 1]);
      return db.get('memories').reverse().slice(offset, offset + limit);
    }

    if (lower.startsWith('select * from memory_versions')) {
      return db
        .get('memory_versions')
        .filter((r) => r.memory_id === normalizedArgs[0])
        .sort((a, b) => Number(b.version) - Number(a.version));
    }

    if (lower.startsWith('select target_memory_id from memory_relationships')) {
      return db
        .get('memory_relationships')
        .filter((r) => r.source_memory_id === normalizedArgs[0])
        .map((r) => ({ target_memory_id: r.target_memory_id }));
    }

    if (lower.startsWith('select * from clients where id = ?')) {
      return db.get('clients').filter((r) => r.id === normalizedArgs[0]);
    }

    if (lower.startsWith('select * from clients order by')) {
      return db.get('clients').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    }

    if (lower.startsWith('select * from audit_logs')) {
      return db.get('audit_logs').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    }

    return [];
  });

  const txExecute = vi.fn((sql: string, args?: unknown[]) => {
    return execute(sql, args);
  });

  const conn = {
    execute,
    begin: vi.fn(() => {
      const tx = {
        execute: txExecute,
        commit: vi.fn(() => []),
        rollback: vi.fn(() => []),
      } as unknown as Tx<{ url: string }>;
      return tx;
    }),
    getConfig: vi.fn(),
  } as unknown as Connection<{ url: string }>;

  return { db, calls, conn };
}

async function createRepo(conn: Connection<{ url: string }>) {
  const key = await importAesKey(TEST_KEY);
  return new TiDBMemoryRepository(conn, { key, keyVersion: 'v1' });
}

describe('TiDBMemoryRepository', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a memory and encrypts content', async () => {
    const { calls, conn } = fakeConnection();
    const repo = await createRepo(conn);

    const memory = await repo.createMemory({
      namespace: 'test',
      category: 'career',
      subcategory: 'current',
      logicalKey: 'role',
      title: 'Current role',
      content: 'Software engineer',
      tags: ['work'],
      source: 'test',
      sensitivityLevel: 'medium',
      confidenceLevel: 1,
      validUntil: null,
      status: 'active',
    });

    expect(memory.title).toBe('Current role');
    expect(memory.content).toBe('Software engineer');

    const insertMemory = calls.find((c) => c.sql.toLowerCase().startsWith('insert into memories'));
    expect(insertMemory).toBeDefined();
    expect(insertMemory?.args[10]).not.toBe('Software engineer'); // content_cipher no es texto plano
  });

  it('hydrates a memory row decrypting content', async () => {
    const { conn } = fakeConnection();
    const repo = await createRepo(conn);

    await repo.createMemory({
      namespace: 'test',
      category: 'preferences',
      subcategory: 'food',
      logicalKey: 'favorite',
      title: 'Favorite food',
      content: 'Pizza',
      tags: [],
      source: 'test',
      sensitivityLevel: 'low',
      confidenceLevel: 1,
      validUntil: null,
      status: 'active',
    });

    const all = await repo.searchMemories({ limit: 10, offset: 0 });
    expect(all.items.length).toBe(1);

    const fetched = await repo.getMemoryById(all.items[0].id);
    expect(fetched).not.toBeNull();
    expect(fetched?.title).toBe('Favorite food');
    expect(fetched?.content).toBe('Pizza');
  });

  it('increments version on update', async () => {
    const { conn } = fakeConnection();
    const repo = await createRepo(conn);

    const created = await repo.createMemory({
      namespace: 'test',
      category: 'health',
      subcategory: 'metrics',
      logicalKey: 'weight',
      title: 'Weight',
      content: '70kg',
      tags: [],
      source: 'test',
      sensitivityLevel: 'low',
      confidenceLevel: 1,
      validUntil: null,
      status: 'active',
    });

    const updated = await repo.updateMemory(created.id, { content: '71kg' });
    expect(updated.version).toBe(created.version + 1);
  });

  it('lists clients and scopes', async () => {
    const { conn } = fakeConnection();
    const repo = await createRepo(conn);

    const client = await repo.createClient({
      name: 'ChatGPT',
      scopes: ['memory:read'],
      maxSensitivity: 'medium',
    });

    expect(client.name).toBe('ChatGPT');
    expect(client.scopes).toEqual(['memory:read']);
  });

  it('writes audit logs', async () => {
    const { calls, conn } = fakeConnection();
    const repo = await createRepo(conn);

    await repo.logAudit('memory:read', 'user:1', null, 'mem-123', { action: 'test' });

    const insertAudit = calls.find((c) => c.sql.toLowerCase().startsWith('insert into audit_logs'));
    expect(insertAudit).toBeDefined();
    expect(insertAudit?.args[1]).toBe('memory:read');
  });
});
