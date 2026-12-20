import { AppEnv } from './types';
import { IMemoryRepository } from './repositories/types';
import { TiDBMemoryRepository } from './repositories/tidb';

export * from './repository/mapping';
export { IMemoryRepository };

export async function createRepository(env: AppEnv): Promise<IMemoryRepository> {
  return TiDBMemoryRepository.create(env.DATABASE_URL, env.ENCRYPTION_KEY, env.KEY_VERSION);
}

// Alias retrocompatible para migraciones graduales.
export const MemoryRepository = TiDBMemoryRepository;
