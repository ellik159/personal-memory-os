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
try {
  await conn.execute('DROP TABLE IF EXISTS _vector_test');
  await conn.execute('CREATE TABLE _vector_test (id INT PRIMARY KEY, vec VECTOR(4))');
  await conn.execute('INSERT INTO _vector_test VALUES (1, "[1,1,1,1]"), (2, "[2,2,2,2]")');
  const rows = await conn.execute('SELECT id, VEC_COSINE_DISTANCE(vec, "[1,1,1,1]") AS d FROM _vector_test ORDER BY d LIMIT 1');
  console.log('Vector support OK:', rows);
} catch (err) {
  console.error('Vector support error:', err.message || err);
} finally {
  try { await conn.execute('DROP TABLE IF EXISTS _vector_test'); } catch {}
}
