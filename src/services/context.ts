import { MemoryRepository } from '../db';
import { ContextQueryInput, Memory, SensitivityLevel } from '../types';

const CHARS_PER_TOKEN = 4;

export class ContextService {
  constructor(
    private readonly repo: MemoryRepository,
    private readonly actor: string,
    private readonly clientId: string | null,
  ) {}

  async getContext(
    input: ContextQueryInput,
    maxSensitivity: SensitivityLevel,
  ): Promise<{ memories: Memory[]; totalTokens: number; totalCandidates: number }> {
    const keywords = input.query
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2);

    const searchInput = {
      namespace: input.namespace,
      category: undefined,
      subcategory: undefined,
      logicalKey: undefined,
      tags: input.tags,
      sensitivityLevel: undefined,
      status: 'active' as const,
      query: undefined,
      limit: 100,
      offset: 0,
    };

    const { items: candidates } = await this.repo.searchMemories(searchInput);

    const scored = candidates
      .filter((m) => this.sensitivityRank(m.sensitivityLevel) <= this.sensitivityRank(maxSensitivity))
      .map((memory) => ({
        memory,
        score: this.scoreMemory(memory, keywords, input.categories ?? [], input.query),
      }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score);

    const maxChars = input.maxTokens * CHARS_PER_TOKEN;
    let usedChars = 0;
    const selected: Memory[] = [];

    for (const { memory } of scored) {
      const memoryText = this.memoryText(memory);
      if (usedChars + memoryText.length > maxChars && selected.length > 0) break;
      selected.push(memory);
      usedChars += memoryText.length;
    }

    await this.repo.logAudit('memory:context', this.actor, this.clientId, null, {
      query: input.query,
      selected: selected.length,
      candidates: scored.length,
    });

    return {
      memories: selected,
      totalTokens: Math.ceil(usedChars / CHARS_PER_TOKEN),
      totalCandidates: scored.length,
    };
  }

  private scoreMemory(
    memory: Memory,
    keywords: string[],
    categories: string[],
    rawQuery: string,
  ): number {
    let score = 0;
    const haystack = [
      memory.title,
      memory.logicalKey,
      memory.category,
      memory.subcategory,
      ...memory.tags,
      typeof memory.content === 'string' ? memory.content : JSON.stringify(memory.content),
    ]
      .join(' ')
      .toLowerCase();

    for (const kw of keywords) {
      if (haystack.includes(kw)) score += 1;
    }

    if (memory.logicalKey.toLowerCase().includes(rawQuery.toLowerCase())) score += 3;
    if (categories.length > 0 && categories.includes(memory.category)) score += 2;
    if (memory.tags.some((t) => rawQuery.toLowerCase().includes(t.toLowerCase()))) score += 2;

    return score;
  }

  private memoryText(memory: Memory): string {
    const content =
      typeof memory.content === 'string' ? memory.content : JSON.stringify(memory.content);
    return `${memory.title}\n${memory.category}/${memory.subcategory}\n${content}\n`;
  }

  private sensitivityRank(level: SensitivityLevel): number {
    return { low: 0, medium: 1, high: 2, critical: 3 }[level];
  }
}
