# Baseline — Legislation 360 (before v2)

| Item | Value |
|---|---|
| Commit | `ae65b732751535c8cbcd66628a73ff80271a103f` (main) |
| Date | 2026-12-11 |
| Node / npm | 22.23.5 / 10.9.9 |
| Stack | React 19 + Vite 8 + TypeScript, Vitest, no router (hash routes) |
| Browsers available for testing | Chromium 1243 (Playwright 1.63.0). Firefox and WebKit are **not installed** in this environment and installing them is not permitted here → cross-browser coverage is a documented gap. |
| `npm ci` | pass |
| `npm test` | 13/13 pass |
| `npm run build` | pass (285 kB JS) |

## The `qa/` inputs referenced by the hardening prompt
`qa/MASTER_REMEDIATION_PROMPT.md`, `qa/ISSUES.json`, `qa/ISSUE_BACKLOG.csv`, `qa/TEST_MATRIX.csv`, `qa/REMEDIATION_PLAN.md`, `qa/RELEASE_CHECKLIST.md` **did not exist** in the repository at the baseline commit, so the "22 existing findings" could not be validated one by one. Instead, an independent audit was performed from scratch (below) and the backlog was rebuilt in `qa/ISSUES.json`. Status of the referenced 22 findings: **not tested — source not available**.

## Inventory at baseline
- **Routes:** `#/dashboard`, `#/items`, `#/mine`, `#/coordination`, `#/drafting`, `#/timeline`, `#/effectiveness`, `#/in-force`, `#/item/:id`.
- **Roles:** arrangements_lead, drafting_lead, referent, drafter, measurement_lead, management, admin, ministry_viewer (closed).
- **Entities:** cycles, people, decisions, legislative_items, procedure_stages, milestones, coordination_requests, decisions_needed, tasks, measurement_gates, indicators, indicator_targets (unused), observations, ex_post_reviews, audit log (in memory).
- **Business rules:** 14 exception kinds, diagnosis matrix (tool × goal), measurement points 12/24/36, gate 1/2 positions in the 13-stage procedure.

## Dashboard KPIs at baseline (Chromium 1440)
29 active · 27 with lead · 10 in dispute · 2 agreed · 14 drafting · 18 gate 1 approved · 11 gate 2 approved · 20 confirmed today · **26 items with an exception (90%)** · 3 laws in force. "Previous cycle" values (27 / 9 / 6) were **hard-coded**, not computed.

Screenshots: `qa/evidence/before/` (1440 px and 390 px, every route).

## Findings from the independent baseline audit
See `qa/ISSUES.json` / `qa/ISSUE_BACKLOG.csv` for the full list with severity, evidence and resolution, `qa/REMEDIATION_PLAN.md` for what is still open, `qa/RELEASE_CHECKLIST.md` and `qa/RELEASE_DECISION.he.md` for the release decision.
