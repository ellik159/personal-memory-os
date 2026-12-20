import { IMemoryRepository } from '../repositories/types';
import {
  CreateClientInput,
  CreateMemoryInput,
  Memory,
  SearchMemoryInput,
  UpdateMemoryInput,
} from '../types';
import { EmbeddingService } from './embedding';

export type MemoryChangeEvent = {
  action: 'created' | 'updated' | 'unchanged' | 'contradiction';
  memory: Memory;
  previous?: Memory;
  warning?: string;
};

export class MemoryService {
  constructor(
    private readonly repo: IMemoryRepository,
    private readonly actor: string,
    private readonly clientId: string | null,
    private readonly embeddingService?: EmbeddingService,
  ) {}

  async create(input: CreateMemoryInput & { updateIfExists?: boolean }): Promise<MemoryChangeEvent> {
    const existing = await this.repo.getMemoryByKey(
      input.namespace,
      input.category,
      input.subcategory,
      input.logicalKey,
    );

    if (existing) {
      if (input.updateIfExists) {
        return this.handleUpdate(existing, input);
      }
      return {
        action: 'unchanged',
        memory: existing,
        warning: 'A memory with this key already exists. Use updateIfExists to overwrite.',
      };
    }

    const memory = await this.repo.createMemory(input);
    await this.indexMemory(memory);
    await this.repo.logAudit('memory:create', this.actor, this.clientId, memory.id, {
      namespace: memory.namespace,
      category: memory.category,
      key: memory.logicalKey,
    });
    return { action: 'created', memory };
  }

  async update(
    id: string,
    input: UpdateMemoryInput,
  ): Promise<MemoryChangeEvent> {
    const previous = await this.repo.getMemoryById(id);
    if (!previous) throw new Error('Memory not found');

    if (this.detectContradiction(previous, input)) {
      await this.repo.logAudit('memory:update', this.actor, this.clientId, id, {
        reason: input.updateReason,
        contradiction: true,
      });
      return {
        action: 'contradiction',
        memory: previous,
        previous,
        warning:
          'The update contradicts the existing memory. Please resolve the contradiction explicitly.',
      };
    }

    return this.handleUpdate(previous, input);
  }

  async get(id: string): Promise<Memory | null> {
    const memory = await this.repo.getMemoryById(id);
    if (memory) {
      await this.repo.logAudit('memory:read', this.actor, this.clientId, memory.id, {
        action: 'get_by_id',
      });
    }
    return memory;
  }

  async getByKey(
    namespace: string,
    category: string,
    subcategory: string,
    logicalKey: string,
  ): Promise<Memory | null> {
    const memory = await this.repo.getMemoryByKey(namespace, category, subcategory, logicalKey);
    if (memory) {
      await this.repo.logAudit('memory:read', this.actor, this.clientId, memory.id, {
        action: 'get_by_key',
      });
    }
    return memory;
  }

  async search(input: SearchMemoryInput): Promise<{ items: Memory[]; total: number }> {
    const result = await this.repo.searchMemories(input);
    await this.repo.logAudit('memory:search', this.actor, this.clientId, null, {
      filters: Object.keys(input),
      total: result.total,
    });
    return result;
  }

  async forget(id: string): Promise<void> {
    await this.repo.updateMemory(
      id,
      { status: 'forgotten', updateReason: 'User requested forget' },
      this.actor,
    );
    await this.repo.invalidateEmbeddings(id);
    await this.repo.logAudit('memory:delete', this.actor, this.clientId, id, {
      action: 'forget',
    });
  }

  async addRelationship(sourceId: string, targetId: string, type = 'related'): Promise<void> {
    await this.repo.addRelationship(sourceId, targetId, type);
    await this.repo.logAudit('memory:update', this.actor, this.clientId, sourceId, {
      action: 'add_relationship',
      targetId,
      type,
    });
  }

  async getHistory(id: string) {
    return this.repo.listVersions(id);
  }

  async createClient(input: CreateClientInput) {
    const client = await this.repo.createClient(input);
    await this.repo.logAudit('client:create', this.actor, this.clientId, null, {
      clientId: client.id,
      name: client.name,
      scopes: client.scopes,
    });
    return client;
  }

  async listClients() {
    return this.repo.listClients();
  }

  async revokeClient(id: string) {
    await this.repo.revokeClient(id);
    await this.repo.logAudit('client:revoke', this.actor, this.clientId, null, { clientId: id });
  }

  private async handleUpdate(
    existing: Memory,
    input: CreateMemoryInput | UpdateMemoryInput,
  ): Promise<MemoryChangeEvent> {
    const updateInput: UpdateMemoryInput =
      'logicalKey' in input
        ? {
            title: input.title,
            content: input.content,
            tags: input.tags,
            source: input.source,
            sensitivityLevel: input.sensitivityLevel,
            confidenceLevel: input.confidenceLevel,
            validUntil: input.validUntil,
            status: input.status,
            relationships: input.relationships,
            updateReason: 'updateIfExists',
          }
        : input;

    const updated = await this.repo.updateMemory(existing.id, updateInput);
    await this.indexMemory(updated);
    await this.repo.logAudit('memory:update', this.actor, this.clientId, updated.id, {
      previousVersion: existing.version,
      newVersion: updated.version,
      reason: updateInput.updateReason,
    });
    return { action: 'updated', memory: updated, previous: existing };
  }

  private async indexMemory(memory: Memory): Promise<void> {
    if (!this.embeddingService) return;
    const indexed = await this.embeddingService.indexMemory(memory, this.repo);
    if (!indexed) {
      await this.repo.invalidateEmbeddings(memory.id);
      return;
    }
    await this.repo.saveEmbedding({
      memoryId: memory.id,
      chunkKey: 'default',
      embedding: indexed.embedding,
      contentFingerprint: indexed.fingerprint,
      model: this.embeddingService.model(),
      dimensions: this.embeddingService.dimensions(),
    });
  }

  private detectContradiction(previous: Memory, input: UpdateMemoryInput): boolean {
    // Simple contradiction detection: if confidence is high/explicit and content type differs significantly.
    if (input.content === undefined) return false;
    const previousJson =
      typeof previous.content === 'string' ? previous.content : JSON.stringify(previous.content);
    const nextJson =
      typeof input.content === 'string' ? input.content : JSON.stringify(input.content);
    if (previousJson === nextJson) return false;
    if (previous.confidenceLevel >= 0.9 && !input.updateReason) {
      return true;
    }
    return false;
  }
}
