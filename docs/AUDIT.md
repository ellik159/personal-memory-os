# Personal Memory OS — Technical Audit (v0.1)

Date: 2026-12-20
Branch: main
Commit: 67be5fc

## Executive summary

Personal Memory OS v0.1 is a functional, deployed, zero-cost serverless memory system. It already delivers the core value proposition: a single encrypted memory store accessible via remote MCP and REST from multiple AI clients, running on Cloudflare Workers Free + TiDB Cloud Starter Free.

The codebase is clean, typed, tested, and secure at a foundational level. The main gaps are not technical impossibilities but product/experience gaps: installation still requires manual steps, the web panel is admin-oriented rather than consumer-grade, the architecture is modular but not yet hexagonal, and several advanced features (D1 adapter, local runtime, Ollama embeddings, .pmos export) are not implemented.

## What works today

| Area | Status | Evidence |
|------|--------|----------|
| TypeScript strict build | ✅ | `npm run check` passes (0 errors, 57 lint warnings) |
| Unit tests | ✅ | 16 tests pass (crypto, embedding, repository, search) |
| TiDB Cloud migrations | ✅ | `migrations/0001_initial.sql` → `0004_embeddings.sql` |
| AES-256-GCM encryption | ✅ | `src/crypto.ts` with nonce, AAD, key version |
| Memory CRUD + versioning | ✅ | `src/services/memory.ts` |
| Hybrid search | ✅ | structural + lexical + relational + optional semantic |
| Context recovery | ✅ | `src/services/search.ts` + `src/services/context.ts` |
| GitHub OAuth + JWT | ✅ | `src/auth.ts`, `src/oauth.ts` |
| Remote MCP server | ✅ | `src/mcp.ts`, 12 tools registered |
| REST API /api/v1 | ✅ | `src/api.ts`, ~15 endpoints |
| Web admin panel | ✅ | `src/web.ts`, recently hardened |
| Audit logging | ✅ | `src/services/audit.ts`, `audit_logs` table |
| Client/agent management | ✅ | clients table, scopes, sensitivity limits |
| Embeddings (optional) | ✅ | Workers AI + TiDB vector search, budgeted |
| Embedding jobs + cron | ✅ | `src/services/embeddingJobs.ts`, every 10 min + daily |
| Setup script | ✅ | `scripts/setup.js` creates KV, secrets, deploys, migrates |
| Documentation | ✅ | README, SECURITY, MCP, BACKUPS, AGENT_INSTRUCTIONS |
| OpenAPI spec | ✅ | `openapi.yaml` (manually maintained) |
| Deployed instance | ✅ | `https://personal-memory-os.saltonube99.workers.dev` |

## Partially implemented / needs hardening

| Area | Status | Notes |
|------|--------|-------|
| Web panel UX | ⚠️ | Functional but looks like an admin panel, not a consumer app. Recently fixed escaping/JS errors. |
| Installation simplicity | ⚠️ | `scripts/setup.js` automates a lot, but still requires manual TiDB cluster + GitHub OAuth App creation. |
| OpenAPI generation | ⚠️ | `openapi.yaml` exists but is not auto-generated from code. |
| Deduplication | ⚠️ | Only by exact `logicalKey`. No semantic deduplication. |
| Contradiction detection | ⚠️ | Simple field-level check. No semantic contradiction resolution. |
| Free Tier Guard | ⚠️ | Embedding budget exists, but no unified quota dashboard or alerts. |
| Export/import | ⚠️ | Basic `/api/v1/export` endpoint. No `.pmos` format, no CLI, no encrypted restore flow. |
| Test coverage | ⚠️ | Only unit tests. No e2e MCP/REST cross-client tests, no security fuzzing. |
| Error handling | ⚠️ | Recently improved in web panel; backend could be more uniform. |

## Not implemented yet

