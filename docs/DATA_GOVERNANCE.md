# Data governance

- **Pilot data is synthetic.** Fictional names, topics and numbers from `src/seed`. No real ministry data, no real emails (`example.com` only).
- **Classification.** The pilot is not approved for classified or personal data. Moving real data requires a privacy impact assessment, an approved hosting region and a paid plan with backups — see FUTURE_MIGRATION.md.
- **Region.** The project is in eu-west-2 (London).
- **Retention.** Business rows: soft delete only. Audit: permanent. Idempotency keys: 2 days. Change-feed rows: 7 days. Auth logs: 24 h (platform).
- **Access.** Invite-only; one admin; quarterly review of active users (Accounts screen lists them).
- **Backups.** Owner-run `npm run backup:supabase`, stored off GitHub (backups/ is git-ignored).
- **Personal preferences** are private to their owner (RLS on `user_prefs`).
