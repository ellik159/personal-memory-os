# Design — Personal Memory OS

## Architecture evolution

The current codebase is a modular monolith running on Cloudflare Workers + TiDB Cloud. The target architecture is a **hexagonal monolith** with stable ports and adapters, preserving the working core while enabling Cloud Simple (D1), local (SQLite/PostgreSQL), and future backends.

```
┌─────────────────────────────────────────────────────────────────────┐
│                          Interfaces                                  │
│  /mcp (MCP)   /api/v1 (REST)   /web (panel)   /auth (OAuth)         │
└─────────────────────────────────┬───────────────────────────────────┘
                                  │
┌─────────────────────────────────┴───────────────────────────────────┐
│                      Application Services                            │
│  MemoryService │ SearchService │ ContextService │ AuditService      │
│  ClientService │ AuthService   │ PolicyService  │ QuotaService      │
└─────────────────────────────────┬───────────────────────────────────┘
                                  │
┌─────────────────────────────────┴───────────────────────────────────┐
│                           Domain Core                                │
│  Memory entity │ Versioning │ Relationships │ Policies │ Security    │
└─────────────────────────────────────────────────────────────────────┘
                                  │
         ┌────────────────────────┼────────────────────────┐
         │                        │                        │
         ▼                        ▼                        ▼
┌─────────────┐      ┌─────────────────────┐      ┌─────────────────┐
│    Ports    │      │       Ports         │      │     Ports       │
│ MemoryStore │      │  EmbeddingProvider  │      │   AuthProvider  │
│ ClientStore │      │   VectorIndex       │      │   AuditStore    │
│ JobQueue    │      │   KeyStore          │      │   ConfigStore   │
└──────┬──────┘      └──────────┬──────────┘      └────────┬────────┘
       │                        │                          │
┌──────┴──────┐      ┌──────────┴──────────┐      ┌────────┴────────┐
│   Adapters  │      │      Adapters       │      │    Adapters     │
│  TiDB       │      │   Workers AI        │      │  GitHub OAuth   │
│  D1         │      │   Ollama            │      │  Local owner    │
│  SQLite     │      │   OpenAI            │      │                 │
│  PostgreSQL │      │                     │      │                 │
└─────────────┘      └─────────────────────┘      └─────────────────┘
```

## Current architecture (v0.1)

```
Cloudflare Worker
├── /mcp        → src/mcp.ts        → MCP tools
├── /api/v1     → src/api.ts        → REST endpoints
├── /web        → src/web.ts        → embedded admin panel
├── /auth       → src/auth.ts       → GitHub OAuth
├── Services    → src/services/*    → business logic
├── Repository  → src/repositories/tidb.ts via IMemoryRepository
├── Crypto      → src/crypto.ts     → AES-256-GCM
└── External    → TiDB Cloud, KV, Workers Secrets, Workers AI
```

This works and is preserved. Refactoring toward hexagonal ports will be incremental.

## Ports (target contracts)

### MemoryStore

- `createMemory(input)`
- `getMemoryById(id)`
- `getMemoryByKey(namespace, category, subcategory, logicalKey)`
- `getMemoriesByIds(ids)`
- `searchMemories(input)`
- `updateMemory(id, input, reason?)`
- `deleteMemory(id)`
- `listVersions(memoryId)`
- `addRelationship(sourceId, targetId, type?)`
- `removeRelationship(sourceId, targetId, type?)`
- `getRelationships(memoryId)`

### ClientStore

- `createClient(input)`
- `getClient(id)`
- `getClientWithSecret(id)`
- `listClients()`
- `revokeClient(id)`
- `updateClientOAuth(id, data)`

### AuditStore

- `logAudit(action, actor, clientId, memoryId, details)`
- `listAuditLogs(limit, offset)`
- `purgeAuditLogs(cutoffDate)`

### EmbeddingIndex

- `saveEmbedding(input)`
- `invalidateEmbeddings(memoryId)`
- `findSimilarEmbeddings(embedding, limit, filters)`

### EmbeddingProvider

- `generateEmbedding(text)`
- `dimensions`
- `modelName`

### JobQueue

- `createEmbeddingJob(memoryId)`
- `getPendingEmbeddingJobs(limit)`
- `updateEmbeddingJobStatus(id, status, updates?)`

### KeyStore

- `getEncryptionKey(version?)`
- `getSearchHmacKey()`
- `getJwtSecret()`

## Adapters

### Storage adapters

| Adapter | Status | Notes |
|---------|--------|-------|
| TiDB Cloud | ✅ implemented | Current default. MySQL-compatible, vector search, 50M RU/month free. |
| Cloudflare D1 | 🚧 planned | Cloud Simple candidate. 500 MB free, no native vector search. |
| SQLite | 🚧 planned | Local mode. File-based, portable. |
| PostgreSQL | 🚧 planned | Self-hosted or managed. pgvector for vectors. |

### Embedding adapters

| Adapter | Status | Notes |
|---------|--------|-------|
| Workers AI (bge-m3) | ✅ implemented | Cloud-only, free tier limited. |
| Ollama | 🚧 planned | Local, no cost, privacy-preserving. |
| OpenAI | 🚧 planned | Optional paid provider. |
| Disabled | ✅ supported | `EMBEDDINGS_ENABLED=false`. |

