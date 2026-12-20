# Security Guide

## Threat model

Personal Memory OS stores the owner's personal information in **TiDB Cloud Starter**. The main threat is unauthorized access to contents by third parties, including cloud operators and potential attackers who gain access to the database. For this reason, personal data is encrypted in the application (Cloudflare Worker) before being sent to TiDB.

## Application encryption

- Algorithm: AES-256-GCM through the Web Crypto API (`crypto.subtle`).
- Master key: 256 random bits, stored in Workers Secrets (`ENCRYPTION_KEY`).
- Nonce: 96 random bits generated with `crypto.getRandomValues` for each operation.
- AAD (Additional Authenticated Data): concatenates `keyVersion`, `memoryId`, and `versionId`.
- Rotation: the `keyVersion` field allows introducing new keys. To rotate, add a new key and migrate records by decrypting with the old key and re-encrypting with the new one.

## What is encrypted

- Content of all memories (`content`).
- Titles of memories with `sensitivityLevel` `high` or `critical`.
- All historical versions.

## What is NOT encrypted

Metadata required for search and authorization:

- id, namespace, category, subcategory, logical_key
- tags, source, sensitivity_level, confidence_level
- status, version, created_at, updated_at
- relationship ids

Titles of `low` and `medium` memories also remain in plain text to facilitate navigation.

## Database

- TiDB Cloud Starter receives only ciphertext and low-sensitivity metadata.
- The connection between Cloudflare Workers and TiDB uses TLS (the `mysql://` protocol over the serverless driver's secure public endpoint).
- `DATABASE_URL` is stored as a Workers Secret and never in the repository.
- Create a dedicated TiDB user for the application with minimal privileges.
- TiDB Cloud admin credentials are not used by the application.

## Authentication

- OAuth 2.0 with GitHub.
- Restricted to a single `ALLOWED_GITHUB_USER_ID`.
- Own JWT tokens signed with `JWT_SECRET` (HS256), audience/issuer `personal-memory-os`, 7-day expiration.

## Authorization

- Scopes: `memory:read`, `memory:write`, `memory:admin`.
- Sensitivity-level restrictions.
- IP-based rate limiting using KV.

## Audit log retention

- Audit logs are kept for a configurable number of days (`AUDIT_RETENTION_DAYS`, default 120 days ≈ 4 months).
- Logs older than the retention period are deleted automatically by a daily Cron trigger.
- An admin can also trigger manual purge from the web panel or via `POST /api/v1/audit/purge`.
- Purge events are themselves logged.

## Secret management

- Never include secrets in the repository.
- Use `wrangler secret put` or GitHub Secrets for CI/CD.
- `scripts/setup.js` generates `ENCRYPTION_KEY`, `SEARCH_HMAC_KEY`, and `JWT_SECRET` and writes a backup to `.secrets.backup.json`.
- **If you lose `ENCRYPTION_KEY`, all encrypted memories are permanently irrecoverable.** Store it in a password manager and in at least one offline backup (for example, paper in a safe).
- Do not store `ENCRYPTION_KEY` together with database backups.
- Rotate `JWT_SECRET` and `ENCRYPTION_KEY` periodically.

## Not zero-knowledge

This system encrypts data at rest in TiDB Cloud, but the application can decrypt it to send it to authorized agents. It is not presented as zero-knowledge or end-to-end encrypted.

## Embeddings and semantic search

- Embeddings are generated only for memories with `sensitivityLevel: low`.
- `medium`, `high`, or `critical` content is never sent to Workers AI.
- Queries are only converted to embeddings if semantic search is enabled.
- Embeddings are stored in TiDB unencrypted; they are treated as derived sensitive data.
- Semantic search is disabled by default (`EMBEDDINGS_ENABLED=false`).
- A configurable daily budget (`EMBEDDINGS_DAILY_BUDGET`) limits neuron consumption.

## Prohibited data

Do not store as memories:

- Passwords.
- Access tokens.
- Private keys.
- Full banking credentials.
- Information subject to specific regulations without the corresponding safeguards.
