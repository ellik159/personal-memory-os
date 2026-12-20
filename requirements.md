# Requirements — Personal Memory OS

> One memory. Every AI. Anywhere. Under your control.

## Vision

Personal Memory OS is a universal, persistent, portable, secure, and extensible personal knowledge infrastructure. Any authorized AI client — ChatGPT, Claude, Gemini, Codex, local models, or custom agents — can read from and write to a single memory store owned exclusively by the user.

The system prioritizes zero operational cost, zero maintenance burden in cloud mode, and complete data portability.

## Product principles

1. **Zero-cost by default.** No subscriptions, no mandatory paid APIs, no surprise charges. Free-tier-only mode is the default.
2. **Cloud-first, always available.** Works when the user's computer is off. No VPS or permanent server required for the default mode.
3. **Self-hostable.** Advanced users can run locally with SQLite/PostgreSQL and optional Ollama.
4. **Plug-and-play adapters.** Storage, embeddings, auth, and vector indexes must be replaceable through stable contracts.
5. **Easy by default, powerful when needed.** A non-technical user should deploy in minutes; an engineer should be able to swap any component.
6. **Security and privacy by default.** Application-level encryption, scoped access, audit logging, and owner-controlled keys.
7. **Portability.** Data must be exportable to an open, versioned format and migratable across backends.
8. **No lock-in.** The user can leave the system without losing data.

## Non-functional requirements

| Requirement | Target |
|-------------|--------|
| Operational cost | 0 €/month for personal use within provider free tiers |
| Deployment time | < 10 minutes for cloud default mode |
| Maintenance | Near-zero for cloud mode |
| Availability | Always-on in cloud mode |
| Typical API latency | < 500 ms p95 |
| Type safety | TypeScript strict mode |
| Input validation | Zod on all boundaries |
| Test coverage | ≥ 80 % logical coverage; contract tests for every adapter |
| Documentation | README, setup guide, security guide, MCP guide, API docs |

## Deployment modes

### Cloud Simple (recommended default)

- Runtime: Cloudflare Workers Free
- Database: Cloudflare D1 Free (if validated) or TiDB Cloud Starter Free
- Storage of secrets: Cloudflare Workers Secrets
- Auth: GitHub OAuth
- Embeddings: optional Workers AI or disabled
- Goal: one platform, one-click deploy, no server maintenance

### Cloud Advanced

- Runtime: Cloudflare Workers Free
- Database: TiDB Cloud Starter Free
- Storage of secrets: Cloudflare Workers Secrets
- Auth: GitHub OAuth
- Embeddings: Workers AI + TiDB vector search
- Goal: larger capacity, integrated vector search, advanced configuration

### Local / Self-hosted

- Runtime: Node.js or Docker
- Database: SQLite or PostgreSQL
- Storage of secrets: local environment or keyring
- Auth: GitHub OAuth or local owner secret
- Embeddings: optional Ollama
- Goal: full offline control, no cloud dependency

> The current implementation is Cloud Advanced (TiDB). D1 and local modes are roadmap items.

## Functional requirements

### Universal memory layer

1. Arbitrary categories and subcategories.
2. Required fields: id, namespace, category, subcategory, logical key, title, content, tags, source, sensitivity level, confidence level, valid-until date, status, version, creation/update timestamps, relationships.
3. Support structured data, preferences, lists, inventories, decisions, events, and free-form notes.
4. Stable identifiers and URLs.
5. Namespace isolation.
6. Version history for every memory.
7. Typed relationships between memories.
8. Deduplication by logical key and optional semantic similarity.
9. Contradiction detection and manual resolution.
10. Safe concurrent updates.
11. Audit trail of every create, read, update, delete, search, and context request including actor and client.

### Interfaces

1. **Remote MCP server** at `/mcp` using Streamable HTTP.
   - Tools: `get_profile`, `get_memory`, `search_memory`, `get_context`, `save_memory`, `update_memory`, `forget_memory`, `list_categories`, `list_memories`, `get_memory_history`, `add_relationship`.
   - Each tool has validated input schema, explicit scopes, and clear LLM-oriented descriptions.
2. **Versioned REST API** at `/api/v1` with operations equivalent to MCP tools.
   - OpenAPI specification generated or maintained.
   - Authenticated and scoped endpoints.
3. **Web panel** for owner administration.
   - Search, filter, create, edit, delete memories.
   - View version history and relationships.
   - Manage authorized agents.
   - View audit logs and quota usage.
   - Import/export data.

### Authentication and authorization

1. GitHub OAuth 2.0 restricted to a configurable owner (`ALLOWED_GITHUB_USER_ID`).
2. Self-issued JWT tokens with scopes and expiration.
3. Scopes: `memory:read`, `memory:write`, `memory:admin`.
4. Per-client permissions: scopes, max sensitivity, allowed namespaces.
5. Token revocation and rotation.
6. Rate limiting per IP and per client.
7. (Future) passkeys and additional identity providers.

### Security

1. AES-256-GCM encryption for contents and high-sensitivity titles.
2. Random 96-bit nonce per encryption operation.
3. AAD binding ciphertext to key version, memory id, and version id.
4. Key versioning and rotation support.
5. Keys stored only in secure secret managers (Cloudflare Workers Secrets, local keyring, or environment for local mode).
6. No logging of decrypted values, keys, or tokens.
7. Parameterized SQL; no arbitrary SQL execution exposed.
8. Input validation on all boundaries.
9. Protection against IDOR, XSS, CSRF, replay, and prompt injection.
10. Embeddings treated as derived sensitive data; only authorized low-sensitivity content indexed by default.

### Search and context recovery

1. Structural search by namespace, category, subcategory, logical key, tags, status, dates, sensitivity, confidence.
2. Lexical search on logical key, title, and source.
3. Relational expansion with configurable depth and neighbor limits.
4. Optional semantic search with budget and privacy controls.
5. `get_context` returns a ranked, deduplicated, token-budgeted set of memories.
6. Works correctly when embeddings are disabled or exhausted.

### Portability

1. Versioned JSON export.
2. Encrypted export by default; readable export upon explicit owner confirmation.
3. Open `.pmos` interchange format (manifest + JSONL files + checksums).
4. Documented migration path across SQLite, PostgreSQL, TiDB, and D1.
5. Backup and recovery procedures tested.

### Zero-cost guard

1. `FREE_TIER_ONLY` mode active by default.
2. Internal budgets for requests, database operations, embeddings, and storage.
3. Alerts at 80 % and 90 % of budgets.
4. Graceful degradation: suspend non-essential tasks, disable embeddings, preserve core search.
5. No automatic activation of paid resources.
6. Real-time or near-real-time quota dashboard.

## Out of scope for v1.0

- Native mobile applications.
- Real-time collaboration between multiple human owners.
- Automatic cloud sync in local mode.
- End-to-end encryption where the server cannot decrypt (advanced future option).
- General-purpose knowledge graph beyond personal memory.

## Constraints

- Strict TypeScript, Zod validation.
- No paid services in default configuration.
- No VPS or Docker required for cloud modes.
- No dependency on a specific LLM provider.
- All migrations versioned and reversible where possible.
- All changes pass `npm run check`.
