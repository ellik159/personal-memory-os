#!/usr/bin/env node
// Prueba controlada de embeddings: crea memorias de distintos tamaños, mide latencia
// y verifica recuperación semántica. Limpia al final.
// Uso: node scripts/embedding-benchmark.js

import { connect } from '@tidbcloud/serverless';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const BASE_URL = 'https://personal-memory-os.saltonube99.workers.dev';
const NAMESPACE = '__embedding_test__';

async function loadToken() {
  try {
    return (await readFile('/tmp/admin_token.txt', 'utf8')).trim();
  } catch {
    throw new Error('No se encontró /tmp/admin_token.txt. Genera un token de admin primero.');
  }
}

async function loadDatabaseUrl() {
  try {
    const content = await readFile(resolve('.dev.vars'), 'utf8');
    const match = content.match(/^DATABASE_URL=(.+)$/m);
    if (match) return match[1].trim();
  } catch {}
  const fromEnv = process.env.DATABASE_URL;
  if (fromEnv) return fromEnv;
  throw new Error('DATABASE_URL no encontrada');
}

function makeText(length) {
  const base = 'Esta es una prueba de embedding para Personal Memory OS. ';
  const repeated = base.repeat(Math.ceil(length / base.length));
  return repeated.slice(0, length);
}

async function createMemory(token, sizeLabel, textLength, index) {
  const start = performance.now();
  const res = await fetch(`${BASE_URL}/api/v1/memories`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      namespace: NAMESPACE,
      category: 'benchmark',
      subcategory: sizeLabel,
      logicalKey: `embedding-test-${sizeLabel}-${index}`,
      title: `Prueba ${sizeLabel} ${index}`,
      content: { summary: makeText(textLength), length: textLength },
      tags: ['embedding-test', sizeLabel],
      source: 'embedding-benchmark',
      sensitivityLevel: 'low',
      confidenceLevel: 1,
    }),
  });
  const duration = performance.now() - start;
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Error creando ${sizeLabel}-${index}: ${res.status} ${body}`);
  }
  const data = await res.json();
  return { memory: data.memory, duration };
}

async function searchSemantic(token, query) {
  const start = performance.now();
  const res = await fetch(`${BASE_URL}/api/v1/context`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, namespace: NAMESPACE, maxTokens: 4000 }),
  });
  const duration = performance.now() - start;
  if (!res.ok) throw new Error(`Error context: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return { data, duration };
}

async function deleteMemory(token, id) {
  const res = await fetch(`${BASE_URL}/api/v1/memories/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Error borrando ${id}: ${res.status}`);
}

async function countEmbeddings(databaseUrl) {
  const conn = connect({ url: databaseUrl });
  const rows = await conn.execute(
    `SELECT COUNT(*) as total FROM memory_embeddings e
     JOIN memories m ON m.id = e.memory_id
     WHERE m.namespace = ? AND e.is_current = TRUE`,
    [NAMESPACE],
  );
  return Number(rows[0]?.total ?? 0);
}

async function main() {
  const token = await loadToken();
  const databaseUrl = await loadDatabaseUrl();

  const sizes = [
    { label: 'small', length: 50, count: 10 },
    { label: 'medium', length: 500, count: 10 },
    { label: 'large', length: 2000, count: 5 },
    { label: 'xlarge', length: 5000, count: 2 },
  ];

  console.log('🚀 Iniciando prueba de embeddings...');
  const created = [];
  const timings = [];

  for (const size of sizes) {
    const sizeTimings = [];
    for (let i = 0; i < size.count; i++) {
      const { memory, duration } = await createMemory(token, size.label, size.length, i);
      created.push(memory.id);
      sizeTimings.push(duration);
      console.log(`  ✅ ${size.label}-${i}: ${duration.toFixed(1)} ms (${size.length} chars)`);
    }
    const avg = sizeTimings.reduce((a, b) => a + b, 0) / sizeTimings.length;
    timings.push({ size: size.label, avg, min: Math.min(...sizeTimings), max: Math.max(...sizeTimings) });
  }

  console.log('\n📊 Latencias de creación (incluye embedding):');
  for (const t of timings) {
    console.log(`  ${t.size}: avg ${t.avg.toFixed(1)} ms | min ${t.min.toFixed(1)} ms | max ${t.max.toFixed(1)} ms`);
  }

  // Esperar un poco por si hay latencia de propagación de KV/BD
  console.log('\n⏳ Esperando 3 segundos para consistencia...');
  await new Promise((r) => setTimeout(r, 3000));

  const totalEmbeddings = await countEmbeddings(databaseUrl);
  console.log(`\n🔢 Embeddings generados en BD: ${totalEmbeddings} / ${created.length}`);

  console.log('\n🔍 Probando recuperación semántica...');
  const query = 'prueba de embedding para Personal Memory';
  const { data, duration } = await searchSemantic(token, query);
  console.log(`  Context query: "${query}"`);
  console.log(`  Duración: ${duration.toFixed(1)} ms`);
  console.log(`  Candidatos: ${data.totalCandidates}`);
  console.log(`  Seleccionadas: ${data.memories.length}`);
  console.log(`  IDs recuperados: ${data.memories.map((m) => m.id).join(', ')}`);

  console.log('\n🧹 Limpiando memorias de prueba...');
  for (const id of created) {
    await deleteMemory(token, id);
  }
  console.log('✅ Limpieza completada');
}

main().catch((err) => {
  console.error('❌ Prueba fallida:', err);
  process.exit(1);
});
