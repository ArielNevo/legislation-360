# Deployment

| Environment | Runtime | Data | Where |
|---|---|---|---|
| Demo | memory | fictional, in the browser | GitHub Pages (current public site, unchanged) |
| Dev/Test | supabase | synthetic, local | Docker via Supabase CLI |
| Shared pilot | supabase | synthetic | Supabase Free project + Pages at `/legislation-360/pilot/` (built by `pages.yml` next to the demo) |
| Future production | supabase or http | real (after approvals) | paid plan / government hosting |

CI: `.github/workflows/supabase.yml` runs on a disposable local stack — db reset, db lint, build:edge, functions serve, integration/RLS tests, check-environment, supabase build + verify-deployment. It uses no secrets and never touches the hosted project. Migrations to the hosted project are applied by hand with approval (`supabase db push`), never automatically; destructive migrations are not allowed.

Pilot deployment steps: OWNER_ACTIONS.he.md.

The demo and the pilot share the origin `arielnevo.github.io` and therefore browser storage. The pilot's sign-out removes only its own session keys (`l360.auth`, `l360.snapshots`, synced prefs) and leaves the demo workspace (`l360.db`) intact — covered by the Supabase e2e.
