# Design — Personal Memory OS

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Cloudflare Worker                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │  /mcp    │  │ /api/v1  │  │   /web   │  │  /auth   │   │
│  │  MCP     │  │  REST    │  │  Panel   │  │  OAuth   │   │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘   │
│       └──────────────┴─────────────┴─────────────┘          │
│                         │                                   │
│              ┌──────────┴──────────┐                        │
│              │  Business Services  │                        │
│              │  memory / search    │                        │
│              │  context / audit    │                        │
│              │  embedding          │                        │
│              └──────────┬──────────┘                        │
│                         │                                   │
│              ┌──────────┴──────────┐                        │
│              │   Crypto Service    │                        │
│              │   AES-256-GCM       │                        │
│              └──────────┬──────────┘                        │
│                         │                                   │
│       ┌─────────────────┼─────────────────┐                 │
│       ▼                 ▼                 ▼                 │
│   TiDB Cloud      Cloudflare KV      Workers Secrets       │
│   (encrypted)     (OAuth sessions)   (AES keys)            │
└─────────────────────────────────────────────────────────────┘
```

## Decoupled layers

1. **Remote MCP server** (`src/mcp.ts`): Streamable HTTP transport, tool registry, Zod validation.
2. **REST API** (`src/api.ts`): Hono versioned router; controllers delegate to services.
3. **Memory service** (`src/services/memory.ts`): business rules, versioning, deduplication, contradictions.
4. **Search service** (`src/services/search.ts`): structural + lexical + relational + optional semantic retrieval.
5. **Context service** (`src/services/context.ts`): metadata search + bounded decryption with context budget.
6. **TiDB Cloud repository** (`src/repositories/tidb.ts`): MySQL-compatible parameterized SQL, schema in migrations. `src/db.ts` acts as a decoupled factory.
7. **Crypto service** (`src/crypto.ts`): Web Crypto API, nonces, AAD, key version.
8. **Auth** (`src/auth.ts`): GitHub OAuth, own JWT, scopes, per-client permissions.
9. **Web panel** (`src/web.ts`): lightweight HTML/JS served from the Worker.

## Data schema (TiDB Cloud MySQL-compatible)

- `memories`: metadata + content ciphertext.
- `memory_versions`: encrypted history of each memory.
- `memory_relationships`: relationships between memories.
- `memory_events`: audit events.
- `clients`: authorized agents/clients.
- `permissions`: ACL per client.
- `audit_logs`: operation logs (no sensitive data).
- `memory_embeddings`: vector embeddings for semantic search.
- `embedding_jobs`: pending and failed indexing jobs.

## Encryption

- Algorithm: AES-256-GCM via `SubtleCrypto`.
- Nonce: 96 random bits per operation.
- AAD: key version + memory id + version id.
- Keys: `ENCRYPTION_KEY` in Workers Secrets; `KEY_VERSION` as env var.
- Visible metadata: id, namespace, category, subcategory, key, title (optionally encrypted if sensitivity=high), tags, source, sensitivity, confidence, dates, status, version, relationships.
- Content, history, and high-sensitivity titles are encrypted.

## Authentication

- OAuth 2.0 with GitHub as IdP.
- Authorization code + PKCE flow.
- Own JWT tokens signed with `JWT_SECRET` (Workers Secret) and `AUTH_KV` for sessions/state.
- Verification of `ALLOWED_GITHUB_USER_ID` to restrict access.
- Scopes: `memory:read`, `memory:write`, `memory:admin`.
- Rate limiting per IP and per client with KV.

## Search

- Exact search by key, namespace, category, subcategory, tags (TiDB indexes).
- Lexical match on `logical_key`, `title_plain`, and `source`.
- For sensitive searches: blind HMAC indexes with a derived key (`SEARCH_HMAC_KEY`).
- Relational expansion through `memory_relationships` with depth and neighbor limits.
- Semantic search (optional): `bge-m3` embeddings via Workers AI + `VEC_COSINE_DISTANCE` on TiDB vector search, only for `low`-sensitivity memories.
- `get_context` decrypts only bounded candidates and respects token budget.
- No FTS indexes with decrypted personal text.

## Portability

- JSON export with schema version.
- Encrypted backup by default; readable upon explicit confirmation.
- Documented SQL migrations for SQLite/PostgreSQL.
