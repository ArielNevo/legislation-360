# ADR 0002 — Business writes through one Edge Function that reuses the core

Status: accepted · 2026-12-15

Context. Permissions and validation are already implemented and tested in `src/core`. Re-implementing them as RLS policies per field would create a second rulebook that can drift.

Decision. The browser never writes business tables. `l360-api` verifies the session, maps it to a profile, runs the shared `handle()` (`src/core/sbapi.ts`) and persists the diff through the `l360_apply` RPC (service role only). RLS is default-deny on every business table as a second wall. supabase-js is bundled into `_core.mjs` so the function has no runtime npm fetch.

Consequences. + one rulebook for all runtimes; atomic audit; idempotency and conflicts in one place. − each request loads the workspace (2 s CPU limit on Free; snapshot audit capped at 5,000 rows; p95 328 ms at 10k records); the bundle must be rebuilt (`npm run build:edge`) before deploy.
