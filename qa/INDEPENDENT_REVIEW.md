# Independent QA review: Legislation 360 v2

| | |
|---|---|
| Branch / commits reviewed | `claude/l360-v2`, `ae65b73..c870d99` (5 commits). HEAD moved from `a6a1436` to `c870d99` during the review; the new commits change only a11y markup in 4 UI files, plus docs and QA files. Every finding below was re-checked against `c870d99`. |
| Reviewer | Independent agent. I did not write this code, and I did not change product code. |
| Environment | Node 22.23.5, Chromium (Playwright), served by `vite preview` on :4180. Firefox and WebKit are not available. |
| Scratch evidence | `/tmp/claude-0/s/872844549026/scratchpad/review/` (`probe.ts`, `kpi.ts`, `sweep.cjs`, `flows2.cjs`, `clock.cjs`, `counts.cjs`, screenshots) |

## 1. Commands run

| Command | Result |
|---|---|
| `npm test` | Pass: 3 files, 40 tests (run on `a6a1436` and again on `c870d99`) |
| `npx tsc --noEmit -p .` | Pass (exit 0) |
| `npx tsc --noEmit -p server` | Pass (exit 0) |
| `npm run build` | Pass. Main chunk 404 kB (125 kB gzip); screens are lazy chunks. |
| Route sweep (own script): 20 routes × 1440 and 390 px, console/page errors, failed requests, external requests, horizontal overflow, axe WCAG 2.1 A/AA, every Storage call | 0 console or page errors. 0 external requests. 0 overflow. **0 axe violations.** Every Storage get/set/remove used an `l360.` key, and a planted foreign key survived. One aborted request for `tutorial.webm` on the dashboard; this is media preload in headless Chromium and harmless. |
| Repository/server probe (`probe.ts`, bundled with rolldown and run in Node) | See findings H1–H3 and M4 |
| Independent KPI recomputation from `buildSeed()` (`kpi.ts`) | Matches the UI (section 2) |
| Local HTTP server (`server/http/main.ts`, `NODE_ENV=production`, file store) | No identity → 403. Identity claimed in the request body → 403. A spoofed `x-goog-authenticated-user-email` header → **200, accepted** (documented open item). Path traversal (`/../../etc/passwd`, `%2e%2e`) → index.html, no leak. CSP and `X-Frame-Options` headers present. |
| Browser clock forced to 2025-03-01 (`clock.cjs`) | Business data picks up the system clock (finding M1) |

**Not run, so not verified:** Firefox and WebKit; the 1024 and 768 px viewports (my own runs covered only 1440 and 390); the Postgres store; the Docker image; a real Apps Script deployment; a visual check of the printed card (I reviewed the print code only); a full keyboard-only pass of all six study tasks.

## 2. Requirement-by-requirement verdicts

### KPI recomputation (seed, today = 2026-12-11)
| KPI | My recomputation | UI shows | Verdict |
|---|---|---|---|
| Days to tabling (15.02.2027) | 66 | 66 | Verified |
| Critical-blocked items | 17 of 28 active units (it02, 04, 05, 07, 09, 10, 12, 13, 17–22, 25, 26, 30) | 17 / 28 | Verified |
| Confirmation rate today | 19 / 28 = 68% | 68% (19 of 28) | Verified |
| Critical share | 61%, above the 30% alarm | Calibration banner shown, thresholds unchanged | Verified (brief 3.4) |

