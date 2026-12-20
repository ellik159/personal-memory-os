# Tasks — Personal Memory OS

## Fase 1: Fundamentos
- [x] Revisar documentación oficial de Cloudflare Workers, TiDB Cloud, KV, MCP SDK.
- [x] Crear estructura de carpetas y documentos SDD.
- [x] Configurar TypeScript, Wrangler, Vitest, linting y dependencias.
- [x] Implementar migraciones SQL de TiDB Cloud (MySQL-compatible).
- [x] Implementar servicio de cifrado con Web Crypto API.

## Fase 2: Core
- [x] Implementar repositorio TiDB Cloud con interfaz desacoplada (`IMemoryRepository`).
- [x] Implementar servicio de gestión de memoria (CRUD, versionado, relaciones).
- [x] Implementar servicio de recuperación de contexto.
- [x] Implementar auditoría y rate limiting.

## Fase 3: Interfaces
- [x] Implementar autenticación OAuth con GitHub.
- [x] Implementar servidor MCP remoto en `/mcp`.
- [x] Implementar API REST `/api/v1`.
- [x] Implementar panel web de administración.
- [ ] Generar especificación OpenAPI (pendiente de automatización).

## Fase 4: Calidad
- [x] Escribir tests unitarios e integración (crypto, repositorio TiDB; API/MCP verificados manualmente en local).
- [x] Validar seguridad: cifrado, auth, SQL injection, permisos.
- [x] Ejecutar `npm run check` y corregir errores.

## Fase 5: Despliegue
- [x] Crear KV y Worker en Cloudflare (plan gratuito).
- [ ] Crear cluster TiDB Cloud Starter y configurar `DATABASE_URL` (acción manual requerida).
- [ ] Registrar subdominio workers.dev (acción manual requerida).
- [ ] Configurar OAuth App en GitHub y secrets `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ALLOWED_GITHUB_USER_ID`.
- [ ] Desplegar Worker tras completar pasos manuales.
- [ ] Validar conectividad MCP con clientes reales (ChatGPT/Claude).
- [x] Entregar documentación inicial (README, SECURITY, MCP, BACKUPS, AGENTS_INSTRUCTIONS).
