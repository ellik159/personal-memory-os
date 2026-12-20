# Tasks — Personal Memory OS

## Phase 1: Foundations
- [x] Review official Cloudflare Workers, TiDB Cloud, KV, and MCP SDK documentation.
- [x] Create folder structure and SDD documents.
- [x] Configure TypeScript, Wrangler, Vitest, linting, and dependencies.
- [x] Implement TiDB Cloud SQL migrations (MySQL-compatible).
- [x] Implement encryption service with Web Crypto API.

## Phase 2: Core
- [x] Implement TiDB Cloud repository with decoupled interface (`IMemoryRepository`).
- [x] Implement memory management service (CRUD, versioning, relationships).
- [x] Implement hybrid search and context recovery services.
- [x] Implement audit and rate limiting.

## Phase 3: Interfaces
- [x] Implement GitHub OAuth authentication.
- [x] Implement remote MCP server at `/mcp`.
- [x] Implement REST API `/api/v1`.
- [x] Implement web admin panel.
- [ ] Generate OpenAPI specification (pending automation).

## Phase 4: Semantic retrieval (optional)
- [x] Add embedding generation via Workers AI for `low`-sensitivity memories.
- [x] Add vector search with TiDB vector capabilities.
- [x] Add incremental embedding jobs and Cron retry.
- [x] Add daily neuron budget and graceful degradation.

## Phase 5: Quality
- [x] Write unit and integration tests (crypto, repository, TiDB; API/MCP verified manually in local).
- [x] Validate security: encryption, auth, SQL injection, permissions.
- [x] Run `npm run check` and fix errors.

## Phase 6: Deployment
- [x] Create KV and Worker in Cloudflare (free tier).
- [x] Create TiDB Cloud Starter cluster and configure `DATABASE_URL` (manual action required).
- [x] Register workers.dev subdomain (manual action required).
- [x] Configure GitHub OAuth App and secrets `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ALLOWED_GITHUB_USER_ID`.
- [x] Deploy Worker after completing manual steps.
- [x] Validate MCP connectivity with real clients (ChatGPT/Claude).
- [x] Deliver initial documentation (README, SECURITY, MCP, BACKUPS, AGENT_INSTRUCTIONS).
