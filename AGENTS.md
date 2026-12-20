# AGENTS.md — Personal Memory OS

## Reglas inviolables

1. **Seguridad primero.** Nunca se registran valores descifrados, claves ni secretos. Todo secreto vive en `wrangler secret` o GitHub Secrets.
2. **Coste 0 euros.** Se usan capas gratuitas de Cloudflare (Workers Free, KV Free) y TiDB Cloud Starter (5 instancias gratis, 5 GiB row storage, 5 GiB columnar storage, 50 M RU/mes por instancia). No se activan servicios de pago sin autorización explícita.
3. **Determinismo offline.** Los tests se ejecutan sin internet usando el runtime de Vitest y mocks del repositorio TiDB.
4. **Código tipado.** TypeScript en modo estricto. Zod para validación de entradas.
5. **Un único comando de verdad.** Todo cambio debe pasar `npm run check` antes de considerarse terminado.
6. **Sin servidores permanentes.** Solo Cloudflare Workers serverless.
7. **Portabilidad.** Exportación/importación JSON versionada y esquema documentado para migrar a SQLite/PostgreSQL. La capa de persistencia está desacoplada mediante `IMemoryRepository`.
8. **No inventar criptografía.** Se usa Web Crypto API (AES-256-GCM) con nonces aleatorios y AAD.
9. **No datos personales en tests.** Se usan datos ficticios hasta verificar controles de seguridad.
10. **Autenticación != autorización.** Iniciar sesión con GitHub no concede acceso; se verifica identidad y permisos en cada operación.
11. **Base de datos propietaria.** Los datos personales se cifran antes de enviarse a TiDB Cloud. La clave de cifrado nunca sale de Cloudflare Workers Secrets.
12. **Sin SQL arbitrario.** No se exponen herramientas MCP ni endpoints REST que permitan ejecutar SQL libre.

## Estructura de carpetas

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
├── migrations/            # Migraciones SQL versionadas para TiDB Cloud (MySQL-compatible)
├── src/
│   ├── index.ts           # Entry point del Worker
│   ├── types.ts           # Tipos compartidos y AppEnv
│   ├── crypto.ts          # Cifrado/descifrado AES-256-GCM
│   ├── db.ts              # Funciones de mapping + factory createRepository()
│   ├── repositories/
│   │   ├── types.ts       # Interfaz IMemoryRepository
│   │   └── tidb.ts        # Implementación TiDB Cloud con @tidbcloud/serverless
│   ├── services/
│   │   ├── memory.ts      # Gestión de memorias
│   │   ├── context.ts     # Recuperación de contexto
│   │   └── audit.ts       # Auditoría
│   ├── auth.ts            # OAuth + autorización
│   ├── mcp.ts             # Servidor MCP remoto (Streamable HTTP)
│   ├── api.ts             # API REST versionada
│   └── web.ts             # Panel web de administración
├── public/                # Assets estáticos del panel
├── tests/
│   ├── unit/              # Tests unitarios
│   └── integration/       # Tests de integración
└── docs/                  # Documentación adicional
```

## Comandos exactos

- `npm run check` — `tsc --noEmit && npm run lint && vitest run && npm run typecheck`.
- `npm run lint` — `eslint src tests`.
- `npm run format` — `prettier --write .`.
- `npm run typecheck` — `tsc --noEmit`.
- `npm run test` — `vitest run`.
- `npm run dev` — `wrangler dev`.
- `npm run deploy` — `wrangler deploy`.
- `npm run db:migrate` — aplica `migrations/` contra TiDB Cloud usando `DATABASE_URL`.

## Notas sobre TiDB Cloud

- Driver oficial: `@tidbcloud/serverless` (HTTP sobre el edge).
- `DATABASE_URL` debe guardarse como Workers Secret: `mysql://usuario:password@host.gateway.cloudtifregion.com:4000/base`.
- No usar múltiples sentencias SQL en una sola ejecución.
- `COUNT(*)` se devuelve como string BIGINT; convertir con `Number()`.
- Usar `INSERT IGNORE` en lugar de `INSERT OR IGNORE` de SQLite.
- Usar `?` posicional (sin índices numéricos) para parámetros.
