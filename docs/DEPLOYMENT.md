# Deployment

| Environment | Runtime | Data | Where |
|---|---|---|---|
| Demo | memory | fictional, in the browser | GitHub Pages (current public site, unchanged) |
| Dev/Test | supabase | synthetic, local | Docker via Supabase CLI |
| Shared pilot | supabase | synthetic | Supabase Free project + Pages build `dist-supabase` |
| Future production | supabase or http | real (after approvals) | paid plan / government hosting |

CI: `.github/workflows/supabase.yml` runs on a disposable local stack — db reset, db lint, build:edge, functions serve, integration/RLS tests, check-environment, supabase build + verify-deployment. It uses no secrets and never touches the hosted project. Migrations to the hosted project are applied by hand with approval (`supabase db push`), never automatically; destructive migrations are not allowed.

Pilot deployment steps: OWNER_ACTIONS.he.md.
