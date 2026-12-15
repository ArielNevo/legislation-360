# ADR 0003 — Invite-only accounts without e-mail

Status: accepted (pilot) · 2026-12-15

Context. Public signup must be off. The built-in Supabase SMTP sends 2 messages per hour, only to project team members, and is not for production. Custom SMTP costs money or needs a ministry mail relay.

Decision. Signup disabled. The admin creates accounts in the Accounts screen (Edge Function, admin API) with a one-time temporary password shown once to the admin and handed over out of band; `email_confirm` is set so no mail is needed; first sign-in forces a password change (12+ chars, upper, lower, digits). Forgot password = ask the admin, who resets it. Deactivation bans the Auth user and marks the profile inactive.

Consequences. + zero cost, no e-mail dependency, no self-chosen roles. − manual handover of temporary passwords; for production add custom SMTP and MFA.
