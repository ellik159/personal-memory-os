#!/usr/bin/env node
// Migra datos exportados de Cloudflare D1 a TiDB Cloud preservando el cifrado.
// 1. Exporta D1: npx wrangler d1 export personal-memory-db --remote --output d1_export.sql
// 2. Convierte el SQL a JSON (o usa una exportación JSON existente) en d1_export.json.
// 3. Ejecuta: DATABASE_URL=mysql://... node scripts/migrate_d1_to_tidb.js
// No elimina la base de datos D1 original; es idempotente mediante INSERT IGNORE.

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
  throw new Error('DATABASE_URL no encontrada. Configúrala como variable de entorno o en .dev.vars');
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
      console.log(`⏭️  ${table}: sin datos`);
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
        console.error(`Error insertando en ${table}:`, err);
        throw err;
      }
    }

    console.log(`✅ ${table}: ${inserted} filas migradas`);
  }

  console.log('\nResumen de registros:');
  for (const table of tableOrder) {
    const rows = (await conn.execute(`SELECT COUNT(*) as total FROM ${table}`)) as { total: string | number }[];
    const after = Number(rows[0]?.total ?? 0);
    const before = countsBefore.get(table) ?? 0;
    console.log(`  ${table}: ${before} → ${after}`);
  }

  console.log('\n🚀 Migración completada. Verifica los datos antes de eliminar D1.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Error en migración D1 → TiDB:', err);
  process.exit(1);
});
