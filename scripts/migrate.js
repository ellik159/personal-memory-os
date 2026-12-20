#!/usr/bin/env node
// Aplica migraciones SQL versionadas contra TiDB Cloud usando DATABASE_URL.
// Uso: DATABASE_URL=mysql://... node scripts/migrate.js

import { connect } from '@tidbcloud/serverless';
import { readFile, readdir } from 'node:fs/promises';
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
  throw new Error('DATABASE_URL no encontrada. Configúrala como variable de entorno o en .dev.vars');
}

function splitStatements(sql) {
  return sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--') && line.trim().length > 0)
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((s) => `${s};`);
}

async function ensureMigrationsTable(conn) {
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(64) PRIMARY KEY,
      applied_at VARCHAR(32) NOT NULL
    )
  `);
}

async function appliedMigrations(conn) {
  const rows = await conn.execute('SELECT version FROM schema_migrations ORDER BY version');
  return new Set((rows ?? []).map((r) => r.version));
}

async function main() {
  const databaseUrl = await loadDatabaseUrl();
  const conn = connect({ url: databaseUrl });

  await ensureMigrationsTable(conn);
  const applied = await appliedMigrations(conn);

  const migrationsDir = resolve(__dirname, '..', 'migrations');
  const files = (await readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (applied.has(version)) {
      console.log(`⏭️  ${file} ya aplicada`);
      continue;
    }

    const sql = await readFile(resolve(migrationsDir, file), 'utf8');
    const statements = splitStatements(sql);

    console.log(`🔄 Aplicando ${file} (${statements.length} sentencias)`);
    for (const stmt of statements) {
      await conn.execute(stmt);
    }

    await conn.execute('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [
      version,
      new Date().toISOString(),
    ]);
    console.log(`✅ ${file} aplicada`);
  }

  console.log('🚀 Migraciones completadas');
  process.exit(0);
}

main().catch((err) => {
  console.error('Error aplicando migraciones:', err);
  process.exit(1);
});
