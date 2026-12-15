# Supabase setup

Runtime `VITE_RUNTIME=supabase` stores the shared workspace in Supabase (Postgres + Auth + Edge Functions + Realtime). The other runtimes (memory, gas, http) are unchanged.

## Local (Dev/Test) — no account, no cost
Requires Docker and Node 20+.

```bash
npm ci
npm run setup:supabase      # supabase start (minimal services), db reset, build:edge, seed, writes .env.supabase.local
npm run dev:supabase        # the same, then functions serve + vite in supabase mode
npm run seed:supabase       # re-seed: 4 synthetic users + fictional records; passwords -> .supabase-local/users.json (git-ignored)
npm run test:supabase       # reset + integration/RLS tests
npm run verify:supabase     # environment security checks
```

Synthetic users (emails at the reserved `example.com` domain, never real):

| Key | Person | Org | Role |
|---|---|---|---|
| admin | p57 | moj | admin |
| moj_lead | p01 | moj | arrangements_lead |
| moj_referent | p04 | moj | referent |
| treasury | p61 | treasury | treasury |

## Shared pilot (Supabase Free) — needs owner approval
See [OWNER_ACTIONS.he.md](OWNER_ACTIONS.he.md). Summary:

1. `supabase link --project-ref <ref>` and `supabase db push` (migrations only, no seed of business data).
2. `supabase secrets set L360_ALLOWED_ORIGINS=https://<owner>.github.io` and `supabase functions deploy l360-api --no-verify-jwt` (the function verifies the session itself).
3. Dashboard → Authentication: signups disabled (already in config), first admin user created by hand, linked to a profile with one SQL insert.
4. Build `npm run build:supabase` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (publishable key only), deploy `dist-supabase` to Pages.

## Keys
- Browser: URL + **publishable** key only. Everything else is refused by RLS / grants.
- Edge Function: uses the server key from the platform-provided env (`SUPABASE_SECRET_KEYS`), never shipped to the browser, never in Git.
- Scripts that touch a remote project require `L360_ALLOW_REMOTE=yes` and read the secret from the shell environment only.
