# Security

Verified locally (see TEST_REPORT.md):
- anonymous calls to RPCs and `app` refused; signup disabled; anonymous `change_feed` read returns nothing;
- the function returns 401 without a session and 403 for a foreign Origin; body limit 300 KB;
- identity is taken from the session; a forged `person` field is ignored;
- deactivated user: Auth ban + profile refusal (401/403);
- audit is append-only even for service_role (no update/delete/truncate grant);
- built bundle contains no `sb_secret_`, `service_role` or connection string (`scripts/verify-deployment.mjs`);
- CSP `connect-src` limited to the configured Supabase origin (https + wss).

Secrets
- Only the publishable key is public. The server key exists only inside the Edge Function runtime.
- No secret in Git, in `.env.example`, in CI. Local passwords live in git-ignored `.supabase-local/`.
- Owners never paste secrets into chat or code; remote scripts read them from the shell.

Password policy: 12+ characters, lower + upper + digits; temporary password must be changed on first sign-in.

Known gaps / follow-ups
1. The core accepts unknown fields in a write (pre-existing in all runtimes). Add a field allowlist per table.
2. Local Kong adds `Access-Control-Allow-Origin: *` on the gateway; the function itself enforces the allowlist. On the hosted project set `L360_ALLOWED_ORIGINS` to the Pages origin.
3. Auth audit logs are kept 24 h on Free; the business audit (`app.audit_log`) is permanent.
4. No MFA in the pilot (Free supports TOTP; can be enabled later).
5. The optimistic toast says "עודכן" before server confirmation; the sync chip shows the real state.

No intrusive testing was performed against the public deployment or the hosted project.
