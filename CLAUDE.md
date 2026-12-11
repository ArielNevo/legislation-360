# Legislation 360 – working rules

- Hebrew-first RTL UI. Status is always shown as a word, never by colour alone.
- One codebase, three runtimes (memory / gas / http) behind the `Repository` interface in `src/core/repository.ts`.
- Business logic is pure and unit-tested in `src/core`. Permissions are enforced inside the Repository, the UI only hides buttons.
- Every write is versioned and audited per field; stale writes fail with `ConflictError`. Soft delete only.
- Never invent or commit real ministry data. Demo data lives in `src/seed` and is fictional.
- The access-code gate (`src/auth`) is a convenience layer for the public demo, not a security boundary.
- Run `npm test` and `npm run build` before committing.
