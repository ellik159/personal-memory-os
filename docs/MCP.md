# Guía de conexión MCP

## Endpoint

```
https://personal-memory-os.<tu-subdominio>.workers.dev/mcp
```

Transporte: Streamable HTTP (especificación MCP 2025-06-18).
Autenticación: Bearer token JWT.

## Obtener un token

1. Inicia sesión en el panel web con GitHub.
2. Ve a la pestaña "Agentes".
3. Crea un cliente con los scopes necesarios.
4. El token se muestra al crearlo (en v1 el token se genera en el servidor; en la UI actual se requiere añadir endpoint de emisión de token).

> Nota: en la primera versión, los tokens de cliente se generan mediante el endpoint MCP `create_client` (admin) o manualmente firmando un JWT con `JWT_SECRET`. Se recomienda añadir un endpoint web/API para emitir tokens de cliente de forma segura.

## Clientes soportados

### ChatGPT web

Usa el conector MCP personalizado (disponible cuando OpenAI habilite MCP remoto):

- URL: `https://personal-memory-os.<tu-subdominio>.workers.dev/mcp`
- Header: `Authorization: Bearer <token>`

### Claude web

Configura un conector personalizado con la URL MCP y el token.

### Claude Code / Claude Desktop

Claude Desktop actualmente soporta principalmente stdio. Para MCP remoto, usa un proxy local o configura el servidor MCP remoto si la versión lo soporta.

### Codex / OpenAI Responses API

Configura el endpoint MCP remoto en la API de Responses o en el cliente Codex.

### Agentes propios

Usa `@modelcontextprotocol/client`:

```ts
import { Client } from '@modelcontextprotocol/client';

const client = new Client({ name: 'my-agent', version: '1.0.0' });
await client.connect(
  new WebStandardStreamableHTTPClientTransport(
    new URL('https://personal-memory-os.<tu-subdominio>.workers.dev/mcp'),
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
