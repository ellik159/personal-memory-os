# Design — Personal Memory OS

## Arquitectura

```
┌─────────────────────────────────────────────────────────────┐
│                    Cloudflare Worker                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │  /mcp    │  │ /api/v1  │  │   /web   │  │  /auth   │   │
│  │  MCP     │  │  REST    │  │  Panel   │  │  OAuth   │   │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘   │
│       └──────────────┴─────────────┴─────────────┘          │
│                         │                                   │
│              ┌──────────┴──────────┐                        │
│              │  Business Services  │                        │
│              │  memory / context   │                        │
│              │  audit / auth       │                        │
│              └──────────┬──────────┘                        │
│                         │                                   │
│              ┌──────────┴──────────┐                        │
│              │   Crypto Service    │                        │
│              │   AES-256-GCM       │                        │
│              └──────────┬──────────┘                        │
│                         │                                   │
│       ┌─────────────────┼─────────────────┐                 │
│       ▼                 ▼                 ▼                 │
│   TiDB Cloud      Cloudflare KV      Workers Secrets       │
│   (datos cifrados) (OAuth sessions)  (claves AES)          │
└─────────────────────────────────────────────────────────────┘
```

## Capas desacopladas

1. **Servidor MCP remoto** (`src/mcp.ts`): transporte Streamable HTTP, registro de herramientas, validación Zod.
2. **API REST** (`src/api.ts`): Hono router versionado, controladores delegan en servicios.
3. **Servicio de memoria** (`src/services/memory.ts`): reglas de negocio, versionado, deduplicación, contradicciones.
4. **Servicio de contexto** (`src/services/context.ts`): búsqueda por metadatos + descifrado acotado.
5. **Repositorio TiDB Cloud** (`src/repositories/tidb.ts`): SQL parametrizado MySQL-compatible, esquema en migraciones. `src/db.ts` actúa como factory desacoplada.
6. **Servicio de cifrado** (`src/crypto.ts`): Web Crypto API, nonces, AAD, key version.
7. **Auth** (`src/auth.ts`): OAuth GitHub, JWT propios, scopes, permisos por cliente.
8. **Panel web** (`src/web.ts`): HTML/JS ligero servido desde el Worker.

## Esquema de datos (TiDB Cloud MySQL-compatible)

- `memories`: metadatos + ciphertext del contenido.
- `memory_versions`: historial cifrado de cada memoria.
- `memory_relationships`: relaciones entre memorias.
- `memory_events`: eventos de auditoría.
- `clients`: agentes/clientes autorizados.
- `permissions`: ACL por cliente.
- `audit_logs`: registro de operaciones (sin datos sensibles).

## Cifrado

- Algoritmo: AES-256-GCM vía `SubtleCrypto`.
- Nonce: 96 bits aleatorios por operación.
- AAD: versión de clave + id de memoria + id de versión.
- Claves: `ENCRYPTION_KEY` en Workers Secrets; `KEY_VERSION` como env var.
- Metadatos visibles: id, namespace, categoría, subcategoría, key, título (opcionalmente cifrado si sensibilidad=high), tags, fuente, sensibilidad, confianza, fechas, estado, versión, relaciones.
- Contenido, historial y títulos de alta sensibilidad se cifran.

## Autenticación

- OAuth 2.0 con GitHub como IdP.
- Flujo authorization code + PKCE.
- Tokens propios JWT firmados con `JWT_SECRET` (Workers Secret) y `AUTH_KV` para sesiones/state.
- Verificación de `ALLOWED_GITHUB_USER_ID` para restringir acceso.
- Scopes: `memory:read`, `memory:write`, `memory:admin`.
- Rate limiting por IP y por cliente con KV.

## Búsqueda

- Búsqueda exacta por key, namespace, categoría, subcategoría, tags (índices TiDB).
- Para búsquedas sensibles: índices ciegos HMAC con clave derivada (`SEARCH_HMAC_KEY`).
- `get_context` descifra solo candidatos acotados y respeta presupuesto de tokens.
- Sin índices FTS con texto personal descifrado. Sin embeddings en v1.

## Portabilidad

- Exportación JSON con schema version.
- Backup cifrado por defecto; legible bajo confirmación explícita.
- Migraciones SQL documentadas para SQLite/PostgreSQL.
