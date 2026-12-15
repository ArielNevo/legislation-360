# Data model

Decision: generic records with a JSONB row, plus relational identity tables. See [adr/0001](adr/0001-generic-records-jsonb.md).

| Table | Purpose | Key columns |
|---|---|---|
| `app.organizations` | ministries (moj, treasury, other) | `id` PK, `name`, `allowed_roles text[]`, `active` |
| `app.profiles` | auth user ↔ person | `user_id` PK → auth.users, `person_id` unique (role comes from the person record), `org_id` FK, `active`, `must_change_password` |
| `app.records` | every business row (items, decisions, tasks, …) | PK (`tbl`,`id`), `row jsonb`, `version int`, `deleted_at` |
| `app.audit_log` | append-only field-level audit | `id` PK, `at`, `actor_id`, `actor_user`, `org_id`, `tbl`, `row_id`, `field`, `old_value`, `new_value`, `via`, `row_version`, `correlation_id` |
| `app.idempotency` | replay protection | `key` PK, `user_id`, `result jsonb`, `created_at` |
| `public.user_prefs` | personal preferences, private | `user_id` PK, `prefs jsonb` |
| `public.change_feed` | Realtime signal, metadata only | `id`, `at`, `tbl` (table name only; RLS filters by the reader's role) |

Every table carries `created_at`, `updated_at` (trigger `app.touch()`), and where it applies `created_by`, `updated_by`, `version`, `deleted_at`. Indexes: `records(tbl, updated_at)`, `records(tbl) where deleted_at is null`, `audit_log(tbl, row_id, at)`, `audit_log(at)`, `audit_log(actor_id, at)`, `profiles(org_id)`, `idempotency(created_at)`, `change_feed(at)`.

Soft delete only (`deleted_at`). `l360_housekeeping` removes idempotency keys older than 2 days and feed rows older than 7 days; it never deletes business rows or audit.

Volume (measured locally): 10,000 records + 1,000 decisions + 100,000 audit rows = 44 MB, 9% of the Free 500 MB quota.
