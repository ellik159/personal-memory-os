# Personal Memory OS

A universal, persistent, portable, and owner-controlled personal memory system, accessible from any AI agent via remote MCP and a versioned REST API. Runs on the free tiers of Cloudflare Workers and TiDB Cloud.

## Status

- Code implemented and validated with `npm run check`.
- Infrastructure deploys on Cloudflare (Worker, KV, AI binding, cryptographic secrets).
- TiDB Cloud Starter database connected and migrated.
- Hybrid retrieval engine: structural + lexical + relational + optional semantic search.
- Embeddings disabled by default; enable only after reviewing privacy/cost implications.

## Architecture

```
                    Cloudflare Worker
   /mcp (MCP Streamable HTTP)      /api/v1 (REST)      /web (admin panel)      /auth (OAuth)
            │                          │                     │                       │
            └──────────────────────────┴─────────────────────┘                       │
                         │                                                           │
     SearchService (hybrid: structural, lexical, relational, semantic)                │
                         │                                                           │
       MemoryService ─ ContextService ─ AuditService                                 │
                         │                                                           │
                 Crypto Service (AES-256-GCM)                                        │
                         │                                                           │
        ┌────────────────┼────────────────┬─────────────┐                           │
        ▼                ▼                ▼             ▼                           │
   TiDB Cloud     Cloudflare KV      Workers Secrets  Workers AI              GitHub OAuth
   (MySQL-compatible, vector search)
```

## Stack

- Strict TypeScript
- Cloudflare Workers Free + KV + optional Workers AI
- TiDB Cloud Starter (MySQL-compatible, includes vector search)
- MCP SDK v2 (`@modelcontextprotocol/server`)
- Hono
- Zod v4
- Web Crypto API
- Jose (JWT)
- Vitest

## Hybrid retrieval engine

`SearchService` combines four relevance signals using Reciprocal Rank Fusion:

1. **Structural**: SQL filters by namespace, category, subcategory, tags, status, etc.
2. **Lexical**: word matches on `logical_key`, `title_plain`, and `source`.
3. **Relational**: limited neighbor expansion through `memory_relationships`.
4. **Semantic** (optional): `bge-m3` embeddings via Workers AI + `VEC_COSINE_DISTANCE` on TiDB vector search.

Semantic search is disabled by default and only indexes memories with `sensitivityLevel: low`. Sensitive queries and contents are never sent to Workers AI.

## Security

- AES-256-GCM encryption for contents, sensitive titles, and history.
- Random 96-bit nonce per operation.
- AAD binds ciphertext to record id and version.
- Keys live in Workers Secrets; key versioning supports rotation.
- GitHub OAuth 2.0 restricted to a single `ALLOWED_GITHUB_USER_ID`.
- Scopes: `memory:read`, `memory:write`, `memory:admin`.
- IP-based rate limiting with KV.
- Parameterized SQL; no arbitrary SQL execution exposed.
- Embeddings are treated as derived sensitive data; only `low`-sensitivity content is indexed.
- Audit logs are automatically purged after `AUDIT_RETENTION_DAYS` (default 120 days).

Visible metadata in TiDB Cloud: id, namespace, category, subcategory, logical_key, tags, source, sensitivity_level, confidence_level, dates, status, version. All contents are encrypted before leaving the Worker.

## Quick start

The fastest way to deploy your own instance:

```bash
nvm use 20 # or 24
npm install
npx wrangler login
node scripts/setup.js
```

The script will:

1. Create a Cloudflare KV namespace.
2. Generate cryptographic secrets (`ENCRYPTION_KEY`, `SEARCH_HMAC_KEY`, `JWT_SECRET`).
3. Show the secrets on screen and save a backup to `.secrets.backup.json`.
4. Ask for your TiDB Cloud connection URL.
5. Ask for your GitHub OAuth App credentials and allowed GitHub user ID.
6. Upload all secrets to Wrangler.
7. Deploy the Worker.
8. Apply database migrations.

**Critical:** if you lose `ENCRYPTION_KEY`, your encrypted memories are permanently irrecoverable. Store the secrets from `.secrets.backup.json` in a password manager and keep an offline copy.

You still need to manually create:

- A **TiDB Cloud Serverless** cluster (free tier) and application user.
- A **GitHub OAuth App** for authentication.

Replace `<your-worker-name>` and `<your-subdomain>` in the examples below with your actual Cloudflare values.

## Local setup

```bash
nvm use 20 # or 24
npm install
cp .dev.vars.example .dev.vars
# Fill .dev.vars with DATABASE_URL and other secrets
npm run check
```

## Create a TiDB Cloud Starter database

