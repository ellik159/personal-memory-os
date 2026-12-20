import { describe, it, expect } from 'vitest';
import { EmbeddingService, semanticText } from '../../src/services/embedding';
import { AppEnv, Memory } from '../../src/types';

function makeMemory(overrides: Partial<Memory> = {}): Memory {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    namespace: 'test',
    category: 'preferences',
    subcategory: 'food',
    logicalKey: 'favorite',
    title: 'Favorite food',
    content: { dishes: ['pizza', 'pasta'] },
    tags: ['food', 'italian'],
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

describe('EmbeddingService', () => {
  it('is disabled when EMBEDDINGS_ENABLED is not true', () => {
    const env = { EMBEDDINGS_ENABLED: 'false' } as unknown as AppEnv;
    const service = new EmbeddingService(env);
    expect(service.isEnabled()).toBe(false);
  });

  it('only indexes low-sensitivity active memories', () => {
    const env = { EMBEDDINGS_ENABLED: 'true' } as unknown as AppEnv;
    const service = new EmbeddingService(env);
    expect(service.shouldIndex(makeMemory())).toBe(true);
    expect(service.shouldIndex(makeMemory({ sensitivityLevel: 'high' }))).toBe(false);
    expect(service.shouldIndex(makeMemory({ status: 'forgotten' }))).toBe(false);
  });

  it('excludes sensitive content from semantic text', () => {
    const low = semanticText(makeMemory({ content: { secret: 'visible' } }));
    expect(low).toContain('visible');

    const high = semanticText(makeMemory({ sensitivityLevel: 'high', content: { secret: 'hidden' } }));
    expect(high).not.toContain('hidden');
    expect(high).toContain('Título: Favorite food');
  });
});
