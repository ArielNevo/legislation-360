# Test report — Supabase runtime (2026-12-15, local stack)

All results below were run in this environment on the local Supabase stack (CLI 3.6.0, Docker). Nothing was run against the hosted project.

| Suite | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | pass |
| Unit (vitest, incl. `tests/supabase.test.ts`) | `npm test` | 121/121 |
| Integration + RLS (4 synthetic users) | `npm run test:supabase` | 14/14 |
| Browser e2e, two users (Chromium) | `node qa/supabase/e2e.cjs` | 17/17, screenshots in `qa/evidence/supabase/` |
| Environment security checks | `node scripts/check-environment.mjs` | all pass |
| Bundle secret scan + CSP | `node scripts/verify-deployment.mjs` | all pass |
| Migration lint | `supabase db lint` | no findings |
| Backup → reset → restore | `backup.mjs` / `restore.mjs` | round trip verified |
| GitHub Actions `supabase.yml` (fresh runner, local stack) | push to branch | pass (run 49439304388) |
| Demo unaffected | `npm run build`, `build:server`, `build:gas`, `check-data`, `qa/e2e/sweep.cjs`, `qa/e2e/flows.cjs` | pass; sweep 132 pages 0 problems, axe 0; flows 44/44 |

Integration tests cover: anonymous refused; signup disabled; RPCs and `app` schema closed to browser roles; prefs isolation between users; identity from the session (forged person ignored); Treasury least privilege; version + audit on write; stale write → 409 conflict; server-side permission refusal; idempotent replay; non-admin refused on admin ops; admin create → must-change-password → deactivate; change-feed metadata only and role-filtered; audit append-only; 5 concurrent writes on one row → 1 success, 4 conflicts.

E2E covers: no signup on the login screen; wrong password refused in Hebrew; header shows person, role, organisation and last sync; saving state as a word; no role switcher; only `l360.` storage keys; conflict dialog with original/server/attempted values and "keep server"; another user's change arrives via Realtime without reload; admin invite with one-time temporary password, forced password change, deactivated account refused; Treasury organisation shown and legislative items closed to Treasury; sign-out clears the session; no page errors.

Not covered by an automated test: the unsaved-changes warning on leaving the page (implemented with `beforeunload`), offline/"waiting for network" state.

Performance (`qa/supabase/perf.mjs`, local 4 vCPU): 10,000 records, 1,000 decisions, 100,004 audit rows, DB 44.3 MB. Snapshot p50 319 ms / p95 328 ms (3.4 MB, audit capped at 5,000). Write p50 282 ms / p95 321 ms. Hosted Free latency will differ.

Hosted project (after owner approval, 2026-12-15): `check-environment.mjs` against the hosted URL — Auth reachable, anonymous RPC 401, function 401 unauthenticated, foreign Origin 403, anonymous change_feed empty: PASS; CORS preflight from https://arielnevo.github.io allowed. public signup disabled: PASS (set by the owner in the dashboard; password policy 12 + upper/lower/digits and Site URL also set). Admin user linked to profile p57/moj. RLS, grants and publication verified by catalog queries. Not yet verified on hosted: sign-in and writes (no users yet).

CI fixes found by the first runs: the git-ignored function bundle must be built before `supabase start`; the seed readiness loop awaited a PostgREST builder with `.catch`; the preview server must bind 127.0.0.1.
