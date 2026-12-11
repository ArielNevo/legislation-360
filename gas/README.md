# Pilot runtime — Google Apps Script (scaffold)

Status: **builds; client and server bundles verified in a local browser simulation of `google.script.run`. Not deployed to a real Apps Script project.**

- `npm run build:gas` → `gas/dist/` (`Index.html` with the whole app inlined, `server.js` = shared handler as global `L360`, `Code.js`, `appsscript.json`).
- Identity: `Session.getActiveUser().getEmail()`; the web app runs as the accessing user, domain-only. The client never says who it is.
- Storage: a spreadsheet's `db` sheet, one row per table (chunked JSON) + audit log; every call holds `LockService`'s script lock.
- Script properties: `DB_SPREADSHEET_ID`, `USER_DIRECTORY` (JSON e-mail → person id), optional `APP_TODAY` (default: the real date in Israel; set it to `2026-12-11` for a demo copy), `ALLOW_SEED=1` (demo data only).
- Fonts: HtmlService can't serve the self-hosted fonts, so the pilot falls back to system fonts.

## Deploy (when approved)
```bash
npm i -g @google/clasp && clasp login
cp gas/.clasp.json.example gas/.clasp.json   # set scriptId
npm run build:gas && cd gas && clasp push
```
Limits to check in the pilot: 6-minute execution, 50k chars per cell (handled by chunking), concurrent-user lock waits.
