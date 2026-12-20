# Personal Memory OS

Sistema de memoria personal universal, persistente, portable y de propiedad exclusiva, accesible desde cualquier agente de IA mediante MCP remoto y API REST. Desplegado en Cloudflare Workers Free con TiDB Cloud Starter y KV.

URL pública: `https://personal-memory-os.saltonube99.workers.dev`

## Estado

- Código implementado y validado con `npm run check`.
- Infraestructura creada en Cloudflare (Worker, KV, AI binding, secrets criptográficos).
- Base de datos TiDB Cloud Starter conectada y migrada.
- Motor de recuperación híbrida: estructural + léxica + relacional + semántica opcional.
- Embeddings desactivados por defecto; se activan con `EMBEDDINGS_ENABLED=true`.

## Arquitectura

```
                    Cloudflare Worker
   /mcp (MCP Streamable HTTP)      /api/v1 (REST)      /web (panel)      /auth (OAuth)
            │                          │                  │                  │
            └──────────────────────────┴──────────────────┘                  │
                         │                                                   │
     SearchService (híbrido: estructural, léxico, relacional, semántico)     │
                         │                                                   │
       MemoryService ─ ContextService ─ AuditService                         │
                         │                                                   │
                 Crypto Service (AES-256-GCM)                                │
                         │                                                   │
        ┌────────────────┼────────────────┬─────────────┐                    │
        ▼                ▼                ▼             ▼                    │
   TiDB Cloud     Cloudflare KV      Workers Secrets  Workers AI        GitHub OAuth
   (MySQL-compatible, vector search)
```

## Stack

- TypeScript estricto
- Cloudflare Workers Free + KV + Workers AI (binding opcional)
- TiDB Cloud Starter (MySQL-compatible, vector search incluido, 0 € dentro de la cuota gratuita)
- MCP SDK v2 (`@modelcontextprotocol/server`)
- Hono
- Zod v4
- Web Crypto API
- Jose (JWT)
- Vitest

## Motor de recuperación híbrida

`SearchService` combina cuatro fuentes de relevancia mediante Reciprocal Rank Fusion:

1. **Estructural**: filtros SQL por namespace, categoría, subcategoría, etiquetas, estado, etc.
2. **Léxica**: coincidencia de palabras en `logical_key`, `title_plain` y `source`.
3. **Relacional**: expansión limitada de vecinos mediante `memory_relationships`.
4. **Semántica** (opcional): embeddings `bge-m3` via Workers AI + `VEC_COSINE_DISTANCE` en TiDB vector search.

La búsqueda semántica está desactivada por defecto y solo indexa memorias con `sensitivityLevel: low`. Las consultas y contenidos sensibles nunca se envían a Workers AI.

## Seguridad

- Cifrado AES-256-GCM de contenidos, títulos sensibles e historial.
- Nonce aleatorio de 96 bits por operación.
- AAD vincula ciphertext con id de registro y versión.
- Claves en Workers Secrets; versión de clave soporta rotación.
- OAuth 2.0 con GitHub; acceso restringido a un único `ALLOWED_GITHUB_USER_ID`.
- Scopes `memory:read`, `memory:write`, `memory:admin`.
- Rate limiting por IP con KV.
- SQL parametrizado; sin ejecución SQL arbitraria.
- Embeddings tratados como datos derivados sensibles; solo para contenido `low` y con consentimiento explícito de activación.

Metadatos visibles en TiDB Cloud: id, namespace, category, subcategory, logical_key (metadatos de baja sensibilidad), tags, source, sensitivity_level, confidence_level, fechas, status, version. Contenidos cifrados antes de salir del Worker.

## Configuración local

```bash
nvm use 20 # o 24
npm install
cp .dev.vars.example .dev.vars
# Rellena .dev.vars con DATABASE_URL y demás secrets
npm run check
```

## Crear base de datos TiDB Cloud Starter

