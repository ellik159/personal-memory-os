import { IMemoryRepository } from '../repositories/types';
import { ContextQueryInput, Memory, SensitivityLevel } from '../types';
import { EmbeddingService } from './embedding';
import { SearchService } from './search';

export class ContextService {
  constructor(
    private readonly repo: IMemoryRepository,
    private readonly actor: string,
    private readonly clientId: string | null,
    private readonly embeddingService?: EmbeddingService,
  ) {}

  async getContext(
    input: ContextQueryInput,
    maxSensitivity: SensitivityLevel,
  ): Promise<{ memories: Memory[]; totalTokens: number; totalCandidates: number }> {
    const search = new SearchService(this.repo, this.embeddingService);
    const output = await search.searchContext(input, maxSensitivity, {
      maxCandidates: 50,
      maxRelationalExpansion: 20,
      maxResults: 20,
      maxTokens: input.maxTokens,
    });

    await this.repo.logAudit('memory:context', this.actor, this.clientId, null, {
      query: input.query,
      selected: output.selected.length,
      candidates: output.totalCandidates,
      structural: output.structuralCount,
      relational: output.relationalCount,
    });

    return {
      memories: output.selected,
      totalTokens: output.totalTokens,
      totalCandidates: output.totalCandidates,
    };
  }
}
