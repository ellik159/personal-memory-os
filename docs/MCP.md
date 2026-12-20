# MCP Connection Guide

## Endpoint

```
https://<your-worker-name>.<your-subdomain>.workers.dev/mcp
```

Transport: Streamable HTTP (MCP specification 2025-06-18).
Authentication: OAuth 2.0 with GitHub, or a JWT client Bearer token.

## OAuth discovery

- `GET https://<your-worker-name>.<your-subdomain>.workers.dev/.well-known/oauth-protected-resource`
- `GET https://<your-worker-name>.<your-subdomain>.workers.dev/.well-known/oauth-protected-resource/mcp`
- `GET https://<your-worker-name>.<your-subdomain>.workers.dev/.well-known/oauth-authorization-server`

## Obtaining a client token

1. Sign in to the web panel with GitHub: `https://<your-worker-name>.<your-subdomain>.workers.dev/web`
2. Go to the "Agents" tab.
3. Create a client with the required scopes (`memory:read`, `memory:write`).
4. Click "Generate secret" and copy the displayed token.

## Supported clients

### ChatGPT web

1. Create a client in the web panel and note the `Client ID` and `Client Secret`.
2. In ChatGPT → Settings → Apps → Build a GPT / Custom MCP connector.
3. MCP server URL: `https://<your-worker-name>.<your-subdomain>.workers.dev/mcp`
4. Select "Use your own OAuth client credentials".
5. Enter:
   - Callback URL: the one provided by ChatGPT.
   - OAuth client ID: your `Client ID`.
   - OAuth client secret: your `Client Secret`.
   - Token endpoint auth method: `client_secret_post`.
6. Default scopes: `mcp`, `memory:read`, `memory:write`.
7. Save and authorize the connector.

### Claude web

Configure a custom connector with the MCP URL and the client token in the `Authorization: Bearer <token>` header.

### Claude Code / Claude Desktop

Claude Desktop mainly supports stdio. For remote MCP, use a local proxy or configure the remote MCP server if your version supports it.

### Codex / OpenAI Responses API

Configure the remote MCP endpoint in the Responses API or in the Codex client.

### Custom agents

Use `@modelcontextprotocol/client`:

```ts
import { Client } from '@modelcontextprotocol/client';

const client = new Client({ name: 'my-agent', version: '1.0.0' });
await client.connect(
  new WebStandardStreamableHTTPClientTransport(
    new URL('https://<your-worker-name>.<your-subdomain>.workers.dev/mcp'),
    { authProvider: { getBearerToken: async () => '<token>' } }
  )
);
```

## Available tools

- `get_profile`
- `get_memory`
- `search_memory`
- `get_context`
- `save_memory`
- `update_memory`
- `forget_memory`
- `list_categories`
- `list_memories`
- `get_memory_history`
- `add_relationship`
- `create_client` (admin)

## Permissions

- `memory:read`: read access.
- `memory:write`: create, update, forget, and relationship operations.
- `memory:admin`: client and audit management.

Each client has a maximum sensitivity level (`low`, `medium`, `high`, `critical`).
