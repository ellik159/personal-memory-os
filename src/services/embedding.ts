import { AppEnv, Memory } from '../types';

const DEFAULT_MODEL = '@cf/baai/bge-m3';
const DEFAULT_DIMENSIONS = 1024;
const MAX_SEMANTIC_TEXT_LENGTH = 2000;

export class EmbeddingService {
  constructor(private readonly env: AppEnv) {}

  isEnabled(): boolean {
    return this.env.AI !== undefined && this.env.EMBEDDINGS_ENABLED === 'true';
  }

  model(): string {
    return this.env.EMBEDDINGS_MODEL ?? DEFAULT_MODEL;
  }

  dimensions(): number {
    const parsed = parseInt(this.env.EMBEDDINGS_DIMENSIONS ?? String(DEFAULT_DIMENSIONS), 10);
    return Number.isNaN(parsed) ? DEFAULT_DIMENSIONS : parsed;
  }

  shouldIndex(memory: Memory): boolean {
    return memory.sensitivityLevel === 'low' && memory.status === 'active';
  }

  shouldIndexQuery(_query: string): boolean {
    return this.isEnabled();
  }

  async indexMemory(memory: Memory, repo?: { createEmbeddingJob: (memoryId: string) => Promise<void> }): Promise<{ fingerprint: string; embedding: number[] } | null> {
    if (!this.isEnabled() || !this.shouldIndex(memory)) return null;
    try {
      const text = semanticText(memory);
      const embedding = await this.generateEmbedding(text);
      if (!embedding) return null;
      const fingerprint = await sha256Fingerprint(text);
      return { fingerprint, embedding };
    } catch {
      if (repo) {
        try {
          await repo.createEmbeddingJob(memory.id);
        } catch {
          // ignore job creation failures
        }
      }
      return null;
    }
  }

  async generateEmbedding(text: string): Promise<number[] | null> {
    if (!this.env.AI) return null;
    const trimmed = text.slice(0, MAX_SEMANTIC_TEXT_LENGTH);
    const response = (await this.env.AI.run(this.model(), { text: [trimmed] })) as
      | { data?: number[][]; shape?: number[] }
      | undefined;
    const embedding = response?.data?.[0];
    if (!embedding || embedding.length === 0) return null;
    return embedding;
  }

  async fingerprint(text: string): Promise<string> {
    return sha256Fingerprint(text);
  }
}

export function semanticText(memory: Memory): string {
  const parts = [
    `Título: ${memory.title}`,
    `Categoría: ${memory.category}`,
    `Subcategoría: ${memory.subcategory}`,
  ];
  if (memory.tags.length > 0) {
    parts.push(`Etiquetas: ${memory.tags.join(', ')}`);
  }
  if (memory.sensitivityLevel === 'low') {
    const contentText =
      typeof memory.content === 'string' ? memory.content : JSON.stringify(memory.content);
    parts.push(`Contenido: ${contentText.slice(0, MAX_SEMANTIC_TEXT_LENGTH)}`);
  }
  return parts.join('\n');
}

export function semanticTextForQuery(query: string): string {
  return query.trim();
}

async function sha256Fingerprint(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

function base64UrlEncode(buffer: Uint8Array): string {
  let binary = '';
  for (const byte of buffer) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
