# Backups and Recovery

## TiDB Cloud backups

TiDB Cloud Starter performs automatic daily backups with 7-day retention. You can view them in the TiDB Cloud dashboard.

You can also export data at any time using the panel API or MySQL-compatible tools:

```bash
# Requires MySQL CLI or mydumper configured with DATABASE_URL
mysqldump -h host.gateway.cloudtifregion.com -P 4000 -u user -p personal_memory_os > backup.sql
```

> The file will contain ciphertexts and metadata, not plaintext contents.

## Encrypted backup via API

The endpoint `/api/v1/export?plain=false` (default) returns metadata. In v1, full encrypted backup requires a direct TiDB backup. Readable export requires `?plain=true` and admin access.

## Migrating from D1 (if applicable)

If you have data in Cloudflare D1:

1. Create an encrypted D1 backup:
   ```bash
   npx wrangler d1 export personal-memory-db --remote --output ./d1_backup.sql
   ```
2. Do not delete the original D1 database until the migration is confirmed.
3. Convert the SQL export to JSON (`d1_export.json`) with one row per table.
4. Run the migration script:
   ```bash
   DATABASE_URL=mysql://... node scripts/migrate_d1_to_tidb.js
   ```
5. Validate the record counts in `memories`, `memory_versions`, and `memory_relationships`.
6. Verify that contents decrypt correctly with the same `ENCRYPTION_KEY`.

## Portable export

To migrate to SQLite/PostgreSQL/Supabase:

1. Export TiDB to SQL using `mysqldump` or the TiDB Cloud export API.
2. Apply the schema in the new system using `migrations/0001_initial.sql` adapted to the target dialect.
3. Copy ciphertexts and metadata as-is.
4. Configure the same `ENCRYPTION_KEY` and `KEY_VERSION` in the new environment.
5. Implement the `IMemoryRepository` interface for the new dialect.
6. The encryption service will decrypt contents on read.

## Key recovery

If you lose `ENCRYPTION_KEY`, encrypted contents are irrecoverable. Store the key in a secure password manager and in at least one offline medium (for example, paper in a safe).

Do not store `ENCRYPTION_KEY` together with the database backup.

## Key rotation

1. Generate a new key and store it as `ENCRYPTION_KEY_V2`.
2. Update `KEY_VERSION` to `v2`.
3. Decrypt each record with the old key and re-encrypt it with the new one.
4. Delete the old key when all records have been migrated.