1. Go to [TiDB Cloud](https://tidbcloud.com) and sign in.
2. Create a **TiDB Cloud Serverless** cluster (MySQL-compatible, free tier).
3. Select a region close to you.
4. Ensure the **Spending Limit** is set to **0 USD**.
5. Create the database `personal_memory_os` and an application user with minimal privileges (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `INDEX`, `DROP`, `ALTER`).
6. Save the public connection string (`mysql://...`).

## Migrations

Apply locally (uses `.dev.vars`):

```bash
npm run db:migrate
```

Apply in production (uses Wrangler secret):

```bash
npm run db:migrate
```

Migrations are idempotent and track their version in `schema_migrations`.

## Manual deployment

If you prefer not to use `scripts/setup.js`:

1. Copy `wrangler.toml.example` to `wrangler.toml` and fill in your values.
2. Create the KV namespace:
   ```bash
   npx wrangler kv:namespace create AUTH_KV
   ```
3. Set all required secrets:
   ```bash
   npx wrangler secret put DATABASE_URL
   npx wrangler secret put ENCRYPTION_KEY
   npx wrangler secret put SEARCH_HMAC_KEY
   npx wrangler secret put JWT_SECRET
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   npx wrangler secret put ALLOWED_GITHUB_USER_ID
   ```
4. Deploy:
   ```bash
   npm run deploy
   ```
5. Apply migrations:
   ```bash
   npm run db:migrate
   ```

## GitHub OAuth App

1. Go to GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Application name: `Personal Memory OS`
3. Homepage URL: `https://<your-worker-name>.<your-subdomain>.workers.dev`
4. Authorization callback URL: `https://<your-worker-name>.<your-subdomain>.workers.dev/auth/github/callback`
5. Register and copy Client ID and Client Secret.
6. Get your GitHub user ID: `curl https://api.github.com/users/<your-username>` → field `id`.

## Usage

### Web panel

Open `https://<your-worker-name>.<your-subdomain>.workers.dev/web` and sign in with GitHub.

### Connect MCP clients

MCP URL: `https://<your-worker-name>.<your-subdomain>.workers.dev/mcp`

OAuth discovery documents:

- `/.well-known/oauth-protected-resource`
- `/.well-known/oauth-protected-resource/mcp`
- `/.well-known/oauth-authorization-server`

For the ChatGPT connector, choose "Use your own OAuth client credentials" and enter the Client ID/Secret generated in the web panel.

See `docs/MCP.md` for detailed configuration of ChatGPT, Claude, Codex, and custom agents.

### REST API

Main endpoints:

- `GET/POST /api/v1/memories`
- `GET/PATCH/DELETE /api/v1/memories/:id`
- `POST /api/v1/search`
- `POST /api/v1/context`
- `GET /api/v1/categories`
- `GET /api/v1/clients`
- `GET /api/v1/audit`

## Enable semantic search

Semantic search is controlled by the variable:

```bash
# Disable (default)
EMBEDDINGS_ENABLED=false

# Enable
EMBEDDINGS_ENABLED=true
```

In Wrangler v3, edit `wrangler.toml` and redeploy:

```toml
[vars]
EMBEDDINGS_ENABLED = "true"
EMBEDDINGS_DAILY_BUDGET = "5000"
```

Embeddings are generated synchronously on create/update for `low`-sensitivity memories. On failure, they are enqueued in `embedding_jobs` and retried every 10 minutes via Cron trigger.

## Benchmarks

Synthetic benchmark against TiDB Cloud:

```bash
node scripts/benchmark.js --count 100 --cleanup
```

Embedding benchmark:

```bash
# Set BASE_URL in scripts/embedding-benchmark.js to your deployed URL
node scripts/embedding-benchmark.js
```

Warning: these consume RU from your free quota; start with small counts.

## Tests

```bash
npm run check   # tsc + lint + tests
npm run test    # tests only
```

## Costs and limits

Everything runs on free tiers:

- **Cloudflare Workers Free**: 100,000 requests/day, 10 ms CPU/invocation.
- **Cloudflare KV Free**: 100K reads/day, 1K writes/day, 1GB storage.
- **Cloudflare Workers AI Free**: limited neurons/day; embeddings are disabled by default and budgeted when enabled.
- **TiDB Cloud Starter Free**: 5 GiB row storage, 5 GiB columnar storage, 50M RU/month per instance; includes vector search.

Expected cost: **0 €/month** within free limits. If RU runs out, TiDB throttles the instance until the next month; no charge if the spending limit is 0 USD. Semantic search has a configurable daily budget (`EMBEDDINGS_DAILY_BUDGET`) and degrades gracefully if exhausted.

## Backups and portability

See `docs/BACKUPS.md`.

## Agent instructions

See `docs/AGENT_INSTRUCTIONS.md`.

## License

MIT. See [LICENSE](LICENSE).
