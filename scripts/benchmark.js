#!/usr/bin/env node
// Synthetic benchmark against TiDB Cloud.
// Usage: DATABASE_URL=... node scripts/benchmark.js --count 100 --cleanup
// Warning: uses RU from your free quota; start with small counts and an isolated namespace.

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
  throw new Error('DATABASE_URL not found');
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
    console.log(`🧹 Cleaned previous memories in namespace ${NAMESPACE}`);
  }

  console.log(`⏱️ Inserting ${count} synthetic memories...`);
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
        `Title ${i}`,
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
  console.log(`✅ Inserted in ${insertMs.toFixed(1)} ms (${(insertMs / count).toFixed(2)} ms/memory)`);

  console.log('🔍 Measuring structural search + pagination...');
  const searchStart = performance.now();
  await conn.execute(
    'SELECT * FROM memories WHERE namespace = ? AND status = ? ORDER BY updated_at DESC LIMIT 50 OFFSET 0',
    [NAMESPACE, 'active'],
  );
  const searchMs = performance.now() - searchStart;
  console.log(`✅ Search in ${searchMs.toFixed(2)} ms`);

  console.log('📊 Counting total...');
  const countStart = performance.now();
  const totalRows = await conn.execute('SELECT COUNT(*) as total FROM memories WHERE namespace = ?', [NAMESPACE]);
  const countMs = performance.now() - countStart;
  console.log(`✅ Total: ${totalRows[0]?.total} (${countMs.toFixed(2)} ms)`);

  if (cleanup) {
    await conn.execute('DELETE FROM memories WHERE namespace = ?', [NAMESPACE]);
    console.log('🧹 Benchmark data deleted');
  } else {
    console.log(`ℹ️ Data kept in namespace ${NAMESPACE}; use --cleanup to delete it`);
  }
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
