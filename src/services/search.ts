import { IMemoryRepository } from '../repositories/types';
import { ContextQueryInput, Memory, SearchMemoryInput, SensitivityLevel } from '../types';
import { EmbeddingService, semanticTextForQuery } from './embedding';

const CHARS_PER_TOKEN = 4;
const RRF_K = 60;

export type SearchResult = {
  memory: Memory;
  score: number;
  rankSources: ('structural' | 'lexical' | 'relational' | 'semantic')[];
};

export type ContextSearchOutput = {
  results: SearchResult[];
  selected: Memory[];
  totalTokens: number;
  totalCandidates: number;
  structuralCount: number;
  relationalCount: number;
  semanticCount: number;
};

export class SearchService {
  constructor(
    private readonly repo: IMemoryRepository,
    private readonly embeddingService?: EmbeddingService,
  ) {}

  async searchContext(
    input: ContextQueryInput,
    maxSensitivity: SensitivityLevel,
    options: {
      maxCandidates?: number;
      maxRelationalExpansion?: number;
      maxResults?: number;
      maxTokens?: number;
    } = {},
  ): Promise<ContextSearchOutput> {
    const maxCandidates = options.maxCandidates ?? 50;
    const maxRelationalExpansion = options.maxRelationalExpansion ?? 20;
    const maxResults = options.maxResults ?? 20;
    const maxTokens = options.maxTokens ?? input.maxTokens ?? 4000;

    const normalizedQuery = input.query.trim().toLowerCase();
    const keywords = normalizedQuery.split(/\s+/).filter((w) => w.length > 2);

    const structuralSearchInput: SearchMemoryInput = {
      namespace: input.namespace,
      categories: input.categories,
      tags: input.tags,
      sensitivityLevel: input.sensitivityLevel,
      status: 'active',
      query: input.query,
      limit: maxCandidates,
      offset: 0,
    };

    const { items: structuralItems } = await this.repo.searchMemories(structuralSearchInput);

    const allowedStructural = structuralItems.filter(
      (m) => this.sensitivityRank(m.sensitivityLevel) <= this.sensitivityRank(maxSensitivity),
    );

    const candidateMap = new Map<string, Memory>();
    for (const memory of allowedStructural) {
      candidateMap.set(memory.id, memory);
    }

    let relationalItems: Memory[] = [];
    if (allowedStructural.length > 0) {
      relationalItems = await this.expandRelationships(
        allowedStructural,
        maxRelationalExpansion,
        input.namespace,
        maxSensitivity,
      );
      for (const memory of relationalItems) {
        candidateMap.set(memory.id, memory);
      }
    }

    let semanticItems: Memory[] = [];
    if (this.embeddingService?.shouldIndexQuery(input.query)) {
      semanticItems = await this.expandSemantic(
        input.query,
        input.namespace,
        maxSensitivity,
        20,
      );
      for (const memory of semanticItems) {
        candidateMap.set(memory.id, memory);
      }
    }

    const scored = this.rankCandidates(
      Array.from(candidateMap.values()),
      allowedStructural,
      relationalItems,
      semanticItems,
      keywords,
      normalizedQuery,
      input.categories ?? [],
    );

    const topResults = scored.slice(0, maxResults);
    const { selected, totalTokens } = this.selectWithinTokenBudget(topResults, maxTokens);

    return {
      results: topResults,
      selected,
      totalTokens,
      totalCandidates: candidateMap.size,
      structuralCount: allowedStructural.length,
      relationalCount: relationalItems.length,
      semanticCount: semanticItems.length,
    };
  }

  private async expandRelationships(
    sources: Memory[],
    maxTotal: number,
    namespace: string | undefined,
    maxSensitivity: SensitivityLevel,
  ): Promise<Memory[]> {
    const sourceIds = sources.map((m) => m.id);
    const relationships = await this.repo.getRelationshipsForMemoryIds(sourceIds);

    const neighborIds = new Set<string>();
    let remaining = maxTotal;
    for (const [, targets] of relationships) {
      const take = Math.min(3, remaining, targets.length);
      for (let i = 0; i < take; i++) {
        neighborIds.add(targets[i]);
      }
      remaining -= take;
      if (remaining <= 0) break;
    }

    if (neighborIds.size === 0) return [];

    const neighbors = await this.repo.getMemoriesByIds(Array.from(neighborIds));
    return neighbors.filter((m) => this.isVisible(m, namespace, maxSensitivity));
  }

