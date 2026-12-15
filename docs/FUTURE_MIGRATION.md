# Future migration

- **Scale:** each request loads the workspace snapshot (capped audit). Next step: incremental sync by `version`/`updated_at` per table and server-side filtering per role, then split `app.records` into relational tables for the hottest entities (items, decisions) — the RPC boundary keeps the client unchanged.
- **Production:** paid plan (daily backups, PITR), custom SMTP for invitations and resets, MFA, an approved region, privacy impact assessment.
- **Government hosting:** the `http` runtime (Postgres + Drizzle server) uses the same core and Repository; data export from Supabase is plain Postgres (`pg_dump`).
- **Field allowlist** per table in the core before real data.
