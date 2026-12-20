import { buildAad, decryptText, encryptText, generateId } from '../crypto';
import {
  type CipherKit,
  CreateMemoryInput,
  Memory,
  MemoryRow,
  SensitivityLevel,
} from '../types';

export function nowIso(): string {
  return new Date().toISOString();
}

export function parseTags(tagsJson: string | string[]): string[] {
  if (Array.isArray(tagsJson)) return tagsJson;
  try {
    return JSON.parse(tagsJson) as string[];
  } catch {
    return [];
  }
}

export function serializeTags(tags: string[]): string {
  return JSON.stringify(tags);
}

export function parseScopes(scopesJson: string | string[]): ('memory:read' | 'memory:write' | 'memory:admin')[] {
  if (Array.isArray(scopesJson)) return scopesJson as ('memory:read' | 'memory:write' | 'memory:admin')[];
  try {
    return JSON.parse(scopesJson) as ('memory:read' | 'memory:write' | 'memory:admin')[];
  } catch {
    return [];
  }
}

export function serializeScopes(scopes: ('memory:read' | 'memory:write' | 'memory:admin')[]): string {
  return JSON.stringify(scopes);
}

export function parseNamespaces(nsJson: string | string[] | null): string[] | undefined {
  if (!nsJson) return undefined;
  if (Array.isArray(nsJson)) return nsJson;
  try {
    return JSON.parse(nsJson) as string[];
  } catch {
    return undefined;
  }
}

export function serializeNamespaces(namespaces: string[] | undefined): string | null {
  return namespaces && namespaces.length > 0 ? JSON.stringify(namespaces) : null;
}

export function parseRedirectUris(urisJson: string | string[] | null): string[] | undefined {
  if (!urisJson) return undefined;
  if (Array.isArray(urisJson)) return urisJson;
  try {
    return JSON.parse(urisJson) as string[];
  } catch {
    return undefined;
  }
}

export function serializeRedirectUris(uris: string[] | undefined): string | null {
  return uris && uris.length > 0 ? JSON.stringify(uris) : null;
}

export function shouldEncryptTitle(sensitivity: SensitivityLevel): boolean {
  return sensitivity === 'high' || sensitivity === 'critical';
}

export async function rowToMemory(row: MemoryRow, kit: CipherKit): Promise<Memory> {
  const contentEnvelope = {
    ciphertext: row.content_cipher,
    nonce: row.content_nonce,
    aad: row.content_aad,
    keyVersion: row.content_key_version,
  };
  const contentJson = await decryptText(contentEnvelope, kit.key);
  const content: string | Record<string, unknown> =
    contentJson.startsWith('{') || contentJson.startsWith('[')
      ? (JSON.parse(contentJson) as Record<string, unknown>)
      : contentJson;

  let title = row.title_plain ?? '';
  if (shouldEncryptTitle(row.sensitivity_level) && row.title_cipher) {
    const titleEnvelope = {
      ciphertext: row.title_cipher,
      nonce: row.title_nonce ?? '',
      aad: row.title_aad ?? '',
      keyVersion: row.title_key_version ?? '',
    };
    title = await decryptText(titleEnvelope, kit.key);
  }

  return {
    id: row.id,
    namespace: row.namespace,
    category: row.category,
    subcategory: row.subcategory,
    logicalKey: row.logical_key,
    title,
    content,
    tags: parseTags(row.tags),
    source: row.source,
    sensitivityLevel: row.sensitivity_level,
    confidenceLevel: typeof row.confidence_level === 'string' ? Number(row.confidence_level) : row.confidence_level,
    validUntil: row.valid_until,
    status: row.status,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    relationships: [],
  };
}

export async function memoryToRow(
  memory: Memory,
  kit: CipherKit,
): Promise<Omit<MemoryRow, 'relationships'>> {
  const contentJson = typeof memory.content === 'string' ? memory.content : JSON.stringify(memory.content);
  const contentAad = buildAad(kit.keyVersion, memory.id, `v${memory.version}`);
  const contentEnvelope = await encryptText(contentJson, contentAad, kit.keyVersion, kit.key);

  let titlePlain: string | null = memory.title;
  let titleCipher: string | null = null;
  let titleNonce: string | null = null;
  let titleAad: string | null = null;
  let titleKeyVersion: string | null = null;

  if (shouldEncryptTitle(memory.sensitivityLevel)) {
    const titleAadValue = buildAad(kit.keyVersion, memory.id, `title-v${memory.version}`);
    const titleEnvelope = await encryptText(memory.title, titleAadValue, kit.keyVersion, kit.key);
    titlePlain = null;
    titleCipher = titleEnvelope.ciphertext;
    titleNonce = titleEnvelope.nonce;
    titleAad = titleEnvelope.aad;
    titleKeyVersion = titleEnvelope.keyVersion;
  }

  return {
    id: memory.id,
    namespace: memory.namespace,
    category: memory.category,
    subcategory: memory.subcategory,
    logical_key: memory.logicalKey,
    title_plain: titlePlain,
    title_cipher: titleCipher,
    title_nonce: titleNonce,
    title_aad: titleAad,
    title_key_version: titleKeyVersion,
    content_cipher: contentEnvelope.ciphertext,
    content_nonce: contentEnvelope.nonce,
    content_aad: contentEnvelope.aad,
    content_key_version: contentEnvelope.keyVersion,
    tags: serializeTags(memory.tags),
    source: memory.source,
    sensitivity_level: memory.sensitivityLevel,
    confidence_level: memory.confidenceLevel,
    valid_until: memory.validUntil,
    status: memory.status,
    version: memory.version,
    created_at: memory.createdAt,
    updated_at: memory.updatedAt,
  };
}

export function inputToMemory(input: CreateMemoryInput & { id?: string }): Memory {
  const now = nowIso();
  return {
    id: input.id ?? generateId(),
    namespace: input.namespace,
    category: input.category,
    subcategory: input.subcategory,
    logicalKey: input.logicalKey,
    title: input.title,
    content: input.content,
    tags: input.tags ?? [],
    source: input.source ?? 'unknown',
    sensitivityLevel: input.sensitivityLevel ?? 'medium',
    confidenceLevel: input.confidenceLevel ?? 1,
    validUntil: input.validUntil ?? null,
    status: input.status ?? 'active',
    version: 1,
    createdAt: now,
    updatedAt: now,
    relationships: input.relationships ?? [],
  };
}