### Work rules (brief)
| Requirement | Verdict | Evidence |
|---|---|---|
| Only `l360.` storage keys; never read, write or clear others | Verified | `src/core/storage.ts:5-46` (prefix guard; `clearOwnKeys` filters by prefix); `src/auth/accessCode.ts` uses raw storage but only `l360.access` and `l360.attempts`; the sweep instrumented every Storage call on 40 page loads. |
| "Today" = 2026-12-11, not the system clock | **Fails** | `DEMO_TODAY` is used for rules, but `MemoryRepository` stamps `updated_at` with `new Date()` (`src/core/repository.ts:57`), and `findExceptions` uses `updated_at` as the exception's "since" date (`src/core/rules.ts:134,154`). See M1. |
| No external services or heavy libraries | Verified | Only `react` and `react-dom` at runtime; fonts and video are self-hosted; 0 external requests in the sweep. |
| "Computed, not AI" | Verified | `src/core/ai.ts` is a rule engine labelled as such; metrics come from `src/config/metrics.ts`. Synthetic history uses a seeded PRNG (`src/core/snapshots.ts`). |
| Thresholds, severities, colours and terms in config | Verified | `src/config/{settings,statuses,metrics,measurement,glossary}.ts`. No hex colour literals in components other than `#fff` and `#ccc`. |
| Existing routes and `#/item/<id>` deep links | Verified | All 8 routes, `item/it01|it03|law1` and anchors load with an h1; unknown routes fall back to the dashboard. |
| Telemetry local, no names or IDs | Verified, with a defect | `src/core/telemetry.ts` records role, screen, event and time, capped at 5,000. Item and task IDs appear in `detail`; no person IDs. The "median time to close" figure can never be computed (M7). |
| One commit per task (work rule 2) | Fails (process) | 3 feature commits for 15 tasks |

### Brief tasks 1–15 (summary)
| Task | Verdict | Evidence or gap |
|---|---|---|
| 1 Tokens and StatusBadge | Verified | `src/config/statuses.ts`; "objects" (red) and "no response" (orange) are separate |
| 2 Glossary and Term | Verified | 33 terms, `TODO: לאשר` markers, `#/glossary` |
| 3 Severity model | Verified | `EXCEPTION_SEVERITY` matches the proposal; owner, since and anchor on each hit. The "since" value is wrong after edits (M1). |
| 4 Navigation by role | Partially verified | Landing pages per role work. The red badge counts all critical *items* for every user, not the current user's critical exceptions, and has no `title` (M6). "תיאומים" is grouped under "היום" instead of "פריטים". |
| 5 Dashboard | Partially verified | The three KPIs are correct and clickable. Gaps: "Decide today" shows only 8 critical items, no warnings and no days-open count. The pages chart has no required-pace line and runs left to right. The days card has no pages-vs-pace figure. The morning brief does not open with the most critical item. The "+17 מאתמול" deltas come from synthetic history without a demo label. |
| 6 My work | Partially verified | Tasks are sorted by due date with a "באיחור" text badge. No grouping into overdue / today / this week / later. The empty state has no link to the dashboard. |
| 7 All items | Partially verified | Read-only by default, `aria-sort`, column chooser saved to `l360.items.cols`, CSV export. Filters for stage, referent and type are missing, and so is the "חסומים" saved view. CSV export does not neutralise formulas. |
| 8 Item page | Partially verified | Exceptions are sorted with anchors. The history shows only the last 15 entries and omits coordination, decision and indicator changes. |
| 9 Timeline | Verified (code and screenshot) | Gantt view, original vs current dates, key-date lines |
| 10 Coordination | Partially verified | Summaries, blocker filter and side drawer work. Its population differs from the dashboard metric (M5). |
| 11 Effectiveness charts | Partially verified | `role="img"`, data-table fallback and line styles. Per-law quadrant shown. I did not check every 11.x item visually. |
| 12 Metrics dictionary, telemetry, admin usage | Partially verified | Dictionary complete. `drilldown` is never tracked; median time to close is always "—" (M7). |
| 13 Feedback, study mode, SUS | Verified (code) | `l360.feedback`, `l360.study`; SUS formula correct (`Study.tsx:22`) |
| 14 Accessibility and responsive | Partially verified | 0 axe violations (Chromium, 1440 and 390); focus ring visible; skip link; reduced-motion. At 390 px the video takes the first screen and the "today" chip is hidden. 1024 and 768 not verified by me. Firefox and WebKit not verified. |
| 15 Final QA and consistency | **Fails** | Blocked counts disagree: dashboard metric 16, coordination "רק חסימות" 17, items "active" 29 vs 28 units (M5). |

