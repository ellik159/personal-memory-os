import { IMemoryRepository } from '../repositories/types';
import { AppEnv } from '../types';
import { EmbeddingService } from './embedding';

const DAILY_BUDGET_DEFAULT = 5000;

export class EmbeddingJobService {
  constructor(
    private readonly repo: IMemoryRepository,
    private readonly env: AppEnv,
  ) {}

  async processPendingJobs(limit: number): Promise<{ processed: number; failed: number; skipped: number }> {
    const embeddingService = new EmbeddingService(this.env);
    if (!embeddingService.isEnabled()) return { processed: 0, failed: 0, skipped: 0 };

    const jobs = await this.repo.getPendingEmbeddingJobs(limit);
    let processed = 0;
    let failed = 0;
    let skipped = 0;

    for (const job of jobs) {
      if (await this.isBudgetExhausted()) {
        skipped += 1;
        continue;
      }

      const memory = await this.repo.getMemoryById(job.memoryId);
      if (!memory || memory.status !== 'active') {
        await this.repo.updateEmbeddingJobStatus(job.id, 'disabled');
        continue;
      }

      try {
        await this.repo.updateEmbeddingJobStatus(job.id, 'processing', { attempts: job.attempts + 1 });
        const indexed = await embeddingService.indexMemory(memory);
        if (indexed) {
          await this.repo.saveEmbedding({
            memoryId: memory.id,
            chunkKey: 'default',
            embedding: indexed.embedding,
            contentFingerprint: indexed.fingerprint,
            model: embeddingService.model(),
            dimensions: embeddingService.dimensions(),
          });
          await this.repo.updateEmbeddingJobStatus(job.id, 'indexed');
          await this.incrementUsage();
          processed += 1;
        } else {
          await this.repo.updateEmbeddingJobStatus(job.id, 'disabled');
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'unknown error';
        await this.repo.updateEmbeddingJobStatus(job.id, job.attempts + 1 >= 5 ? 'failed' : 'pending', {
          errorMessage: message.slice(0, 512),
          attempts: job.attempts + 1,
        });
        failed += 1;
      }
    }

    return { processed, failed, skipped };
  }

  private async isBudgetExhausted(): Promise<boolean> {
    const budget = parseInt(this.env.EMBEDDINGS_DAILY_BUDGET ?? String(DAILY_BUDGET_DEFAULT), 10);
    if (Number.isNaN(budget) || budget <= 0) return false;
    const key = this.dailyKey();
    const current = await this.env.AUTH_KV.get(key);
    const count = current ? parseInt(current, 10) : 0;
    return count >= budget;
  }

  private async incrementUsage(): Promise<void> {
    const key = this.dailyKey();
    const current = await this.env.AUTH_KV.get(key);
    const count = current ? parseInt(current, 10) : 0;
    await this.env.AUTH_KV.put(key, (count + 1).toString(), { expirationTtl: 86400 });
  }

  private dailyKey(): string {
    const date = new Date().toISOString().slice(0, 10);
    return `embeddings:daily:${date}`;
  }
}
