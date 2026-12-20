#!/usr/bin/env node
import { connect } from '@tidbcloud/serverless';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

async function loadDatabaseUrl() {
  try {
    const content = await readFile(resolve('.dev.vars'), 'utf8');
    const match = content.match(/^DATABASE_URL=(.+)$/m);
    if (match) return match[1].trim();
  } catch {}
  return process.env.DATABASE_URL;
}

const url = await loadDatabaseUrl();
if (!url) {
  console.error('DATABASE_URL no encontrada');
  process.exit(1);
}
const conn = connect({ url });
const namespaces = ['__embedding_test__', '__benchmark__'];
for (const ns of namespaces) {
  await conn.execute('DELETE FROM memories WHERE namespace = ?', [ns]);
  console.log(`Deleted memories from ${ns}`);
}