### Security and data rules (original spec)
| Requirement | Verdict | Evidence |
|---|---|---|
| Fictional data only (`src/seed`) | Verified | No real e-mails (only `example.test` in tests and docs) and no real keys. URLs point to `example.org`. |
| No secrets in code | Verified, with a note | `pages.yml:28` commits a fallback SHA-256 of the access code (salted with a constant). That is acceptable only because the gate is not security. |
| Permissions enforced in the Repository/server | **Fails** | A negative UI-path test passed: as a referent on a foreign item (it03), with `disabled` stripped and Save clicked, the repository threw `PermissionError`. But origin-only patches skip the check entirely (H1), and the create path skips field rules (H2). |
| Access gate presented as convenience, not security | Verified | README "מגבלה" note; `CLAUDE.md`; `accessCode.ts` header comment |

### Data model
| Requirement | Verdict | Evidence |
|---|---|---|
| Stable ids, version and timestamps | Verified, with defects | `Row` type. The timestamp is the system clock (M1). |
| Soft delete only | Verified | No hard delete exists; `softDelete` sets `deleted_at`. |
| Stale writes rejected | Verified | Probe: `ConflictError`; server returns 409 (`tests/runtime.test.ts`) |
| Every write audited per field | **Fails** | An origin-only update produced 0 audit rows (H1). Creates are logged as a single `*` entry without field values. |
| Imports keep original value and source; suspicious dates flagged, not fixed | Partially verified | `src/core/importer.ts` keeps `origin` and flags out-of-cycle years. Impossible dates such as `31.02.2026` are accepted as valid, because V8 `Date.parse` rolls them over (L1). |

### CDO measurement concept
| Requirement | Verdict | Evidence |
|---|---|---|
| Tool / goal split, efficiency separate, order I→P→O→Out→Imp→Eff | Verified | `types.ts` (`INDICATOR_ORDER`, `axisOf`); lists sorted; efficiency kept out of the diagnosis matrix (`rules.ts:240`) |
| At most 10 indicators (5 core + 5 supplementary) | **Partially verified** | Enforced only by a hidden UI button and the gate-2 checklist. The repository accepted 14 indicators on `law1`, and a sixth core indicator is not blocked (M4). |
| 20-field card; field 17 mandatory | Verified | `indicatorProblems` blocks the write (`validation.ts:44`); the card shows all 20 fields. Field 13 is not editable and is auto-derived (M3). |
| Missing baseline shown as "יש למדוד" and never invented | **Fails downstream** | Card and chart show "יש למדוד". But the Meddadin export writes `baseline.value: 0` and a year-0 scenario of 0 (`measurement.ts:94,103`); new-indicator scenarios use the year-1 target as the baseline (`measure.tsx:159`); thresholds use 0 (M3). |
| Scenario chart: green solid / red dashed / orange wide-dashed, caption Baseline \| יעד \| כישלון | Verified | `charts.tsx:110-135`, `styles.css:17` |
| Proportionality: 3+ deep → deep | Verified | `measurement.ts:11-16` |
| M&E: baseline before commencement, 24-month interim, ex-post 36–60, temporary provision 6 months before expiry, ITS/DiD/SCM/Matching | Partially verified | The plan text is correct (`monitoringPlan`). The exception engine schedules only 12/24/36 and never tracks the 36–60 window (`settings.ts:58`). The four methods are present. |
| Goodhart counter-metric per core indicator | Verified | Validation requires it for core indicators |
| ROI / SROI / break-even marked "הנחה; יש לאמת" | Verified | Wizard part G and the print summary. The Meddadin export calls an undiscounted figure `npv` and hard-codes `irr: 0` without the assumption mark (L3). |
| Printed card signature | Verified (code) | `CDO_SIGNATURE` strings match the requirement exactly; cover page and footer. Not rendered to PDF by me. |

