# Legislation 360 – working rules

- Hebrew-first RTL UI. Status is always shown as a word, never by colour alone.
- One codebase, three runtimes (memory / gas / http) behind the `Repository` interface in `src/core/repository.ts`.
- Business logic is pure and unit-tested in `src/core`. Permissions are enforced inside the Repository, the UI only hides buttons.
- Every write is versioned and audited per field; stale writes fail with `ConflictError`. Soft delete only.
- Never invent or commit real ministry data. Demo data lives in `src/seed` and is fictional.
- The access-code gate (`src/auth`) is a convenience layer for the public demo, not a security boundary.
- Run `npm test` and `npm run build` before committing.
- All behaviour thresholds, severities, status colours/labels and glossary terms live in `src/config/`. Do not hard-code them in components.
- "Today" is `DEMO_TODAY` from `src/config/settings.ts`, never the system clock, in any business calculation.
- localStorage keys must start with `l360.`; go through `src/core/storage.ts`. Never read, write or clear other keys (shared origin).
- Measurement follows the CDO concept in `src/config/measurement.ts`: tool vs goal, max 10 indicators, 20-field card with mandatory limitations, missing baseline = "יש למדוד", three-line scenario charts.
- Before a release: `npm run typecheck`, `npm test`, `npm run build`, then `node qa/e2e/sweep.cjs` and `node qa/e2e/flows.cjs` against `npx vite preview --port 4180`.
- Do not merge to `main` (which deploys) without the owner's explicit UAT approval.
