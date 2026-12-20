# Requirements — Personal Memory OS

## Goal

A single, persistent, portable, and exclusively owner-controlled personal information source, queryable and updatable from any AI agent (ChatGPT, Claude, Codex, local models, third-party APIs) via remote MCP and a versioned REST API.

## Constraints

- Target cost: 0 €/month.
- Free-tier services only.
- No VPS, permanent servers, or Docker in production.
- Works even when the user's computer is off.
- Strict TypeScript, Zod, Vitest.
- Cloudflare Workers Free + KV.
- TiDB Cloud Starter as the main database (MySQL-compatible, free tier).
- Compatible with remote MCP Streamable HTTP.
- No dependency on a specific LLM provider.

## Functional requirements

1. **Flexible memory:** arbitrary categories and subcategories; required fields (id, namespace, category, subcategory, key, title, content, tags, source, sensitivity, confidence, dates, status, version, relationships).
2. **Memory types:** structured, historical, preferences, lists, inventories, decisions, events.
3. **Operations:** CRUD, metadata search, version history, deduplication, contradiction detection, relationships.
4. **Remote MCP server** at `/mcp` with tools: `get_profile`, `get_memory`, `search_memory`, `get_context`, `save_memory`, `update_memory`, `forget_memory`, `list_categories`, `list_memories`, `get_memory_history`, `add_relationship`.
5. **Versioned REST API** `/api/v1` with equivalent operations and OpenAPI documentation.
6. **Private web panel** for administration, search, import/export, audit, and client management.
7. **OAuth authentication** with GitHub, scopes (read, write, admin), per-client permissions, and sensitivity restrictions.
8. **Application encryption** AES-256-GCM with unique nonce, AAD, and key rotation.
9. **Context recovery** by metadata and controlled decryption of candidates, with context budget.
10. **Export/import** versioned JSON, encrypted by default, readable upon explicit request.

## Non-functional requirements

- Latency < 500 ms for typical operations.
- Persistence in TiDB Cloud with application-level content encryption.
- Structured logs without sensitive data.
- Unit and integration tests ≥ 80 % logical coverage.
- Security, backup, API, and MCP integration documentation.
