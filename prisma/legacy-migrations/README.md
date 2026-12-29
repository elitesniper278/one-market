These incremental migration files are retained for audit history only.
The active initial schema migration is regenerated from the current Prisma schema during CI,
so a fresh database receives every current table, relation, index and enum.
The existing Neon database was updated additively and verified separately. Do not run
prisma migrate deploy against an existing database until its migration history and
baseline checksum have been reconciled.
