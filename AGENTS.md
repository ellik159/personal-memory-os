# AGENTS.md — Personal Memory OS

## Reglas inviolables

1. **Seguridad primero.** Nunca se registran valores descifrados, claves ni secretos. Todo secreto vive en `wrangler secret` o GitHub Secrets.
2. **Coste 0 euros.** Solo se usan capas gratuitas de Cloudflare (Workers Free, D1 Free, KV Free). No se activan servicios de pago sin autorización explícita.
3. **Determinismo offline.** Los tests se ejecutan sin internet usando el runtime de Vitest y mocks de D1/KV.
4. **Código tipado.** TypeScript en modo estricto. Zod para validación de entradas.
5. **Un único comando de verdad.** Todo cambio debe pasar `npm run check` antes de considerarse terminado.
6. **Sin servidores permanentes.** Solo Cloudflare Workers serverless.
7. **Portabilidad.** Exportación/importación JSON versionada y esquema documentado para migrar a SQLite/PostgreSQL.
8. **No inventar criptografía.** Se usa Web Crypto API (AES-256-GCM) con nonces aleatorios y AAD.
9. **No datos personales en tests.** Se usan datos ficticios hasta verificar controles de seguridad.
10. **Autenticación != autorización.** Iniciar sesión con GitHub no concede acceso; se verifica identidad y permisos en cada operación.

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
├── migrations/            # Migraciones SQL versionadas para D1
├── src/
│   ├── index.ts           # Entry point del Worker
│   ├── types.ts           # Tipos compartidos
│   ├── crypto.ts          # Cifrado/descifrado AES-256-GCM
│   ├── db.ts              # Esquema, consultas y repositorio D1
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
- `npm run db:migrate` — `wrangler d1 migrations apply personal-memory-db`.
