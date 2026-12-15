# Backup and restore

Free plan: no automatic backups, no PITR. The owner runs backups.

```bash
npm run backup:supabase                 # local stack
supabase link --project-ref <ref>      # owner, interactive login
node scripts/backup.mjs --linked        # hosted project
```
Produces `backups/<timestamp>/{schema.sql,data.sql,roles.sql}` (schemas auth, app, public). `backups/` and `*.dump` are git-ignored: business data never goes to GitHub. `data.sql` includes auth password hashes: store encrypted, two off-site copies.

Restore (local only by design):
```bash
npm run restore:supabase -- backups/<timestamp>
```
Resets the local DB without seed and loads data with `session_replication_role=replica`.

Verified: round trip backup → reset → restore on the local stack; records, audit and profile↔auth links intact. Restoring into a hosted project is a manual owner step with approval.
