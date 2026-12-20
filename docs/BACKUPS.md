# Backups y recuperación

## Backup de TiDB Cloud

TiDB Cloud Starter realiza backups automáticos diarios con retención de 7 días. Puedes consultarlos en el dashboard de TiDB Cloud.

Además, puedes exportar datos en cualquier momento usando la API del panel o herramientas compatibles con MySQL:

```bash
# Requiere MySQL CLI o mydumper configurado con DATABASE_URL
mysqldump -h host.gateway.cloudtifregion.com -P 4000 -u usuario -p personal_memory_os > backup.sql
```

> El archivo contendrá ciphertexts y metadatos, no texto plano de contenidos.

## Backup cifrado vía API

El endpoint `/api/v1/export?plain=false` (por defecto) devuelve metadatos. En v1, la exportación cifrada completa requiere un backup de TiDB directo. La exportación legible requiere `?plain=true` y acceso admin.

## Migración desde D1 (si aplica)

Si existían datos en Cloudflare D1:

1. Crea un backup cifrado de D1:
   ```bash
   npx wrangler d1 export personal-memory-db --remote --output ./d1_backup.sql
   ```
2. No elimines la base de datos D1 original hasta confirmar la migración.
3. Convierte la exportación SQL a JSON (`d1_export.json`) con una fila por tabla.
4. Ejecuta el script de migración:
   ```bash
   DATABASE_URL=mysql://... node scripts/migrate_d1_to_tidb.js
   ```
4. Valida el número de registros en `memories`, `memory_versions` y `memory_relationships`.
5. Verifica que los contenidos descifran correctamente con la misma `ENCRYPTION_KEY`.

## Exportación portátil

Para migrar a SQLite/PostgreSQL/Supabase:

1. Exporta TiDB a SQL usando `mysqldump` o la API de exportación de TiDB Cloud.
2. Aplica el esquema en el nuevo sistema usando `migrations/0001_initial.sql` adaptado al dialecto destino.
3. Copia los ciphertexts y metadatos tal cual.
4. Configura la misma `ENCRYPTION_KEY` y `KEY_VERSION` en el nuevo entorno.
5. Implementa la interfaz `IMemoryRepository` para el nuevo dialecto.
6. El servicio de cifrado descifrará contenidos al leer.

## Recuperación de claves

Si pierdes `ENCRYPTION_KEY`, los contenidos cifrados son irrecuperables. Guarda la clave en un gestor de contraseñas seguro y en al menos un medio offline (por ejemplo, papel en una caja fuerte).

No almacenes `ENCRYPTION_KEY` junto con el backup de la base de datos.

## Rotación de claves

1. Genera una nueva clave y guárdala como `ENCRYPTION_KEY_V2`.
2. Actualiza `KEY_VERSION` a `v2`.
3. Descifra cada registro con la clave antigua y vuelve a cifrarlo con la nueva.
4. Elimina la clave antigua cuando todos los registros estén migrados.
