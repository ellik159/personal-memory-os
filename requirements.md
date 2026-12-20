# Requirements — Personal Memory OS

## Objetivo

Una única fuente de información personal, persistente, portable y de propiedad exclusiva, consultable y actualizable desde cualquier agente de IA (ChatGPT, Claude, Codex, modelos locales, APIs de terceros) a través de MCP remoto y API REST.

## Restricciones

- Coste objetivo: 0 €/mes.
- Servicios gratuitos exclusivamente.
- Sin VPS, servidores permanentes ni Docker en producción.
- Funcionamiento aunque el ordenador del usuario esté apagado.
- TypeScript estricto, Zod, Vitest.
- Cloudflare Workers Free + KV.
- TiDB Cloud Starter como base de datos principal (MySQL-compatible, capa gratuita).
- Compatible MCP remoto Streamable HTTP.
- No dependencia de proveedor LLM concreto.

## Requisitos funcionales

1. **Memoria flexible:** categorías y subcategorías arbitrarias; campos obligatorios (id, namespace, categoría, subcategoría, key, título, contenido, tags, fuente, sensibilidad, confianza, fechas, estado, versión, relaciones).
2. **Tipos de memoria:** estructurada, histórica, preferencias, listas, inventarios, decisiones, eventos.
3. **Operaciones:** CRUD, búsqueda por metadatos, historial de versiones, deduplicación, detección de contradicciones, relaciones.
4. **Servidor MCP remoto** en `/mcp` con herramientas: `get_profile`, `get_memory`, `search_memory`, `get_context`, `save_memory`, `update_memory`, `forget_memory`, `list_categories`, `list_memories`, `get_memory_history`, `add_relationship`.
5. **API REST versionada** `/api/v1` con operaciones equivalentes y documentación OpenAPI.
6. **Panel web** privado para administración, búsqueda, import/export, auditoría y gestión de clientes.
7. **Autenticación OAuth** con GitHub, con scopes (read, write, admin), permisos por cliente y restricciones por sensibilidad.
8. **Cifrado de aplicación** AES-256-GCM con nonce único, AAD y rotación de claves.
9. **Recuperación de contexto** por metadatos y descifrado controlado de candidatos, con presupuesto de contexto.
10. **Exportación/importación** JSON versionada, cifrada por defecto y legible bajo solicitud explícita.

## Requisitos no funcionales

- Latencia < 500 ms para operaciones típicas.
- Persistencia en TiDB Cloud con cifrado de aplicación de contenidos.
- Logs estructurados sin datos sensibles.
- Tests unitarios e integración ≥ 80 % cobertura lógica.
- Documentación de seguridad, backups, API e integración MCP.