### Auth adapters

| Adapter | Status | Notes |
|---------|--------|-------|
| GitHub OAuth | ✅ implemented | Current default. |
| Local owner secret | 🚧 planned | For local/self-hosted mode. |
| Passkeys | 🚧 future | Advanced option. |

## Data schema

The schema remains MySQL-compatible for TiDB. D1/SQLite adapters will translate types. PostgreSQL adapter will use native types and pgvector.

Core tables:

- `memories` — metadata + encrypted content.
- `memory_versions` — encrypted history.
- `memory_relationships` — typed edges.
- `memory_events` / `audit_logs` — operation logs without sensitive data.
- `clients` — authorized agents.
- `permissions` — ACL per client.
- `memory_embeddings` — vector embeddings (optional backend).
- `embedding_jobs` — pending/failed indexing jobs.
- `schema_migrations` — migration tracking.

## Encryption

- Algorithm: AES-256-GCM via `SubtleCrypto`.
- Nonce: 96 random bits per operation.
- AAD: `keyVersion + memoryId + versionId`.
- Keys stored in `KeyStore` adapter.
- Visible metadata: id, namespace, category, subcategory, logical key, tags, source, sensitivity, confidence, dates, status, version, relationships.
- Encrypted: content, all historical versions, high/critical sensitivity titles.

## Authentication and authorization

- GitHub OAuth 2.0 with PKCE for cloud modes.
- Local owner secret for local mode.
- Self-signed JWTs (HS256) with audience, issuer, scopes, expiration.
- `ALLOWED_GITHUB_USER_ID` restricts cloud owner.
- Scopes: `memory:read`, `memory:write`, `memory:admin`.
- Sensitivity levels: `low`, `medium`, `high`, `critical`.
- Rate limiting per IP and per client.

## Retrieval engine

The `SearchService` combines four signals:

1. **Structural:** SQL filters on metadata.
2. **Lexical:** keyword matching on logical key, title, and source.
3. **Relational:** bounded neighbor expansion.
4. **Semantic:** vector similarity when enabled and authorized.

Ranking uses Reciprocal Rank Fusion. `ContextService` selects results within a token budget, decrypting only the minimal necessary set.

## Configuration

Target universal config (YAML/JSON), validated by Zod:

```yaml
deployment:
  mode: cloud # cloud | local
  freeTierOnly: true

storage:
  provider: tidb # tidb | d1 | sqlite | postgres

auth:
  provider: github # github | local

embeddings:
  provider: workers-ai # workers-ai | ollama | openai | none
  model: "@cf/baai/bge-m3"

retrieval:
  structural: true
  lexical: true
  relational: true
  semantic: false

security:
  encryption: true
  audit: true
  defaultSensitivity: medium

quotas:
  embeddingsDailyBudget: 5000
  maxRequestsPerDay: 100000
```

Current v0.1 uses environment variables and `wrangler.toml`. The universal config is a roadmap item.

## Runtime adapters

| Runtime | Status | Notes |
|---------|--------|-------|
| Cloudflare Workers | ✅ implemented | Default cloud runtime. |
| Node.js (local) | 🚧 planned | For self-hosting. |
| Docker | 🚧 planned | Wrapper around Node.js runtime. |

## Deployment modes mapped to adapters

| Mode | Runtime | Storage | Auth | Embeddings |
|------|---------|---------|------|------------|
| Cloud Simple | Cloudflare Workers | D1 | GitHub OAuth | none / Workers AI |
| Cloud Advanced | Cloudflare Workers | TiDB | GitHub OAuth | Workers AI + TiDB vector |
| Local | Node.js | SQLite | local secret | Ollama / none |
| Advanced local | Node.js/Docker | PostgreSQL | GitHub OAuth / local | Ollama / OpenAI |

## Portability

- JSON export with schema version.
- Encrypted export by default.
- `.pmos` interchange format:
  - `manifest.json`
  - `memories.jsonl`
  - `relationships.jsonl`
  - `history.jsonl`
  - `checksums.json`
- Migration scripts between adapters tested in CI.

## Observability and cost guard

- Internal counters for requests, DB operations, embeddings, storage.
- Alerts at 80 % and 90 % of budgets.
- Degradation: disable embeddings, pause jobs, preserve structural search.
- Quota dashboard in web panel.
- No automatic paid upgrades.

## Testing strategy

- Unit tests for domain logic.
- Contract tests for each adapter (MemoryStore, EmbeddingProvider, etc.).
- Integration tests for MCP and REST endpoints.
- Security tests for auth, encryption tampering, IDOR, injection.
- Benchmarks for 100 / 1K / 10K / 100K memories.
- End-to-end cross-client test: write from client A, read/update from client B.

## Migration strategy

1. Keep v0.1 TiDB implementation running.
2. Refactor incrementally: extract ports, then add adapters.
3. Add contract tests before each new adapter.
4. Never drop existing tables without explicit user action.
5. Provide migration scripts between storage backends.
