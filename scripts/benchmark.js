#!/usr/bin/env node
// Benchmark sintético contra TiDB Cloud.
// Uso: DATABASE_URL=... node scripts/benchmark.js --count 100 --cleanup
// Aviso: usa RU de tu cuota gratuita; comienza con recuentos pequeños y un namespace aislado.

import { connect } from '@tidbcloud/serverless';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const NAMESPACE = '__benchmark__';

async function loadDatabaseUrl() {
  const fromEnv = process.env.DATABASE_URL;
  if (fromEnv) return fromEnv;
  try {
    const content = await readFile(resolve('.dev.vars'), 'utf8');
    const match = content.match(/^DATABASE_URL=(.+)$/m);
    if (match) return match[1].trim();
  } catch {}
  throw new Error('DATABASE_URL no encontrada');
}

function parseArgs() {
  const args = process.argv.slice(2);
  const countIdx = args.indexOf('--count');
  const count = countIdx >= 0 ? parseInt(args[countIdx + 1] ?? '100', 10) : 100;
  const cleanup = args.includes('--cleanup');
  return { count, cleanup };
}

function randomCategory() {
  const categories = ['preferences', 'career', 'health', 'inventory', 'projects', 'travel', 'technology'];
  return categories[Math.floor(Math.random() * categories.length)];
}

async function main() {
  const { count, cleanup } = parseArgs();
  const databaseUrl = await loadDatabaseUrl();
  const conn = connect({ url: databaseUrl });

  if (cleanup) {
    await conn.execute('DELETE FROM memories WHERE namespace = ?', [NAMESPACE]);
    console.log(`🧹 Limpiadas memorias previas de namespace ${NAMESPACE}`);
  }

  console.log(`⏱️ Insertando ${count} memorias sintéticas...`);
  const insertStart = performance.now();
  for (let i = 0; i < count; i++) {
    const id = crypto.randomUUID();
    const category = randomCategory();
    await conn.execute(
      `INSERT INTO memories (
        id, namespace, category, subcategory, logical_key,
        title_plain, title_cipher, title_nonce, title_aad, title_key_version,
        content_cipher, content_nonce, content_aad, content_key_version,
        tags, source, sensitivity_level, confidence_level, valid_until, status, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        NAMESPACE,
        category,
        'benchmark',
        `key-${i}`,
        `Título ${i}`,
        null,
        null,
        null,
        null,
        'cipher-placeholder',
        'nonce',
        'aad',
        'v1',
        JSON.stringify(['benchmark']),
        'benchmark',
        'low',
        1,
        null,
        'active',
        1,
        new Date().toISOString(),
        new Date().toISOString(),
      ],
    );
  }
  const insertMs = performance.now() - insertStart;
  console.log(`✅ Insertadas en ${insertMs.toFixed(1)} ms (${(insertMs / count).toFixed(2)} ms/memoria)`);

  console.log('🔍 Midiendo búsqueda estructural + paginación...');
  const searchStart = performance.now();
  await conn.execute(
    'SELECT * FROM memories WHERE namespace = ? AND status = ? ORDER BY updated_at DESC LIMIT 50 OFFSET 0',
    [NAMESPACE, 'active'],
  );
  const searchMs = performance.now() - searchStart;
  console.log(`✅ Búsqueda en ${searchMs.toFixed(2)} ms`);

  console.log('📊 Contando total...');
  const countStart = performance.now();
  const totalRows = await conn.execute('SELECT COUNT(*) as total FROM memories WHERE namespace = ?', [NAMESPACE]);
  const countMs = performance.now() - countStart;
  console.log(`✅ Total: ${totalRows[0]?.total} (${countMs.toFixed(2)} ms)`);

  if (cleanup) {
    await conn.execute('DELETE FROM memories WHERE namespace = ?', [NAMESPACE]);
    console.log('🧹 Datos de benchmark eliminados');
  } else {
    console.log(`ℹ️ Datos conservados en namespace ${NAMESPACE}; usa --cleanup para borrarlos`);
  }
}

main().catch((err) => {
  console.error('Benchmark fallido:', err);
  process.exit(1);
});
