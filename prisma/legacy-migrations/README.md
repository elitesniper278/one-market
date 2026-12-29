Only pre-baseline incremental migrations in this folder are retained for audit history.
The original initial schema migration is immutable because it is already applied to Neon.
Post-baseline changes remain as active, ordered migrations under prisma/migrations and are
applied by Render's prisma migrate deploy build step. New schema changes must add a new
incremental migration; do not rewrite the applied initial migration.