  private async expandSemantic(
    query: string,
    namespace: string | undefined,
    maxSensitivity: SensitivityLevel,
    limit: number,
  ): Promise<Memory[]> {
    if (!this.embeddingService) return [];
    const queryText = semanticTextForQuery(query);
    const queryEmbedding = await this.embeddingService.generateEmbedding(queryText);
    if (!queryEmbedding) return [];

    const similar = await this.repo.findSimilarEmbeddings(queryEmbedding, limit, { namespace });
    if (similar.length === 0) return [];

    const memories = await this.repo.getMemoriesByIds(similar.map((s) => s.memoryId));
    return memories.filter((m) => this.isVisible(m, namespace, maxSensitivity));
  }

  private isVisible(memory: Memory, namespace: string | undefined, maxSensitivity: SensitivityLevel): boolean {
    if (memory.status !== 'active') return false;
    if (this.sensitivityRank(memory.sensitivityLevel) > this.sensitivityRank(maxSensitivity)) return false;
    if (namespace && memory.namespace !== namespace) return false;
    return true;
  }

  private rankCandidates(
    candidates: Memory[],
    structuralItems: Memory[],
    relationalItems: Memory[],
    semanticItems: Memory[],
    keywords: string[],
    normalizedQuery: string,
    categories: string[],
  ): SearchResult[] {
    const structuralRank = new Map<string, number>();
    structuralItems.forEach((m, idx) => structuralRank.set(m.id, idx + 1));

    const relationalRank = new Map<string, number>();
    relationalItems.forEach((m, idx) => relationalRank.set(m.id, idx + 1));

    const semanticRank = new Map<string, number>();
    semanticItems.forEach((m, idx) => semanticRank.set(m.id, idx + 1));

    const lexicalScores = candidates.map((memory) => ({
      memory,
      score: this.lexicalScore(memory, keywords, normalizedQuery, categories),
    }));
    lexicalScores.sort((a, b) => b.score - a.score);
    const lexicalRank = new Map<string, number>();
    lexicalScores.forEach((item, idx) => lexicalRank.set(item.memory.id, idx + 1));

    const results: SearchResult[] = candidates.map((memory) => {
      let score = 0;
      const rankSources: SearchResult['rankSources'] = [];

      const structuralR = structuralRank.get(memory.id);
      if (structuralR) {
        score += 1 / (RRF_K + structuralR);
        rankSources.push('structural');
      }

      const relationalR = relationalRank.get(memory.id);
      if (relationalR) {
        score += 1 / (RRF_K + relationalR) * 0.8;
        rankSources.push('relational');
      }

      const semanticR = semanticRank.get(memory.id);
      if (semanticR) {
        score += 1 / (RRF_K + semanticR);
        rankSources.push('semantic');
      }

      const lexicalR = lexicalRank.get(memory.id);
      if (lexicalR && lexicalScores.find((s) => s.memory.id === memory.id)!.score > 0) {
        score += 1 / (RRF_K + lexicalR) * 1.2;
        rankSources.push('lexical');
      }

      return { memory, score, rankSources };
    });

    results.sort((a, b) => b.score - a.score);
    return results;
  }

  private lexicalScore(memory: Memory, keywords: string[], normalizedQuery: string, categories: string[]): number {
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

    if (memory.logicalKey.toLowerCase().includes(normalizedQuery)) score += 3;
    if (categories.length > 0 && categories.includes(memory.category)) score += 2;
    if (memory.tags.some((t) => normalizedQuery.includes(t.toLowerCase()))) score += 2;

    return score;
  }

  private selectWithinTokenBudget(results: SearchResult[], maxTokens: number): { selected: Memory[]; totalTokens: number } {
    const maxChars = maxTokens * CHARS_PER_TOKEN;
    let usedChars = 0;
    const selected: Memory[] = [];

    for (const { memory } of results) {
      const memoryText = this.memoryText(memory);
      if (usedChars + memoryText.length > maxChars && selected.length > 0) break;
      selected.push(memory);
      usedChars += memoryText.length;
    }

    return { selected, totalTokens: Math.ceil(usedChars / CHARS_PER_TOKEN) };
  }

  private memoryText(memory: Memory): string {
    const content = typeof memory.content === 'string' ? memory.content : JSON.stringify(memory.content);
    return `${memory.title}\n${memory.category}/${memory.subcategory}\n${content}\n`;
  }

  private sensitivityRank(level: SensitivityLevel): number {
    return { low: 0, medium: 1, high: 2, critical: 3 }[level];
  }
}
