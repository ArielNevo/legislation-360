# Pilot readiness

| Area | Score | Evidence |
|---|---|---|
| Data model & migrations | 85 | 2 migrations, db lint clean, rebuild from code (`db reset`) |
| Authorization / RLS | 85 | default deny verified by 14 integration tests; field-level via core |
| Auth (invite-only) | 80 | signup off, admin invite, forced change, deactivate; no MFA |
| Writes, conflicts, audit | 90 | atomic RPC, concurrency test 1/4, Hebrew conflict dialog e2e |
| Sync & saving states | 75 | Realtime two-user e2e; offline state and unsaved-changes warning not tested automatically; optimistic toast wording gap |
| Operations (backup, cost) | 70 | scripts verified locally; manual backups on Free |
| Security | 80 | secret scan, CSP, CORS allowlist; hosted CORS not yet verified |
| Hosted pilot | 70 | schema, data, function and auth settings live and checked; admin linked; sign-in and writes on hosted not yet exercised; pilot build not yet published |
| **Overall (local)** | **80** | ready to deploy to the Free project after approval, synthetic data only |

Not ready for real data: see DATA_GOVERNANCE.md and FUTURE_MIGRATION.md.
