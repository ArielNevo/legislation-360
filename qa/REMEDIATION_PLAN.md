# Remediation plan — what is still open

All high and medium findings from `INDEPENDENT_REVIEW.md` are fixed on `claude/l360-v2` (see `ISSUES.json`). Open items:

| ID | Item | Why open | Proposed next step | Owner |
|---|---|---|---|---|
| P1 | Approved identity + backend for pilot (Apps Script + Sheets) and production (Cloud Run + IAP + Postgres) | Prompt B: operational backend and identity are a separately approved scope | Approve scope; provision a Google Workspace test domain; run `gas/README.md` and `server/README.md` end to end with 3 test users; security review by a specialist | Owner + IT |
| P2 | Human UAT | Required before release | 30-minute UAT with one user per role on the preview build, using `qa/TEST_MATRIX.csv` | Owner |
| L3 | Meddadin export field mapping (`y5`, `npv`, `irr`) | Format not confirmed (TODO: לאשר) | Confirm the JSON schema with the Meddadin owner, then map and mark assumptions | CDO unit |
| L8 | Required-pace line on the pages chart | Not built | Add pace line from `KEY_DATES` to the drafting chart | Dev |
| A11Y | Manual screen-reader pass (NVDA + VoiceOver) | Only automated axe checks so far | One pass on dashboard, item page, wizard | QA |
| N5 | Undo of a soft delete is a no-op | Latent: the UI has no delete action | Make `undo` read deleted rows and clear `deleted_at` | Dev |
| N6 | A standalone card created without `author_id` cannot be edited by its creator | Low | Stamp `author_id` server-side on create | Dev |
| JWT | IAP header trusted without verifying `x-goog-iap-jwt-assertion` | Production identity scope (P1) | Verify the JWT signature and audience before reading the e-mail | Dev + security |
| CAL | Severity calibration: 61% of active units are critical (alarm at 30%) | Business decision (TODO: לאשר) | Review `EXCEPTION_SEVERITY` in `src/config/settings.ts` with the arrangements lead | Owner |

## TODO: לאשר (business decisions waiting for the owner)
- Severity calibration (`src/config/settings.ts`).
- Majority rule for "achieved" in the effectiveness diagnosis (`src/core/rules.ts`).
- Proportionality "medium" rule (`src/core/measurement.ts`).
- Meddadin JSON format (`src/core/measurement.ts`, `src/ui/screens/Wizard.tsx`).
- Glossary terms ועד"ש and מדדין.