1. Ve a [TiDB Cloud](https://tidbcloud.com) e inicia sesión.
2. Crea un cluster **TiDB Cloud Starter** (MySQL-compatible).
3. Selecciona una región europea si está disponible.
4. Asegúrate de que el **Spending Limit** está en **0 USD**.
5. Crea la base de datos `personal_memory_os` y un usuario exclusivo para la aplicación con permisos mínimos (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE`, `INDEX`, `DROP`, `ALTER`).
6. Guarda la cadena de conexión pública (`mysql://...`).
7. Añádela como secret:

```bash
npx wrangler secret put DATABASE_URL
```

Y en local:

```bash
# Edita .dev.vars
DATABASE_URL=mysql://usuario:password@host.gateway.cloudtifregion.com:4000/personal_memory_os
```

## Migraciones

Aplicar en local (usa DATABASE_URL de .dev.vars):

```bash
npm run db:migrate
```

Aplicar en producción (usa el secret de Wrangler):

```bash
npx wrangler secret put DATABASE_URL
npm run db:migrate
```

Las migraciones son idempotentes y registran su versión en `schema_migrations`.

## Despliegue

### 1. Recursos creados

- KV namespace `AUTH_KV` (`b52f888c7a1242cd8594932f2fb2672d`)
- Worker `personal-memory-os` en `https://personal-memory-os.saltonube99.workers.dev`
- AI binding `AI`
- Cron trigger cada 10 minutos para `embedding_jobs`
- Secrets: `DATABASE_URL`, `ENCRYPTION_KEY`, `SEARCH_HMAC_KEY`, `JWT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ALLOWED_GITHUB_USER_ID`

### 2. Configurar GitHub OAuth App

1. Ve a GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Application name: `Personal Memory OS`
3. Homepage URL: `https://personal-memory-os.saltonube99.workers.dev`
4. Authorization callback URL: `https://personal-memory-os.saltonube99.workers.dev/auth/github/callback`
5. Registra la app y copia Client ID y Client Secret.
6. Obtén tu GitHub user ID: `curl https://api.github.com/users/<tu-usuario>` → campo `id`.

Configura los secrets si cambian:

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

Abre `https://personal-memory-os.saltonube99.workers.dev/web` e inicia sesión con GitHub.

### Conectar clientes MCP

URL MCP: `https://personal-memory-os.saltonube99.workers.dev/mcp`

Documentos de descubrimiento OAuth:

- `https://personal-memory-os.saltonube99.workers.dev/.well-known/oauth-protected-resource`
- `https://personal-memory-os.saltonube99.workers.dev/.well-known/oauth-protected-resource/mcp`
- `https://personal-memory-os.saltonube99.workers.dev/.well-known/oauth-authorization-server`

Para ChatGPT connector, selecciona "Use your own OAuth client credentials" e introduce el Client ID/Secret generado en el panel web.

Véase `docs/MCP.md` para configuración específica de ChatGPT, Claude, Codex, etc.

### API REST

Documentación OpenAPI/Swagger disponible en `openapi.yaml`. Endpoints principales:

- `GET/POST /api/v1/memories`
- `GET/PATCH/DELETE /api/v1/memories/:id`
- `POST /api/v1/search`
- `POST /api/v1/context`
- `GET /api/v1/categories`
- `GET /api/v1/clients`
- `GET /api/v1/audit`

## Activar búsqueda semántica (opcional)

1. Confirma que el modelo y la política de privacidad de Workers AI son aceptables para tu caso.
2. Establece la variable:

```bash
npx wrangler vars put EMBEDDINGS_ENABLED --value true
```

3. Opcionalmente ajusta `EMBEDDINGS_DAILY_BUDGET` (por defecto 5000 embeddings/día).
4. Los embeddings se generan sincrónicamente al crear/actualizar memorias `low`; si fallan, se encolan en `embedding_jobs` y se reintentan cada 10 minutos via Cron trigger.

## Benchmarks

Script de benchmark sintético contra TiDB Cloud:

```bash
node scripts/benchmark.js --count 100 --cleanup
```

Aviso: consume RU de tu cuota gratuita. Empieza con recuentos pequeños.

## Tests

```bash
npm run check   # tsc + lint + tests
npm run test    # solo tests
```

## Costes y límites

Todo el stack usa capas gratuitas:

- **Cloudflare Workers Free**: 100.000 requests/día, 10 ms CPU/invocación.
- **Cloudflare KV Free**: 100 K reads/día, 1 K writes/día, 1 GB storage.
- **Cloudflare Workers AI Free**: cuota limitada en neurons/día; embeddings desactivados por defecto para evitar consumo involuntario.
- **TiDB Cloud Starter Free**: 5 GiB row storage, 5 GiB columnar storage, 50 M RU/mes por instancia (hasta 5 instancias gratuitas por organización); incluye vector search.

Coste previsto: **0 €/mes** dentro de los límites gratuitos. Si se agotan las RU, TiDB throttleará la instancia hasta el mes siguiente; no genera cargo si el spending limit es 0 USD. La búsqueda semántica tiene un presupuesto diario configurable (`EMBEDDINGS_DAILY_BUDGET`) y se degrada gracefulmente si se agota.

## Backups y portabilidad

Véase `docs/BACKUPS.md`.

## Instrucciones para agentes

Véase `AGENTS_INSTRUCTIONS.md`.

## Licencia

Proyecto privado. Uso exclusivo del propietario.
