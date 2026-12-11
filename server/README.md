# Production runtime — HTTP on Cloud Run (scaffold)

Status: **runs and is tested locally with the JSON file store. Not deployed, not verified on Cloud Run, Postgres store not verified.**
Enabling production is a separately approved scope (backend + identity), per the release decision in `qa/`.

| Part | File | Verified? |
|---|---|---|
| Shared handler: permissions, validation, versions, audit on the server | `src/core/server.ts` | ✅ unit tests (`tests/runtime.test.ts`) |
| Client mirror + write queue + undo id mapping | `src/core/remote.ts` | ✅ unit tests, ✅ browser end-to-end against the local server |
| Node HTTP server, IAP identity header, security headers, static files | `server/http/main.ts` | ✅ local smoke test (identity, 403/409, traversal, CSP) |
| Postgres store via Drizzle (optimistic `WHERE version =` in one transaction) | `server/http/pg-store.ts` | ❌ not compiled, not run |
| Container | `Dockerfile` | ❌ not built here (no Docker in the dev container) |

## Run locally
```bash
VITE_RUNTIME=http npm run build && npm run build:server
DEV=1 ALLOW_SEED=1 DEV_IDENTITY=lead@example.test \
USER_DIRECTORY='{"lead@example.test":"p01","ref@example.test":"p04"}' npm run start:server   # http://localhost:8080
```

## Environment
| Variable | Meaning |
|---|---|
| `USER_DIRECTORY` | JSON map e-mail → person id. Mount as a secret; never commit. |
| `DATA_FILE` | JSON store path (local/dev only). |
| `ALLOW_SEED=1` | Seed fictional demo data when the store is empty. Never in production. |
| `IAP_AUDIENCE` | **Required in production.** The IAP audience (`/projects/<number>/global/backendServices/<id>`). The server verifies the signed `x-goog-iap-jwt-assertion` (ES256, Google keys from `www.gstatic.com`, issuer, audience, expiry) and takes the user from its `email` claim. Unset → every API call is refused (fail closed). |
| `DEV` | `1` = local development: accepts the plain IAP e-mail header or `DEV_IDENTITY` without verification. Without it (and always in production) only a verified IAP JWT is accepted. |
| `DEV_IDENTITY` | Pretend identity for local runs. **Used only with `DEV=1`; ignored when `NODE_ENV=production`.** |
| `APP_TODAY` | Fixed "today". Default: the real date in Israel when `NODE_ENV=production`, otherwise the demo date. |

## Before production (open items, not done)
1. ~~Verify the IAP JWT~~ — done (`server/http/iap.ts`, unit-tested with a local key; not yet run against real IAP). Still required: block direct ingress to the service (ingress = internal + load balancer).
2. Install `drizzle-orm` + `pg`, generate migrations from `pg-store.ts`, replace the file store, and run the conflict test against two instances.
3. Cloud SQL backups, PITR, and a restore drill.
4. Rate limiting and request-size limits at the load balancer; structured logs without personal data (the server already logs only op kind, table and outcome).
5. Security review and pen-test of the deployed service by an authorised party.