### Runtimes
| Requirement | Verdict | Evidence |
|---|---|---|
| Server takes identity only from its own source | Verified (design) | `handle(store, op, identity, directory)`; the body cannot set identity (403 when tried). In memory mode the role switcher is a demo-only convenience. |
| The IAP header is trusted without JWT verification | Known gap, documented | Spoofed header accepted. Listed as open item 1 in `server/README.md`. Blocks pilot/production use of the HTTP runtime. |
| Remote client correctness | **Fails** | Ids are not mapped for dependent creates (H3) |
| Unverified parts labelled | Verified | `server/README.md` (Postgres ❌, Docker ❌), `gas/README.md` ("Not deployed"), `pg-store.ts` and `Code.js` headers. Small inconsistency: the `Code.js` header says "Drive-backed script storage" while the code uses a Sheet. |
| Docs truthful | Partially | README says "every write audited per field", "today is not the computer clock" and "every action can be undone"; H1, M1 and M2 contradict all three. `BASELINE.md` and the README point to `qa/ISSUES.json` and to release-decision files that do not exist. |

## 3. Findings by severity

### High

**H1. Origin-only patch: write with no permission check and no audit, by any role.**
In `repository.ts:84-91` the field `origin` is removed from the permission check and from the audit loop, yet it is still applied, and the version is bumped.
*Repro:* `repo.update('legislative_items','it02',{origin:{title:{original:'FORGED',source:'x',batch:'b'}}},v, management)` → accepted, 0 audit entries. The same call through `handle()` as management succeeds. The Intake screen also sends origin together with other fields.
*Fix:* treat `origin` as a normal field. Require write permission on the fields it describes (or `import` rights), audit it, and reject an `origin` key from clients on the server except with `via:'import'` by an import-capable role.

**H2. The create path bypasses field-level rules and lifecycle.**
`create` calls `canWrite(...,'*',...)`, and `validateWrite` checks gate transitions only when a `before` row exists. Update permission is also checked only against the `before` row.
*Repro (probe):* (a) `arrangements_lead` creates `measurement_gates {gate:2, state:'approved', approver_id}`, so a gate is approved by a non-measurement role and a duplicate gate row is created. (b) A referent creates a new `legislative_items` row. (c) A referent creates a task on a foreign item (`owner_id = self`); the UI even shows "משימה חדשה" there. (d) A referent moves their own task to a foreign item via `{item_id}`.
*Fix:* on create, check every supplied field (or a role/table create allow-list). Force new gates to `not_started` and allow one gate per item and gate number. Check the permission against both the `before` and `after` rows (parent-changing fields). Add negative tests.

**H3. Remote runtime (pilot/production): dependent creates reference client-side ids.**
The mirror assigns one id and the server another; later operations queued with the local id point to nothing.
*Repro (probe):* `RemoteRepository.create('indicators')`, then `create('indicator_targets',{indicator_id: created.id})` → on the server the target references `ind_…nv` while the indicator is `ind_…oz`, an orphan. The wizard's `onOpen(id)` after creating a card has the same flaw (`Wizard.tsx:60`).
*Fix:* let the client propose ids (UUIDs) that the server accepts after validation, or have the server return an id map that the queue rewrites before sending later operations.

### Medium

**M1. The system clock feeds business data.** `updated_at` comes from `new Date()`, and exception "since" / days-open use it.
*Repro:* browser clock set to 2025-03-01; lead edits it13's page count → dashboard: "שער מדידה 2 לא אושר … מאז 01.03.2025", while the demo date is 11.12.2026. Even with a correct clock, any unrelated edit resets the exception's age.
*Fix:* pass `now` derived from `DEMO_TODAY` in the demo. Store when each exception condition started (gate stage entry, milestone date) instead of the row's `updated_at`.

**M2. Undo reverts only the last sub-write of a compound action, yet reports success.** `useWrite` reads `lastAuditIds()`, which `create`/`update` reset on each call.
*Repro:* lead confirms it04 → clicks "ביטול" → toast "השינוי בוטל", the confirmation row is soft-deleted, but `last_confirmed` stays today and the item still shows as confirmed. The AI queue's approve has the same flaw: the created task survives the undo.
*Fix:* collect audit ids across the whole `fn()` (a transaction or batch API on the Repository), and make compound writes atomic.

