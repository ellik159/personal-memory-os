# Tasks — Personal Memory OS

## Legend

- [x] done
- [~] in progress
- [ ] pending
- [!] blocked / decision needed

## v0.1 — Current state (done)

- [x] TypeScript strict build with Hono, Zod, Vitest.
- [x] TiDB Cloud migrations and repository.
- [x] AES-256-GCM encryption service.
- [x] Memory CRUD, versioning, relationships, basic deduplication.
- [x] Hybrid search (structural + lexical + relational + optional semantic).
- [x] GitHub OAuth + JWT auth.
- [x] Remote MCP server with 12 tools.
- [x] REST API /api/v1.
- [x] Embedded web admin panel.
- [x] Audit logging and client management.
- [x] Workers AI embeddings + TiDB vector search.
- [x] Embedding jobs and cron triggers.
- [x] Setup script, documentation, deployed instance.

---

## v0.2 — Universal Memory Foundation

Goal: harden the existing foundation, fix UX gaps, and prepare for adapters without breaking the deployed instance.

### 2.1 Installation experience (highest priority)

- [ ] Add interactive setup wizard to `scripts/setup.js` with clearer steps and validation.
- [ ] Detect existing Wrangler login and KV namespace before creating duplicates.
- [ ] Generate a one-time owner setup token to prevent anonymous takeover on first deploy.
- [ ] Fetch the real workers.dev subdomain after deploy and update docs/callback URLs automatically.
- [ ] Add pre-flight checks: Node version, Wrangler auth, TiDB connectivity, GitHub OAuth App values.
- [ ] Write a step-by-step video/text tutorial for non-technical users.

### 2.2 Web panel hardening

- [x] Fix JavaScript escaping and syntax errors in embedded panel.
- [x] Add error handling and validation to all panel operations.
- [ ] Add loading states and empty states.
- [ ] Improve responsive layout for mobile.
- [ ] Show memory provenance (which client/actor created or modified each memory).
- [ ] Add a simple dashboard with memory count, connected clients, and monthly cost estimate.

### 2.3 Security and auth hardening

- [ ] Add CSRF protection to web panel state-changing operations.
- [ ] Add security headers (CSP, HSTS, X-Frame-Options) to web responses.
- [ ] Implement automated security tests: ciphertext tampering, wrong key, IDOR, replay.
- [ ] Add input sanitization review for all MCP/REST inputs.
- [ ] Document threat model in `docs/THREAT_MODEL.md`.

### 2.4 Testing and quality

- [ ] Add contract tests for `IMemoryRepository` using an in-memory adapter.
- [ ] Add integration tests for MCP and REST endpoints.
- [ ] Add a cross-client end-to-end test (write from A, read/update from B).
- [ ] Reach ≥ 80 % logical test coverage.
- [ ] Add GitHub Actions CI/CD for check, test, and typecheck on PRs.

### 2.5 Export and portability foundation

- [ ] Implement versioned JSON export endpoint with encrypted-by-default option.
- [ ] Implement import endpoint with validation and duplicate handling.
- [ ] Define `.pmos` format specification.
- [ ] Add CLI script `scripts/export.js` and `scripts/import.js`.

### 2.6 Documentation

- [ ] Update README with new setup wizard instructions.
- [ ] Create `docs/INSTALL.md` for Cloud Advanced mode.
- [ ] Create `docs/ARCHITECTURE.md` with current and target diagrams.
- [ ] Create `docs/THREAT_MODEL.md`.

---

## v0.3 — Universal AI Connectivity

Goal: make connecting ChatGPT, Claude, Codex, and custom agents trivially easy.

- [ ] MCP connection assistant in web panel.
  - Generate per-client connection snippets.
  - Show exact OAuth settings for ChatGPT web.
  - Show exact config for Claude Desktop / Claude Code / Codex.
- [ ] Improve OAuth discovery metadata compatibility.
- [ ] Add health/connectivity check endpoint for clients.
- [ ] Add universal agent instructions file downloadable per client.
- [ ] Validate MCP tool schemas against official SDK examples.
- [ ] Add OpenAPI generation from code or keep spec synchronized.

---

## v0.4 — Personal Context Firewall

Goal: fine-grained governance over what each agent can see or modify.

