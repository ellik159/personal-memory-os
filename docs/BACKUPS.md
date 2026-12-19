# Backups y recuperación

## Backup de D1

Cloudflare D1 ofrece exportación de la base de datos. También puedes usar `wrangler d1 export`:

```bash
npx wrangler d1 export personal-memory-db --remote --output ./backup.sql
```

> El archivo contendrá ciphertexts y metadatos, no texto plano de contenidos.

## Backup cifrado vía API

El endpoint `/api/v1/export?plain=false` (por defecto) devuelve metadatos. En v1, la exportación cifrada completa requiere un backup de D1 directo. La exportación legible requiere `?plain=true` y acceso admin.

## Exportación portátil

Para migrar a SQLite/PostgreSQL/Supabase:

1. Exporta D1 a SQL (`wrangler d1 export`).
2. Aplica el esquema en el nuevo sistema usando `migrations/0001_initial.sql` adaptado.
3. Copia los ciphertexts y metadatos tal cual.
4. Configura la misma `ENCRYPTION_KEY` y `KEY_VERSION` en el nuevo entorno.
5. El servicio de cifrado descifrará contenidos al leer.

## Recuperación de claves

Si pierdes `ENCRYPTION_KEY`, los contenidos cifrados son irrecuperables. Guarda la clave en un gestor de contraseñas seguro y en al menos un medio offline (por ejemplo, papel en una caja fuerte).

No almacenes `ENCRYPTION_KEY` junto con el backup de la base de datos.

## Rotación de claves

1. Genera una nueva clave y guárdala como `ENCRYPTION_KEY_V2`.
2. Actualiza `KEY_VERSION` a `v2`.
3. Descifra cada registro con la clave antigua y vuelve a cifrarlo con la nueva.
4. Elimina la clave antigua cuando todos los registros estén migrados.