**M3. The missing-baseline rule is broken downstream.** Thresholds are invented and field 13 cannot be edited.
`toMeddadin` exports `baseline.value: 0` and scenario year 0 = 0. New-indicator scenarios use `targets[0]` as the baseline. `IndicatorEditor.save` overwrites thresholds on every save (green = year-2 target, red = baseline or 0).
*Fix:* export `null` plus `status:"יש למדוד"`; do not generate scenarios or thresholds until a baseline exists; add field 13 to the editor.

**M4. The 10-indicator (5 core + 5 supplementary) cap is enforced only in the UI.** The repository accepted 14 indicators on one item, and a new indicator defaults to core.
*Fix:* enforce the cap in `validateWrite('indicators')` per item or card, counting the core/supplementary split.

**M5. Inconsistent populations (brief 15.2).** The `approver_blocks` metric is 16. The Coordination "רק חסימות" view lists 17, because it includes the split chapter it03. The dashboard concentration chart also includes it03 and does not filter `deleted_at`. Items "active" shows 29 while the dashboard shows 28 units.
*Fix:* use `activeUnits()` and a single shared `isBlocking()` helper in every screen, and add a unit test asserting equality across screens.

**M6. The nav badge (brief 4.3) is not per user.** It shows the global count of distinct critical items (17) for every role, with `aria-label="17 פריטים"` and no `title`.
*Fix:* count `hits.filter(h => h.owner_id === me.id && h.severity === 'critical')`, and label it "N חריגים קריטיים באחריותך".

**M7. Admin "median time to close" can never be computed.** Telemetry opens record the detail `kind:item_id`, closes record `task:id`, so they never match. The `drilldown` event is never logged.
*Fix:* use a shared exception key, and log drill-downs from the KPI and bar links.

### Low
- **L1.** `parseDate` and `isIsoDate` accept impossible dates (`31.02.2026` → valid). Validate the round trip of y/m/d and flag the value as suspicious.
- **L2.** Observation-to-year mapping differs: the chart uses `Math.round` (`charts.tsx:116`) and the rules use `Math.ceil` (`rules.ts:200`). An observation at 1.4 years falls in year 1 on the chart and year 2 in the diagnosis.
- **L3.** The Meddadin export labels the year-4 target as `y5`, calls an undiscounted figure `npv`, hard-codes `irr: 0`, and maps "medium" proportionality to "low". None of it carries the assumption mark.
- **L4.** CSV export has no formula-injection guard (cells starting with `= + - @`); the importer already flags formulas on input.
- **L5.** Permission errors show raw codes (`"referent"`, `legislative_items.coordination_status`) in the Hebrew UI.
- **L6.** The version check runs before the permission check, so unauthorised users learn row versions (409 instead of 403).
- **L7.** The server allows `ALLOW_SEED=1` when `NODE_ENV=production`. Directory keys are not lower-cased, while identities are.
- **L8.** Brief UX gaps listed in section 2 (tasks 4–8 and 14 at 390 px); the feedback button overlaps content at 390 px.
- **L9.** Docs: `qa/ISSUES.json` and the release-decision files referenced by `BASELINE.md` and the README are missing. The `Code.js` storage comment contradicts the code. One commit for many tasks.

## 4. Go / No-Go

| Scope | Opinion | Reason |
|---|---|---|
| (a) Public synthetic-data demo | **Conditional Go** | The data is fictional, the app is local-only, with no external calls, 0 axe violations (Chromium) and correct KPIs. Before showing it as "permissions enforced in the Repository" and "every write audited", fix H1 and H2 (small changes) and M1 and M2, or soften the README claims. Firefox and Safari behaviour is not verified. Human UAT is required. |
| (b) Controlled pilot (Apps Script) | **No-Go** | H1 and H2 (authorisation and audit gaps in the shared server handler), H3 (data corruption in the remote client), M1, an Apps Script runtime that was never deployed, and no cross-browser or real-user testing. |
| (c) Production | **No-Go** | Everything blocking the pilot, plus: unverified IAP JWT (spoofable header confirmed), Postgres store never compiled or run, Docker image not built, no backups or pen-test, and no load or concurrency test across instances. |

---

## Addendum A — verification round 1 (independent agent, HEAD 3854e85, 2026-12-11)

A fresh reviewer agent re-checked every finding against the code (it read the code, wrote temporary probe tests, and changed no tracked files).

