# Security policy — Legislation 360

## Scope and status
- The public site (GitHub Pages) is a **demo with fictional data only**. Its access-code layer is a convenience gate, not a security boundary.
- The Apps Script (pilot) and Cloud Run (production) runtimes are scaffolds. They are **not approved for real data** until the steps in `docs/MOJ_ONBOARDING.he.md` are completed and signed off.

## Reporting a vulnerability
Do not open a public issue. Use GitHub's private vulnerability reporting ("Report a vulnerability" in the Security tab) or contact the repository owner directly. Please include the affected file or URL, steps to reproduce, and impact. Do not test against the public site with intrusive tools, and never upload real personal or ministry data.

## Controls in this repository
| Control | Where |
|---|---|
| Dependency audit (npm audit), Dependabot (npm + Actions), CodeQL (security-extended) | `.github/dependabot.yml`, `.github/workflows/codeql.yml` |
| Install without lifecycle scripts; actions pinned to commit SHAs; least-privilege workflow tokens | `.github/workflows/*.yml`, `Dockerfile` |
| Real-data and secret leak gate in CI and as a pre-commit hook | `scripts/check-data.mjs`, `.githooks/pre-commit` |
| Content-Security-Policy (meta on Pages; full headers on the server), HSTS, frame denial | `vite.config.ts`, `server/http/main.ts` |
| Server-side authorisation, validation, versioning and per-field audit | `src/core/repository.ts`, `src/core/permissions.ts`, `src/core/validation.ts` |
| Verified IAP identity (ES256 JWT), fail closed | `server/http/iap.ts` |

Full assessment: `qa/security/SECURITY_ASSESSMENT.he.md`.
