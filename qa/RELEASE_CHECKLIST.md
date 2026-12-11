# Release checklist — Legislation 360 v2 (branch `claude/l360-v2`)

Status as of 2026-12-11 (demo date). ✅ verified with evidence · ⚠️ partial · ❌ not met / not done.

## Automated gates (re-run before every release)
| # | Gate | Command | Result | Evidence |
|---|---|---|---|---|
| 1 | Type check (app + server) | `npm run typecheck` | ✅ clean | CI job `ci.yml` |
| 2 | Unit tests | `npm test` | ✅ 60/60 | `tests/*.test.ts` (incl. H1–H3, M3–M5, M7, N2–N4, L1, L4, L6) |
| 3 | Build (Pages, server, GAS) | `npm run build`, `build:server`, `build:gas` | ✅ | CI |
| 4 | Screen sweep: 18 routes × 4 widths, axe WCAG 2.1 AA, overflow, foreign storage keys | `node qa/e2e/sweep.cjs` | ✅ 72 pages, 0 problems, 0 axe violations, no foreign keys | `qa/evidence/sweep.json` |
| 5 | Flows: role landing, KPI = list, badge = summary, keyboard, undo, negative permission, demo date at clock 2030 | `node qa/e2e/flows.cjs` | ✅ 17/17 | `qa/evidence/flows.json` |
| 6 | HTTP runtime smoke (403 without identity, 403 permission, 409 conflict, traversal, CSP, no PII in logs) | manual, `server/README.md` | ✅ re-run after round-1 fixes: 403 unauthorised stale write, server date in snapshot (N1), system-field patch 400, CSP, no PII | session log |

## Mandatory requirements
| Requirement | Status | Note |
|---|---|---|
| Fictional data only, no real e-mails/keys in code | ✅ | seed test "no real-looking e-mail" |
| Permissions enforced in the Repository / server, UI hiding is convenience only | ✅ | H1/H2/L6 fixed + tests |
| Every write versioned and audited per field, soft delete | ✅ | origin now audited |
| "Today" = demo date in all business logic | ✅ | flow test with clock 2030; production uses real date |
| `l360.` storage prefix only | ✅ | sweep checks foreign keys |
| CDO measurement concept (tool/goal, ≤10/≤5 enforced, 20 fields, field 17 mandatory, "יש למדוד", 3-line charts) | ✅ | M3/M4 fixed |
| Accessibility WCAG 2.1 AA (automated) | ✅ | axe 0; manual screen-reader pass ❌ not done |
| Independent reviewer verification | ✅ / see `INDEPENDENT_REVIEW.md` addendum | |
| Human UAT approval | ❌ pending | owner must approve before merge to `main` |
| Identity + backend for pilot/production | ❌ separate approved scope | skeleton only (`gas/`, `server/`) |

## Release steps (after UAT approval only)
1. Owner approves UAT in writing.
2. Merge `claude/l360-v2` → `main` (this triggers the Pages deploy).
3. Confirm the deploy run, open the site, enter the access code, run the 5-minute smoke: dashboard, item page, measurement wizard, video.
4. Rollback: revert the merge commit on `main` (Pages redeploys the previous build).
