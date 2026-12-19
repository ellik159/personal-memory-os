# Personal Memory OS

Sistema de memoria personal universal, persistente, portable y de propiedad exclusiva, accesible desde cualquier agente de IA mediante MCP remoto y API REST. Desplegado en Cloudflare Workers Free con D1 y KV.

## Estado

- Código implementado y validado con `npm run check`.
- Infraestructura base creada en Cloudflare (Worker, D1, KV, secrets criptográficos, migraciones).
- **Pendiente de configuración manual:** subdominio `workers.dev` y OAuth App de GitHub.

## Arquitectura

```
                    Cloudflare Worker
   /mcp (MCP Streamable HTTP)      /api/v1 (REST)      /web (panel)      /auth (OAuth)
            │                          │                  │                  │
            └──────────────────────────┴──────────────────┘                  │
                         │                                                   │
              Business Services (memory, context, audit)                     │
                         │                                                   │
                 Crypto Service (AES-256-GCM)                                │
                         │                                                   │
        ┌────────────────┼────────────────┐                                  │
        ▼                ▼                ▼                                  │
   Cloudflare D1   Cloudflare KV      Workers Secrets                    GitHub OAuth
```

## Stack

- TypeScript estricto
- Cloudflare Workers Free + D1 + KV
- MCP SDK v2 (`@modelcontextprotocol/server`)
- Hono
- Zod v4
- Web Crypto API
- Jose (JWT)
- Vitest

## Seguridad

- Cifrado AES-256-GCM de contenidos, títulos sensibles e historial.
- Nonce aleatorio de 96 bits por operación.
- AAD vincula ciphertext con id de registro y versión.
- Claves en Workers Secrets; versión de clave soporta rotación.
- OAuth 2.0 con GitHub; acceso restringido a un único `ALLOWED_GITHUB_USER_ID`.
- Scopes `memory:read`, `memory:write`, `memory:admin`.
- Rate limiting por IP con KV.
- SQL parametrizado; sin ejecución SQL arbitraria.

Metadatos visibles en D1: id, namespace, category, subcategory, logical_key (metadatos de baja sensibilidad), tags, source, sensitivity_level, confidence_level, fechas, status, version.

## Configuración local

```bash
nvm use 20 # o 24
npm install
npm run check
```

## Despliegue

### 1. Recursos creados automáticamente

El script ya ha creado:

- D1 database `personal-memory-db` (`43eadc9c-32ce-42e3-baf2-01b1ca55a414`)
- KV namespace `AUTH_KV` (`b52f888c7a1242cd8594932f2fb2672d`)
- Worker `personal-memory-os`
- Secrets: `ENCRYPTION_KEY`, `SEARCH_HMAC_KEY`, `JWT_SECRET`
- Migraciones aplicadas en local y remoto.

### 2. Paso manual obligatorio: subdominio workers.dev

Ve al dashboard de Cloudflare:

```
https://dash.cloudflare.com/7e779594737b355e46aa5e4686d84d76/workers/onboarding
```

Elige un subdominio `workers.dev`. Una vez registrado, ejecuta:

```bash
npm run deploy
```

La URL pública será:

```
https://personal-memory-os.<tu-subdominio>.workers.dev
```

### 3. Configurar GitHub OAuth App

1. Ve a GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Application name: `Personal Memory OS`
3. Homepage URL: `https://personal-memory-os.<tu-subdominio>.workers.dev`
4. Authorization callback URL: `https://personal-memory-os.<tu-subdominio>.workers.dev/auth/github/callback`
5. Registra la app y copia Client ID y Client Secret.
6. Obtén tu GitHub user ID: `curl https://api.github.com/users/<tu-usuario>` → campo `id`.

Configura los secrets:

```bash
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put ALLOWED_GITHUB_USER_ID
```

Redespliega:

```bash
npm run deploy
```

## Uso

### Panel web

Abre `https://personal-memory-os.<tu-subdominio>.workers.dev/web` e inicia sesión con GitHub.

### Conectar clientes MCP

URL MCP: `https://personal-memory-os.<tu-subdominio>.workers.dev/mcp`

Para obtener un token, crea un cliente desde el panel web (Agentes) y usa el token en el header `Authorization: Bearer <token>`.

Véase `docs/MCP.md` para configuración específica de ChatGPT, Claude, Codex, etc.

### API REST

Documentación OpenAPI/Swagger no generada aún. Endpoints principales:

- `GET/POST /api/v1/memories`
- `GET/PATCH/DELETE /api/v1/memories/:id`
- `POST /api/v1/search`
- `POST /api/v1/context`
- `GET /api/v1/categories`
- `GET /api/v1/clients`
- `GET /api/v1/audit`

## Tests

```bash
npm run check   # tsc + lint + tests
npm run test    # solo tests
```

## Costes

Todo el stack usa capas gratuitas de Cloudflare:

- Workers Free: 100.000 requests/día, 10 ms CPU/invocación.
- D1 Free: 5 M rows read/día, 100 K rows write/día, 500 MB/base, 5 GB total.
- KV Free: 100 K reads/día, 1 K writes/día, 1 GB storage.

Coste previsto: **0 €/mes** dentro de los límites gratuitos.

## Backups y portabilidad

Véase `docs/BACKUPS.md`.

## Instrucciones para agentes

Véase `AGENTS_INSTRUCTIONS.md`.

## Licencia

Proyecto privado. Uso exclusivo del propietario.
