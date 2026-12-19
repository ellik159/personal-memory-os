# Guía de seguridad

## Modelo de amenazas

Personal Memory OS almacena información personal del propietario en Cloudflare D1. La principal amenaza es el acceso no autorizado a los contenidos por parte de terceros, incluidos Cloudflare y posibles atacantes que obtengan acceso a la base de datos.

## Cifrado de aplicación

- Algoritmo: AES-256-GCM a través de Web Crypto API (`crypto.subtle`).
- Clave maestra: 256 bits aleatorios, almacenada en Workers Secrets (`ENCRYPTION_KEY`).
- Nonce: 96 bits aleatorios generados con `crypto.getRandomValues` para cada operación.
- AAD (Additional Authenticated Data): concatena `keyVersion`, `memoryId` y `versionId`.
- Rotación: el campo `keyVersion` permite introducir nuevas claves. Para rotar, añade una nueva clave y migra los registros descifrando con la antigua y cifrando con la nueva.

## Qué está cifrado

- Contenido de todas las memorias (`content`).
- Título de memorias con `sensitivityLevel` `high` o `critical`.
- Todas las versiones históricas.

## Qué NO está cifrado

Metadatos necesarios para búsquedas y autorización:

- id, namespace, category, subcategory, logical_key
- tags, source, sensitivity_level, confidence_level
- status, version, created_at, updated_at
- ids de relaciones

El título de memorias `low` y `medium` también permanece en texto plano para facilitar la navegación.

## Autenticación

- OAuth 2.0 con GitHub.
- Se restringe a un único `ALLOWED_GITHUB_USER_ID`.
- Tokens propios JWT firmados con `JWT_SECRET` (HS256), audience/issuer `personal-memory-os`, expiración 7 días.

## Autorización

- Scopes: `memory:read`, `memory:write`, `memory:admin`.
- Restricciones por nivel de sensibilidad.
- Rate limiting por IP usando KV.

## Gestión de secretos

- Nunca incluir secrets en el repositorio.
- Usar `wrangler secret put` o GitHub Secrets para CI/CD.
- Rotar `JWT_SECRET` e `ENCRYPTION_KEY` periódicamente.

## No es zero-knowledge

Este sistema cifra datos en reposo en D1, pero la aplicación puede descifrarlos para enviarlos a agentes autorizados. No se presenta como zero-knowledge ni E2EE.

## Datos prohibidos

No almacenar como memorias:

- Contraseñas.
- Tokens de acceso.
- Claves privadas.
- Credenciales bancarias completas.
- Información que requiera regulaciones específicas sin las salvaguardas correspondientes.
