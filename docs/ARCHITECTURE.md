# Architecture — Supabase runtime

```
Browser (GitHub Pages, static)            Supabase (Free)
┌──────────────────────────────┐          ┌────────────────────────────────────────┐
│ React UI  ─ store.tsx        │  HTTPS   │ Auth (invite-only, no signup)          │
│ RemoteRepository (core)      │ ───────► │ Edge Function l360-api                 │
│ supabaseTransport            │  JWT     │   auth.getUser → profile → serveApi    │
│  · idempotency key, retry    │          │   = shared core handle() (same rules   │
│  · refresh on 401            │          │     as memory/gas/http runtimes)       │
│ Realtime (change_feed only)  │ ◄─ wss ─ │   → RPC l360_apply (one transaction:   │
│ prefs (user_prefs, own row)  │ ───────► │      version check, rows, audit, feed, │
└──────────────────────────────┘          │      idempotency)                      │
                                          │ Postgres: schema app (not exposed),    │
                                          │   public.user_prefs, public.change_feed│
                                          └────────────────────────────────────────┘
```

Principles
- **One rulebook.** Permissions, validation, lifecycle and audit diffing run in `src/core/server.ts` `handle()`; the Edge Function calls it through `src/core/sbapi.ts`. The bundle `_core.mjs` is built from source (`npm run build:edge`) and git-ignored.
- **Default deny.** The browser can reach only `user_prefs` (own row), `change_feed` (table names, role-filtered) and the function. All tables in `app` have RLS on with no policies and no grants to anon/authenticated. Business RPCs are executable by `service_role` only.
- **Identity from the session**, never from the request body: auth uid → `app.profiles` → person id, org, role. The org must allow the role. Deactivated users are banned in Auth and refused in the profile.
- **Atomic writes.** `l360_apply` checks every row's `expectedVersion`, writes rows, audit entries and the change-feed event, and records the idempotency key in one transaction. A stale version raises a conflict (hint `conflict`), mapped to HTTP 409 and to the Hebrew conflict dialog.
- **No polling.** Clients subscribe to `change_feed` via Realtime and refresh when a table they can see changed, and on focus/online.
- **Time.** Stored as UTC `timestamptz`; displayed in Asia/Jerusalem. Business "today" comes from `L360_TODAY` or the Jerusalem date.

Files
- `supabase/migrations/*` — schema, RLS, RPCs (database rebuildable from code).
- `supabase/functions/l360-api/index.ts` — HTTP edge: CORS allowlist, body limit, auth, error mapping.
- `src/auth/supabase.ts`, `src/auth/SupabaseGate.tsx` — client, login, forced password change.
- `src/core/remote.ts` — sync state machine (idle, saving, saved, offline, error, conflict).
- `src/ui/SyncStatus.tsx`, `src/ui/screens/Accounts.tsx` — status bar, conflict dialog, admin accounts.
