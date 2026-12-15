# ADR 0001 — Generic records (JSONB) plus relational identity

Status: accepted (pilot) · 2026-12-15

Context. The app has ~25 tables defined in TypeScript (`src/core/types.ts`) and one rulebook shared by four runtimes. A fully relational schema would duplicate every table definition in SQL and force a migration for every field change, while the pilot data volume is small.

Decision. Business rows live in `app.records (tbl, id, version, row jsonb, deleted_at)`. Identity and authorization data that Postgres itself must reason about (organizations, profiles, audit, idempotency, prefs) are relational.

Consequences. + one atomic, version-checked write path; schema changes need no migration; same row shape as the other runtimes. − no column constraints in SQL (validation stays in the core); analytics need JSON operators; scaling the hottest tables later means splitting them out (FUTURE_MIGRATION.md). Measured: 10k records + 100k audit = 44 MB.
