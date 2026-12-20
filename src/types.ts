import { z } from 'zod';

function literalUnion<T extends string>(values: readonly T[]) {
  return z.union(values.map((v) => z.literal(v)) as [z.ZodLiteral<T>, z.ZodLiteral<T>, ...z.ZodLiteral<T>[]]);
}

export const SensitivityLevel = literalUnion(['low', 'medium', 'high', 'critical']);
export type SensitivityLevel = z.infer<typeof SensitivityLevel>;

export const MemoryStatus = literalUnion(['active', 'archived', 'forgotten']);
export type MemoryStatus = z.infer<typeof MemoryStatus>;

export const MemorySchema = z.object({
  id: z.string().uuid(),
  namespace: z.string().min(1).max(128),
  category: z.string().min(1).max(128),
  subcategory: z.string().min(1).max(128),
  logicalKey: z.string().min(1).max(512),
  title: z.string().min(1).max(512),
  content: z.union([z.string(), z.record(z.string(), z.unknown())]),
  tags: z.array(z.string().max(64)).max(50).default([]),
  source: z.string().max(256).default('unknown'),
  sensitivityLevel: SensitivityLevel.default('medium'),
  confidenceLevel: z.number().min(0).max(1).default(1),
  validUntil: z.string().datetime().nullable().default(null),
  status: MemoryStatus.default('active'),
  version: z.number().int().min(1).default(1),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  relationships: z.array(z.string().uuid()).default([]),
});
export type Memory = z.infer<typeof MemorySchema>;

export const CreateMemoryInputSchema = MemorySchema.omit({
  id: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  relationships: true,
}).extend({
  id: z.string().uuid().optional(),
  relationships: z.array(z.string().uuid()).optional(),
});
export type CreateMemoryInput = z.infer<typeof CreateMemoryInputSchema>;

export const UpdateMemoryInputSchema = z.object({
  title: z.string().min(1).max(512).optional(),
  content: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
  tags: z.array(z.string().max(64)).max(50).optional(),
  source: z.string().max(256).optional(),
  sensitivityLevel: SensitivityLevel.optional(),
  confidenceLevel: z.number().min(0).max(1).optional(),
  validUntil: z.string().datetime().nullable().optional(),
  status: MemoryStatus.optional(),
  relationships: z.array(z.string().uuid()).optional(),
  updateReason: z.string().max(512).optional(),
});
export type UpdateMemoryInput = z.infer<typeof UpdateMemoryInputSchema>;

export const SearchMemoryInputSchema = z.object({
  namespace: z.string().max(128).optional(),
  category: z.string().max(128).optional(),
  categories: z.array(z.string().max(128)).max(50).optional(),
  subcategory: z.string().max(128).optional(),
  logicalKey: z.string().max(512).optional(),
  tags: z.array(z.string().max(64)).optional(),
  sensitivityLevel: SensitivityLevel.optional(),
  status: MemoryStatus.optional(),
  query: z.string().max(256).optional(),
  limit: z.number().int().min(1).max(100).default(20),
  offset: z.number().int().min(0).default(0),
});
export type SearchMemoryInput = z.infer<typeof SearchMemoryInputSchema>;

export const ContextQueryInputSchema = z.object({
  query: z.string().min(1).max(1024),
  namespace: z.string().max(128).optional(),
  categories: z.array(z.string().max(128)).optional(),
  tags: z.array(z.string().max(64)).optional(),
  maxTokens: z.number().int().min(1).max(16000).default(4000),
  sensitivityLevel: SensitivityLevel.optional(),
});
export type ContextQueryInput = z.infer<typeof ContextQueryInputSchema>;

export const ClientScope = literalUnion(['memory:read', 'memory:write', 'memory:admin']);
export type ClientScope = z.infer<typeof ClientScope>;

export const ClientSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(128),
  description: z.string().max(512).optional(),
  scopes: z.array(ClientScope),
  maxSensitivity: SensitivityLevel.default('medium'),
  allowedNamespaces: z.array(z.string().max(128)).optional(),
  redirectUris: z.array(z.string().url().max(512)).optional(),
  revokedAt: z.string().datetime().nullable().default(null),
  createdAt: z.string().datetime(),
});
export type Client = z.infer<typeof ClientSchema>;

export const CreateClientInputSchema = ClientSchema.omit({
  id: true,
  revokedAt: true,
  createdAt: true,
});
export type CreateClientInput = z.infer<typeof CreateClientInputSchema>;

export const UpdateClientOAuthInputSchema = z.object({
  redirectUris: z.array(z.string().url().max(512)).optional(),
});
export type UpdateClientOAuthInput = z.infer<typeof UpdateClientOAuthInputSchema>;

export const OAuthClientCredentialsSchema = z.object({
  clientId: z.string().uuid(),
  clientSecret: z.string().min(32).max(128),
});
export type OAuthClientCredentials = z.infer<typeof OAuthClientCredentialsSchema>;

export const AuditAction = literalUnion([
  'memory:create',
  'memory:read',
  'memory:update',
  'memory:delete',
  'memory:search',
  'memory:context',
  'client:create',
  'client:revoke',
  'auth:login',
  'auth:logout',
  'export',
  'import',
  'audit:purge',
]);
export type AuditAction = z.infer<typeof AuditAction>;

export const AuditLogSchema = z.object({
  id: z.string().uuid(),
  action: AuditAction,
  actor: z.string().max(256),
  clientId: z.string().uuid().nullable(),
  memoryId: z.string().uuid().nullable(),
  details: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.string().datetime(),
});
export type AuditLog = z.infer<typeof AuditLogSchema>;

export type AppEnv = {
  DATABASE_URL: string;
  AUTH_KV: KVNamespace;
  AI?: Ai;
  ENCRYPTION_KEY: string;
  SEARCH_HMAC_KEY: string;
  JWT_SECRET: string;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  ALLOWED_GITHUB_USER_ID: string;
  KEY_VERSION: string;
  NODE_ENV: string;
  EMBEDDINGS_ENABLED?: string;
  EMBEDDINGS_MODEL?: string;
  EMBEDDINGS_DIMENSIONS?: string;
  EMBEDDINGS_DAILY_BUDGET?: string;
  AUDIT_RETENTION_DAYS?: string;
  APP_NAME?: string;
};

export type AuthenticatedContext = {
  userId: string;
  githubUserId: number;
  scopes: ClientScope[];
  clientId: string | null;
  isAdmin: boolean;
  maxSensitivity: SensitivityLevel;
};

export type CipherEnvelope = {
  ciphertext: string;
  nonce: string;
  aad: string;
  keyVersion: string;
};

export type CipherKit = {
  key: CryptoKey;
  keyVersion: string;
};

export type MemoryRow = {
  id: string;
  namespace: string;
  category: string;
  subcategory: string;
  logical_key: string;
  title_plain: string | null;
  title_cipher: string | null;
  title_nonce: string | null;
  title_aad: string | null;
  title_key_version: string | null;
  content_cipher: string;
  content_nonce: string;
  content_aad: string;
  content_key_version: string;
  tags: string;
  source: string;
  sensitivity_level: SensitivityLevel;
  confidence_level: number;
  valid_until: string | null;
  status: MemoryStatus;
  version: number;
  created_at: string;
  updated_at: string;
};

export type MemoryVersionRow = {
  id: string;
  memory_id: string;
  version: number;
  title_plain: string | null;
  title_cipher: string | null;
  title_nonce: string | null;
  title_aad: string | null;
  title_key_version: string | null;
  content_cipher: string;
  content_nonce: string;
  content_aad: string;
  content_key_version: string;
  update_reason: string | null;
  created_at: string;
};