| Area | Status | Priority for product vision |
|------|--------|----------------------------|
| D1 storage adapter | ❌ | High — unlocks Cloud Simple mode |
| SQLite/PostgreSQL adapters | ❌ | Medium — local/self-hosted option |
| Node.js/Docker runtime | ❌ | Medium — local self-hosting |
| Ollama/OpenAI embedding providers | ❌ | Medium — provider choice |
| Hexagonal architecture | ❌ | High — maintainability and adapter ecosystem |
| Universal config file | ❌ | High — one schema for all deployment modes |
| Web setup wizard | ❌ | High — 5-minute installation |
| Quota dashboard | ❌ | High — zero-cost guarantee UX |
| MCP connection assistant | ❌ | Medium — onboarding each AI client |
| `.pmos` export/import format | ❌ | High — portability promise |
| Cross-client e2e tests | ❌ | High — proves interoperability |
| Reproducible benchmarks | ❌ | Medium — performance claims |
| CI/CD releases | ❌ | Medium — professional open-source project |
| Passkeys / multiple IdPs | ❌ | Low — advanced security option |
| React/Vite consumer UI | ❌ | Optional — decision pending |

## Architecture assessment

### Strengths
- Clear separation between interfaces (MCP, REST, web), services, repository, and crypto.
- `IMemoryRepository` interface already exists, enabling future adapters.
- Encryption is well isolated in `src/crypto.ts`.
- Environment-driven configuration (`wrangler.toml` + secrets).
- No vendor-specific code in business rules (except through repository).

### Risks and coupling
- `IMemoryRepository` is a "god interface": it mixes memory, relationships, clients, audit, embeddings, and jobs. This makes alternative adapters harder to write.
- `src/db.ts` hardcodes TiDB. No runtime selection of storage backend.
- `src/index.ts` directly wires Cloudflare-specific concepts (`ExecutionContext`, KV, Workers AI). A local runtime would need a separate entry point.
- Web panel is embedded as a string in `src/web.ts`. Scaling to a rich consumer UI will require a build step or a separate frontend.
- `AppEnv` mixes all possible dependencies, making local testing harder.

## Security assessment

### Strengths
- AES-256-GCM with random nonces and AAD.
- Keys in Workers Secrets, never in repo.
- GitHub OAuth restricted to `ALLOWED_GITHUB_USER_ID`.
- Scopes + sensitivity-level authorization.
- Rate limiting via KV.
- Parameterized SQL.
- Audit logging.
- No arbitrary SQL exposure.

### Gaps
- No formal threat model document.
- No automated security tests (tampering, replay, IDOR, XSS, prompt injection).
- No human approval gate for sensitive writes.
- No CSRF protection on web forms (currently uses token auth).
- No field-level redaction beyond sensitivity.
- Metadata and embeddings are not encrypted; documented as visible.

## Cost assessment

Current expected cost: **0 €/month** within free tiers.

- Cloudflare Workers Free: 100,000 requests/day.
- Cloudflare KV Free: 100K reads/day, 1K writes/day, 1 GB storage.
- Cloudflare Workers AI Free: limited neurons/day (embeddings optional and budgeted).
- TiDB Cloud Starter Free: 5 GiB row + 5 GiB columnar, 50M RU/month.

Risks:
- TiDB RU consumption is not surfaced to the user in real time.
- Embeddings can exhaust Workers AI quota; currently degraded gracefully.
- No hard stop if a quota is exceeded (depends on provider throttling).

## Recommendations

1. **Do not rewrite from scratch.** The foundation is solid.
2. **First priority: installation experience.** Reduce manual steps before adding features.
3. **Second priority: architecture decoupling.** Split `IMemoryRepository` into smaller ports (`MemoryStore`, `ClientStore`, `AuditStore`, `EmbeddingIndex`, `JobQueue`).
4. **Third priority: D1 adapter.** Prove Cloud Simple mode with real data and quotas.
5. **Fourth priority: consumer web panel.** Decide whether to keep embedded HTML or move to React/Vite.
6. **Fifth priority: .pmos format and benchmarks.** Validate portability and performance claims.

## Next step

Formalize these findings into an updated `requirements.md`, `design.md`, and `tasks.md`, then seek approval before architectural refactoring.
