import {
  AuditAction,
  AuditLog,
  Client,
  CreateClientInput,
  CreateMemoryInput,
  Memory,
  MemoryVersionRow,
  SearchMemoryInput,
  SensitivityLevel,
  UpdateMemoryInput,
} from '../types';

export interface IMemoryRepository {
  createMemory(input: CreateMemoryInput): Promise<Memory>;
  getMemoryById(id: string): Promise<Memory | null>;
  getMemoryByKey(
    namespace: string,
    category: string,
    subcategory: string,
    logicalKey: string,
  ): Promise<Memory | null>;
  getMemoriesByIds(ids: string[]): Promise<Memory[]>;
  searchMemories(input: SearchMemoryInput): Promise<{ items: Memory[]; total: number }>;
  updateMemory(id: string, input: UpdateMemoryInput, reason?: string): Promise<Memory>;
  deleteMemory(id: string): Promise<void>;
  listVersions(memoryId: string): Promise<MemoryVersionRow[]>;
  addRelationship(sourceId: string, targetId: string, type?: string): Promise<void>;
  removeRelationship(sourceId: string, targetId: string, type?: string): Promise<void>;
  getRelationships(memoryId: string): Promise<string[]>;
  getRelationshipsForMemoryIds(memoryIds: string[]): Promise<Map<string, string[]>>;
  createClient(input: CreateClientInput): Promise<Client>;
  getClient(id: string): Promise<Client | null>;
  getClientWithSecret(id: string): Promise<(Client & { clientSecretHash: string | null }) | null>;
  listClients(): Promise<Client[]>;
  revokeClient(id: string): Promise<void>;
  updateClientOAuth(id: string, data: { clientSecretHash?: string; redirectUris?: string[] }): Promise<void>;
  logAudit(
    action: AuditAction,
    actor: string,
    clientId: string | null,
    memoryId: string | null,
    details: Record<string, unknown> | null,
  ): Promise<void>;
  listAuditLogs(limit: number, offset: number): Promise<AuditLog[]>;
  purgeAuditLogs(cutoffDate: string): Promise<number>;

  // Embeddings (optional, disabled by default)
  saveEmbedding(input: {
    memoryId: string;
    chunkKey: string;
    embedding: number[];
    contentFingerprint: string;
    model: string;
    dimensions: number;
  }): Promise<void>;
  invalidateEmbeddings(memoryId: string): Promise<void>;
  findSimilarEmbeddings(
    embedding: number[],
    limit: number,
    filters?: { namespace?: string; maxSensitivity?: SensitivityLevel },
  ): Promise<{ memoryId: string; distance: number }[]>;

  // Embedding jobs
  createEmbeddingJob(memoryId: string): Promise<void>;
  getPendingEmbeddingJobs(limit: number): Promise<{ id: string; memoryId: string; attempts: number }[]>;
  updateEmbeddingJobStatus(
    id: string,
    status: 'pending' | 'processing' | 'indexed' | 'stale' | 'failed' | 'disabled',
    updates?: { errorMessage?: string; attempts?: number },
  ): Promise<void>;
}