- [ ] Per-namespace permissions for clients.
- [ ] Per-category and per-subcategory restrictions.
- [ ] Field-level redaction where valuable.
- [ ] Purpose declaration for context requests (logged, not trusted blindly).
- [ ] Configurable human approval gate for sensitive writes.
- [ ] Time-bounded access grants.
- [ ] Improved audit log UI with filtering.

---

## v0.5 — Trusted Knowledge Engine

Goal: transform memories into verifiable, structured knowledge.

- [ ] Knowledge type taxonomy (fact, preference, decision, event, inventory, etc.).
- [ ] Provenance and evidence fields.
- [ ] Confidence origin (user-stated, agent-observed, inferred).
- [ ] Semantic deduplication beyond exact key match.
- [ ] Contradiction detection with manual resolution workflow.
- [ ] Temporal relationships and validity tracking.
- [ ] Replaced/superseded memory links.

---

## v0.6 — Intelligent Context Compiler

Goal: deliver the most useful context within token budgets.

- [ ] Token-aware context selection.
- [ ] Configurable ranking weights per signal.
- [ ] MMR-style diversity injection.
- [ ] Budget-aware relational expansion.
- [ ] Query classification (factual, preference, project, etc.).
- [ ] Reproducible benchmarks for retrieval quality.
- [ ] A/B comparison of ranking strategies.

---

## v0.7 — Zero-Friction Deployment (Cloud Simple with D1)

Goal: one-click deployment on Cloudflare only, no external database account.

- [ ] Evaluate D1 quotas and vector limitations.
- [ ] Design D1 schema without vector search or with optional Vectorize.
- [ ] Implement `D1MemoryStore` adapter.
- [ ] Implement `D1AuditStore` adapter.
- [ ] Implement `D1ClientStore` adapter.
- [ ] Implement `D1JobQueue` adapter.
- [ ] Add `wrangler.toml` profile for D1 mode.
- [ ] Update setup script to deploy D1 automatically.
- [ ] Run contract tests against D1 in CI.
- [ ] Document D1 limitations honestly.

---

## v0.8 — Pluggable Infrastructure

Goal: enable engineers to swap storage, embeddings, and runtime.

- [ ] Refactor `IMemoryRepository` into smaller ports (`MemoryStore`, `ClientStore`, `AuditStore`, `EmbeddingIndex`, `JobQueue`).
- [ ] Implement in-memory adapters for unit/contract testing.
- [ ] Implement SQLite adapter for local mode.
- [ ] Implement PostgreSQL + pgvector adapter.
- [ ] Implement Node.js runtime entry point.
- [ ] Implement Docker wrapper.
- [ ] Implement Ollama embedding provider.
- [ ] Implement OpenAI embedding provider.
- [ ] Implement local owner-secret auth provider.
- [ ] Add universal config loader (YAML/JSON) validated by Zod.
- [ ] Document how to create a new adapter.

---

## v0.9 — Production Open Source

Goal: professional project ready for community use.

- [ ] Public documentation site (Starlight or similar).
- [ ] Versioned releases and changelog.
- [ ] Automated security dependency updates.
- [ ] Security policy and responsible disclosure.
- [ ] Demo instance with synthetic data.
- [ ] Benchmark suite published with results.
- [ ] Contribution guidelines.
- [ ] Code of conduct.

---

## v1.0 — Open Personal Memory Platform

Goal: a mature, widely usable personal memory platform.

- [ ] Stable MCP and REST API contracts.
- [ ] All three deployment modes documented and tested.
- [ ] Complete `.pmos` portability workflow.
- [ ] Proven cross-client interoperability.
- [ ] Zero-cost operation verified with real usage benchmarks.
- [ ] Community-ready documentation and onboarding.

---

## Immediate next steps (approved to start)

The following tasks are low-risk, high-value, and do not require architectural refactoring:

1. Finish web panel hardening (loading states, mobile layout, provenance, dashboard).
2. Improve setup script with pre-flight checks, real subdomain detection, and one-time owner token.
3. Add contract tests for the existing repository with an in-memory adapter.
4. Add MCP/REST integration tests.
5. Implement encrypted-by-default export/import.
6. Add GitHub Actions CI.
7. Document threat model and install guide.

These prepare the ground for v0.3+ without destabilizing v0.1.