| Finding | Verdict at 3854e85 |
|---|---|
| H1, H3, M2, M7, L1, L2, L4, L6, L7 | Fixed |
| H2 | Partial: gates could be created already `submitted`/`approved`, and duplicated per (item, gate) |
| M1 | Partial: in pilot/production the UI's "today" was still the demo date (N1) |
| M3 | Partial: seed indicator `ia4` kept thresholds derived from a placeholder 0; new indicators defaulted to 0/0/0; scenario lines anchored on the year-1 target |
| M4 | Partial: the cap could be bypassed by moving `item_id`, by splitting item vs attached card, or with no item/card |
| M5, M6, L5, L8, L9 | Partial |
| L3 | Open (Meddadin format awaiting confirmation) |

New defects: **N1** (High, pilot/prod) frozen UI date in remote runtimes; **N2** (Medium) `id`/`created_at` patchable in the memory runtime; **N3** (Medium) client-chosen audit `via` and forgeable `origin` on create; **N4** (Medium) undo overwrote later changes by others; **N5** (Low, latent) undo of a soft delete is a no-op; **N6** (Low) a standalone card created by a referent without `author_id` becomes uneditable for them.

Recommendation at 3854e85: demo **conditional Go**, pilot **No-Go**, production **No-Go**.

### Developer response (after round 1)
Fixed N1–N4, H2 remainder (gate born `not_started`, one per item and gate number), M4 remainder (one cap per law/topic across item and attached cards; unassigned indicators rejected), M3 remainder (unset thresholds stay empty everywhere; seed `ia4` cleaned; scenario caption marks the year-1 anchor as "הנחה; יש לאמת"), M5/M6 remainder (single "blocked" definition; badge labelled), H3 id prefix, L5 (Hebrew gate/date messages), L9 (Code.js comment, docs). Not fixed: N5 (latent: no delete action in the UI), N6, L3, the pace line (L8), IAP JWT verification and the rest of the production scope.
Evidence: `npm test` 55/55; `npm run build`, `build:server`, `build:gas` pass; sweep 72 pages 0 problems / 0 axe; flows 17/17; HTTP smoke (403 for an unauthorised stale write, server date in the snapshot, system-field patch rejected, CSP, no PII in logs).

## Addendum B — verification round 2 (independent agent, a4e44b3)

| Item | Verdict |
|---|---|
| N1, N2, M3, M5/M6, H3 | Fixed |
| N3 | Partial: `origin` still accepted with `via: 'ai_suggestion'`, which any client could claim |
| N4 | Partial: undo of a *create* deleted a row someone else had edited since; undo of a soft delete is a no-op (N5, latent) |
| H2 | Partial: an *update* could move a gate to another item or change its number (duplicates); `gate: 7` accepted |
| M4 | Partial: moving a card to a full item; made-up card ids; non-existent `item_id`; `gateReadiness` counted only `item_id` |

Regressions: none (import, wizard, indicator editor, AI approval and its undo, own-create undo all still work). Advice: bump `SEED_VERSION`.
Recommendation at a4e44b3: demo **Go**; Apps Script pilot **conditional Go for internal trusted users** once N3/N4/H2/M4 close; production **No-Go**.

### Developer response (after round 2)
- N3: `origin` on create only with `via: 'import'`; the server grants `ai_suggestion` only to the roles that approve suggestions.
- N4: undo refuses to delete a created row that someone else changed since.
- H2: a gate's item and number are immutable, and the number must be 1 or 2.
- M4: the item and card of an indicator must exist; attaching a card cannot push an item over the cap; `gateReadiness` counts the same group as the cap.
- `SEED_VERSION` 4; badge per brief 4.3 (current user's critical exceptions); "decide today" up to 10 rows (brief 5.2).
- Evidence: `npm test` 60/60; builds pass; sweep 72/0/0 axe; flows 17/17. These last fixes are covered by unit tests but were **not re-verified by a third independent round**. Still open: N5 (latent), N6, L3, the L8 pace line, IAP JWT verification, and a real Apps Script / Cloud Run deployment.
