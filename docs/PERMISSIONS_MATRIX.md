# Permissions matrix

Enforced in three layers: Postgres (grants + RLS), the Edge Function (identity), the shared core (`src/core/permissions.ts`, `visibleTables`, per-operation checks). The UI only hides buttons.

## Database objects
| Object | anon | authenticated | service_role (Edge Function) |
|---|---|---|---|
| schema `app` (all tables) | no usage | usage only for `app.my_role()`; no table grants, RLS with no policies | read/write; audit: insert/select only |
| business RPCs `l360_*` | no execute | no execute | execute |
| `public.user_prefs` | none | own row only (select/insert/update) | — |
| `public.change_feed` | none | select rows whose table is visible to the caller's role | insert via `l360_apply` |
| Auth signup | disabled | — | admin API (invite) |

## Business operations (from `src/core/permissions.ts`, enforced server-side)
| Role | Reads | Writes |
|---|---|---|
| admin | everything | everything; admin screens (invite, deactivate, reset password, status) |
| arrangements_lead | everything | cross-cutting edits in the cycle; create items and decisions; delete (soft). Not: approve/return measurement gates, anchor cards |
| drafting_lead | everything | drafting fields of items; drafter assignments |
| drafter | everything | drafting fields of items assigned to them; their confirmations |
| referent | everything | items they lead (not drafting fields); their decisions (referent fields); child rows of their items; gate forms (submit only); their own measurement cards |
| measurement_lead | everything | measurement tables; approve/return gates; anchor cards |
| management | everything | nothing (read-only) |
| treasury (Treasury org) | only cycles, decisions, anchor cards, procedure stages, lists; people reduced to name + role of those named in decisions | decisions only: Treasury fields while stage is "received", `treasury_note`, and the answer move back to the referent |
| ministry_viewer | — | refused at sign-in (role closed by policy) |

Closed cycle: only admin edits, except measurement tables. Delete is admin / arrangements_lead only.
Search, export, audit view and Realtime refreshes use the same filtered snapshot (`visibleTables`, `visibleAudit`).

Organization rule: a profile's role must be in its organization's `allowed_roles` (MoJ: all internal roles; Treasury: treasury; other ministry: ministry_viewer).
Field-level: the core's `visibleTables` and row projection decide which tables and fields a role receives in the snapshot, in Realtime refreshes and in exports.
Users never choose their own role. The role switcher exists only in the memory demo.
