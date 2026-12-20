# AGENTS.md — Personal Memory OS

## Inviolable rules

1. **Security first.** Never log decrypted values, keys, or secrets. All secrets live in `wrangler secret` or GitHub Secrets.
2. **Zero euro cost.** Use free tiers of Cloudflare (Workers Free, KV Free) and TiDB Cloud Starter (5 free instances, 5 GiB row storage, 5 GiB columnar storage, 50 M RU/month per instance). Do not activate paid services without explicit authorization.
3. **Offline determinism.** Tests run without internet using the Vitest runtime and TiDB repository mocks.
4. **Typed code.** TypeScript in strict mode. Zod for input validation.
5. **Single source of truth.** Every change must pass `npm run check` before being considered done.
6. **No permanent servers.** Only Cloudflare Workers serverless.
7. **Portability.** Versioned JSON export/import and documented schema to migrate to SQLite/PostgreSQL. The persistence layer is decoupled through `IMemoryRepository`.
8. **Do not invent cryptography.** Use the Web Crypto API (AES-256-GCM) with random nonces and AAD.
9. **No personal data in tests.** Use synthetic data until security controls are verified.
10. **Authentication != authorization.** Signing in with GitHub does not grant access; identity and permissions are verified on every operation.
11. **Owner database.** Personal data is encrypted before being sent to TiDB Cloud. The encryption key never leaves Cloudflare Workers Secrets.
12. **No arbitrary SQL.** Do not expose MCP tools or REST endpoints that allow free SQL execution.

## Folder structure

```
personal-memory-os/
├── AGENTS.md
├── requirements.md
├── design.md
├── tasks.md
├── package.json
├── tsconfig.json
├── wrangler.toml
├── .gitignore
├── migrations/            # Versioned SQL migrations for TiDB Cloud (MySQL-compatible)
├── src/
│   ├── index.ts           # Worker entry point
│   ├── types.ts           # Shared types and AppEnv
│   ├── crypto.ts          # AES-256-GCM encryption/decryption
│   ├── db.ts              # Mapping functions + createRepository() factory
│   ├── repositories/
│   │   ├── types.ts       # IMemoryRepository interface
│   │   └── tidb.ts        # TiDB Cloud implementation with @tidbcloud/serverless
│   ├── services/
│   │   ├── memory.ts      # Memory management
│   │   ├── search.ts      # Hybrid retrieval engine
│   │   ├── context.ts     # Context recovery
│   │   ├── embedding.ts   # Embedding generation and indexing
│   │   └── audit.ts       # Audit logging
│   ├── auth.ts            # OAuth + authorization
│   ├── mcp.ts             # Remote MCP server (Streamable HTTP)
│   ├── api.ts             # Versioned REST API
│   └── web.ts             # Web admin panel
├── public/                # Static assets for the panel
├── tests/
│   ├── unit/              # Unit tests
│   └── integration/       # Integration tests
└── docs/                  # Additional documentation
```

## Exact commands

- `npm run check` — `tsc --noEmit && npm run lint && vitest run`.
- `npm run lint` — `eslint src tests`.
- `npm run format` — `prettier --write .`.
- `npm run typecheck` — `tsc --noEmit`.
- `npm run test` — `vitest run`.
- `npm run dev` — `wrangler dev`.
- `npm run deploy` — `wrangler deploy`.
- `npm run db:migrate` — applies `migrations/` against TiDB Cloud using `DATABASE_URL`.

## TiDB Cloud notes

- Official driver: `@tidbcloud/serverless` (HTTP over the edge).
- `DATABASE_URL` must be saved as a Workers Secret: `mysql://user:password@host.gateway.cloudtifregion.com:4000/database`.
- Do not use multiple SQL statements in a single execution.
- `COUNT(*)` is returned as a BIGINT string; convert with `Number()`.
- Use `INSERT IGNORE` instead of SQLite's `INSERT OR IGNORE`.
- Use positional `?` parameters (no numeric indices).
