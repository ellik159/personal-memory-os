import { describe, it, expect } from 'vitest';
import { SearchService } from '../../src/services/search';
import { IMemoryRepository } from '../../src/repositories/types';
import { Memory } from '../../src/types';

function makeMemory(overrides: Partial<Memory> & Pick<Memory, 'id' | 'logicalKey' | 'category'>): Memory {
  return {
    namespace: 'test',
    subcategory: 'default',
    title: 'Memory',
    content: 'content',
    tags: [],
    source: 'test',
    sensitivityLevel: 'low',
    confidenceLevel: 1,
    validUntil: null,
    status: 'active',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    relationships: [],
    ...overrides,
  };
}

class FakeRepository implements IMemoryRepository {
  memories: Memory[] = [];
  relationships = new Map<string, string[]>();

  createMemory(): Promise<Memory> {
    throw new Error('not implemented');
  }
  getMemoryById(id: string): Promise<Memory | null> {
    return Promise.resolve(this.memories.find((m) => m.id === id) ?? null);
  }
  getMemoryByKey(): Promise<Memory | null> {
    return Promise.resolve(null);
  }
  getMemoriesByIds(ids: string[]): Promise<Memory[]> {
    return Promise.resolve(this.memories.filter((m) => ids.includes(m.id)));
  }
  searchMemories(input: { query?: string; limit: number }): Promise<{ items: Memory[]; total: number }> {
    let items = this.memories.filter((m) => m.status === 'active');
    const query = input.query;
    if (query) {
      const q = query.toLowerCase();
      items = items.filter(
        (m) =>
          m.logicalKey.toLowerCase().includes(q) ||
          m.title.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          m.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }
    return Promise.resolve({ items: items.slice(0, input.limit), total: items.length });
  }
  updateMemory(): Promise<Memory> {
    throw new Error('not implemented');
  }
  deleteMemory(): Promise<void> {
    return Promise.resolve();
  }
  listVersions(): Promise<[]> {
    return Promise.resolve([]);
  }
  addRelationship(sourceId: string, targetId: string): Promise<void> {
    const list = this.relationships.get(sourceId) ?? [];
    list.push(targetId);
    this.relationships.set(sourceId, list);
    return Promise.resolve();
  }
  removeRelationship(): Promise<void> {
    return Promise.resolve();
  }
  getRelationships(memoryId: string): Promise<string[]> {
    return Promise.resolve(this.relationships.get(memoryId) ?? []);
  }
  getRelationshipsForMemoryIds(ids: string[]): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    for (const id of ids) {
      map.set(id, this.relationships.get(id) ?? []);
    }
    return Promise.resolve(map);
  }
  createClient(): Promise<never> {
    throw new Error('not implemented');
  }
  getClient(): Promise<null> {
    return Promise.resolve(null);
  }
  getClientWithSecret(): Promise<null> {
    return Promise.resolve(null);
  }
  listClients(): Promise<[]> {
    return Promise.resolve([]);
  }
  revokeClient(): Promise<void> {
    return Promise.resolve();
  }
  updateClientOAuth(): Promise<void> {
    return Promise.resolve();
  }
  logAudit(): Promise<void> {
    return Promise.resolve();
  }
  listAuditLogs(): Promise<[]> {
    return Promise.resolve([]);
  }
  purgeAuditLogs(): Promise<number> {
    return Promise.resolve(0);
  }
  saveEmbedding(): Promise<void> {
    return Promise.resolve();
  }
  invalidateEmbeddings(): Promise<void> {
    return Promise.resolve();
  }
  findSimilarEmbeddings(): Promise<[]> {
    return Promise.resolve([]);
  }
  createEmbeddingJob(): Promise<void> {
    return Promise.resolve();
  }
  getPendingEmbeddingJobs(): Promise<[]> {
    return Promise.resolve([]);
  }
  updateEmbeddingJobStatus(): Promise<void> {
    return Promise.resolve();
  }
}

describe('SearchService', () => {
  it('returns relevant memories within token budget', async () => {
    const repo = new FakeRepository();
    repo.memories = [
      makeMemory({ id: '1', logicalKey: 'favorite-color', category: 'preferences', title: 'Favorite color', content: 'blue' }),
      makeMemory({ id: '2', logicalKey: 'weight', category: 'health', title: 'Weight', content: '70kg' }),
      makeMemory({ id: '3', logicalKey: 'car', category: 'inventory', title: 'Car', content: 'Toyota' }),
    ];

    const service = new SearchService(repo);
    const output = await service.searchContext(
      { query: 'favorite color', maxTokens: 1000 },
      'critical',
    );

    expect(output.selected.length).toBeGreaterThan(0);
    expect(output.selected[0].logicalKey).toBe('favorite-color');
    expect(output.totalTokens).toBeLessThanOrEqual(1000);
  });

  it('expands related memories', async () => {
    const repo = new FakeRepository();
    repo.memories = [
      makeMemory({ id: '1', logicalKey: 'project-alpha', category: 'projects', title: 'Project Alpha' }),
      makeMemory({ id: '2', logicalKey: 'decision-alpha', category: 'decisions', title: 'Decision for Alpha' }),
    ];
    repo.relationships.set('1', ['2']);

    const service = new SearchService(repo);
    const output = await service.searchContext(
      { query: 'project alpha', maxTokens: 2000 },
      'critical',
    );

    const ids = output.selected.map((m) => m.id);
    expect(ids).toContain('2');
  });

  it('filters by sensitivity', async () => {
    const repo = new FakeRepository();
    repo.memories = [
      makeMemory({ id: '1', logicalKey: 'public', category: 'preferences', title: 'Public', sensitivityLevel: 'low' }),
      makeMemory({ id: '2', logicalKey: 'secret', category: 'preferences', title: 'Secret', sensitivityLevel: 'critical' }),
    ];

    const service = new SearchService(repo);
    const output = await service.searchContext(
      { query: 'public', maxTokens: 2000 },
      'medium',
    );

    const ids = output.selected.map((m) => m.id);
    expect(ids).toContain('1');
    expect(ids).not.toContain('2');
  });
});
