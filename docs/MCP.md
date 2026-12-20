# Guía de conexión MCP

## Endpoint

```
https://personal-memory-os.saltonube99.workers.dev/mcp
```

Transporte: Streamable HTTP (especificación MCP 2025-06-18).
Autenticación: OAuth 2.0 con GitHub o Bearer token JWT de cliente.

## Discovery OAuth

- `GET https://personal-memory-os.saltonube99.workers.dev/.well-known/oauth-protected-resource`
- `GET https://personal-memory-os.saltonube99.workers.dev/.well-known/oauth-protected-resource/mcp`
- `GET https://personal-memory-os.saltonube99.workers.dev/.well-known/oauth-authorization-server`

## Obtener un token de cliente

1. Inicia sesión en el panel web con GitHub: `https://personal-memory-os.saltonube99.workers.dev/web`
2. Ve a la pestaña "Agentes".
3. Crea un cliente con los scopes necesarios (`memory:read`, `memory:write`).
4. Pulsa "Generar secret" y copia el token mostrado.

## Clientes soportados

### ChatGPT web

1. Crea un cliente en el panel web y anota el `Client ID` y `Client Secret`.
2. En ChatGPT → Settings → Apps → Build a GPT / Custom MCP connector.
3. URL del servidor MCP: `https://personal-memory-os.saltonube99.workers.dev/mcp`
4. Selecciona "Use your own OAuth client credentials".
5. Introduce:
   - Callback URL: la que te indica ChatGPT.
   - OAuth client ID: tu `Client ID`.
   - OAuth client secret: tu `Client Secret`.
   - Token endpoint auth method: `client_secret_post`.
6. Scopes por defecto: `mcp`, `memory:read`, `memory:write`.
7. Guarda y autoriza el conector.

### Claude web

Configura un conector personalizado con la URL MCP y el token de cliente en el header `Authorization: Bearer <token>`.

### Claude Code / Claude Desktop

Claude Desktop soporta principalmente stdio. Para MCP remoto, usa un proxy local o configura el servidor MCP remoto si la versión lo soporta.

### Codex / OpenAI Responses API

Configura el endpoint MCP remoto en la API de Responses o en el cliente Codex.

### Agentes propios

Usa `@modelcontextprotocol/client`:

```ts
import { Client } from '@modelcontextprotocol/client';

const client = new Client({ name: 'my-agent', version: '1.0.0' });
await client.connect(
  new WebStandardStreamableHTTPClientTransport(
    new URL('https://personal-memory-os.saltonube99.workers.dev/mcp'),
    { authProvider: { getBearerToken: async () => '<token>' } }
  )
);
```

## Herramientas disponibles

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

## Permisos

- `memory:read`: lectura.
- `memory:write`: creación, actualización, olvido, relaciones.
- `memory:admin`: gestión de clientes y auditoría.

Cada cliente tiene un nivel máximo de sensibilidad (`low`, `medium`, `high`, `critical`).
