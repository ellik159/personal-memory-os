#!/usr/bin/env node
// Migrates data exported from Cloudflare D1 to TiDB Cloud while preserving encryption.
// 1. Export D1: npx wrangler d1 export personal-memory-db --remote --output d1_export.sql
// 2. Convert the SQL to JSON (or use an existing JSON export) as d1_export.json.
// 3. Run: DATABASE_URL=mysql://... node scripts/migrate_d1_to_tidb.js
// Does not delete the original D1 database; idempotent via INSERT IGNORE.

import { connect } from '@tidbcloud/serverless';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

async function loadDatabaseUrl() {
  const fromEnv = process.env.DATABASE_URL;
  if (fromEnv) return fromEnv;
  try {
    const devVarsPath = resolve(__dirname, '..', '.dev.vars');
    const content = await readFile(devVarsPath, 'utf8');
    const match = content.match(/^DATABASE_URL=(.+)$/m);
    if (match) return match[1].trim();
  } catch {
    // ignore
  }
  throw new Error('DATABASE_URL not found. Set it as an environment variable or in .dev.vars');
}

async function main() {
  const databaseUrl = await loadDatabaseUrl();
  const conn = connect({ url: databaseUrl });

  const exportPath = resolve(__dirname, '..', 'd1_export.json');
  const raw = await readFile(exportPath, 'utf8');
  const data = JSON.parse(raw) as Record<string, Record<string, unknown>[]>;

  const tableOrder = ['memories', 'memory_versions', 'memory_relationships', 'memory_events', 'clients', 'permissions', 'audit_logs'];

  const countsBefore = new Map<string, number>();
  for (const table of tableOrder) {
    const rows = (await conn.execute(`SELECT COUNT(*) as total FROM ${table}`)) as { total: string | number }[];
    countsBefore.set(table, Number(rows[0]?.total ?? 0));
  }

  for (const table of tableOrder) {
    const rows = data[table] ?? [];
    if (rows.length === 0) {
      console.log(`⏭️  ${table}: no data`);
      continue;
    }

    const columns = Object.keys(rows[0]);
    const placeholders = columns.map(() => '?').join(', ');
    const columnList = columns.join(', ');

    let inserted = 0;
    for (const row of rows) {
      const values = columns.map((col) => row[col] ?? null);
      try {
        await conn.execute(`INSERT IGNORE INTO ${table} (${columnList}) VALUES (${placeholders})`, values);
        inserted++;
      } catch (err) {
        console.error(`Error inserting into ${table}:`, err);
        throw err;
      }
    }

    console.log(`✅ ${table}: ${inserted} rows migrated`);
  }

  console.log('\nRecord summary:');
  for (const table of tableOrder) {
    const rows = (await conn.execute(`SELECT COUNT(*) as total FROM ${table}`)) as { total: string | number }[];
    const after = Number(rows[0]?.total ?? 0);
    const before = countsBefore.get(table) ?? 0;
    console.log(`  ${table}: ${before} → ${after}`);
  }

  console.log('\n🚀 Migration completed. Verify data before deleting D1.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Error in D1 → TiDB migration:', err);
  process.exit(1);
});
