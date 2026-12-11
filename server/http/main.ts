// Production runtime (scaffold): one Node process on Cloud Run, behind Identity-Aware Proxy (IAP).
//
// - Identity: in production ONLY the verified IAP JWT (`x-goog-iap-jwt-assertion`, see ./iap.ts) with
//   IAP_AUDIENCE set; without it every request is refused (fail closed). Outside production the plain IAP
//   e-mail header or DEV_IDENTITY is accepted for local runs.
// - Every write runs through the shared handler (src/core/server.ts): permissions, validation,
//   versions and the audit log are enforced here, not in the browser.
// - Writes are serialised in-process. The JSON file store is for local runs and tests; the Postgres
//   store (server/http/pg-store.ts, Drizzle) is the production target and is NOT yet verified.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { handle, type Op, type Store } from '../../src/core/server';
import { googleKeys, verifyIapJwt } from './iap';
import { buildSeed } from '../../src/seed/seed';
import { DEMO_TODAY } from '../../src/config/settings';
import type { AuditEntry, Tables } from '../../src/core/types';

const PORT = Number(process.env.PORT ?? 8080);
const PROD = process.env.NODE_ENV === 'production';
const DEV = !PROD && process.env.DEV === '1';
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? 'dist');
const DATA_FILE = resolve(process.env.DATA_FILE ?? 'data/l360.json');
// e-mail → person id. Lives outside the repository (mounted secret / env), never in code.
const DIRECTORY: Record<string, string> = Object.fromEntries(Object.entries(JSON.parse(process.env.USER_DIRECTORY ?? '{}') as Record<string, string>).map(([k, v]) => [k.trim().toLowerCase(), v]));
/** Business "today": APP_TODAY if pinned; in production the real date in Israel; otherwise the demo date. Evaluated per request. */
const today = () => process.env.APP_TODAY ?? (PROD ? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) : DEMO_TODAY);
const MAX_BODY = 1_000_000;

/** JSON file store: atomic write via rename. Seeds fictional demo data on first run when ALLOW_SEED=1. */
export function fileStore(path: string): Store {
  return {
    load() {
      if (!existsSync(path)) {
        if (process.env.ALLOW_SEED !== '1' || PROD) throw new Error(`אין קובץ נתונים ב-${path}`); // never seed demo data in production
        return { data: buildSeed(), audit: [] };
      }
      return JSON.parse(readFileSync(path, 'utf8')) as { data: Tables; audit: AuditEntry[] };
    },
    save(data, audit) {
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify({ data, audit }));
      renameSync(tmp, path);
    },
  };
}

const store = fileStore(DATA_FILE);
let chain: Promise<unknown> = Promise.resolve();
const serial = <T>(f: () => T): Promise<T> => { const p = chain.then(f); chain = p.catch(() => undefined); return p; };

const IAP_AUDIENCE = process.env.IAP_AUDIENCE ?? '';
const iapKeys = googleKeys();
if (PROD && !IAP_AUDIENCE) console.error('IAP_AUDIENCE is not set: every API request will be refused (fail closed).');

async function identity(req: IncomingMessage): Promise<string | null> {
  if (PROD) {
    const jwt = req.headers['x-goog-iap-jwt-assertion'];
    return verifyIapJwt(typeof jwt === 'string' ? jwt : undefined, IAP_AUDIENCE, iapKeys).catch(() => null);
  }
  // SEC (F12): unverified identities are accepted only in an explicit local-development run (DEV=1).
  // A deployment that forgets NODE_ENV=production therefore fails closed instead of trusting a header.
  if (!DEV) return null;
  const iap = req.headers['x-goog-authenticated-user-email'];
  if (typeof iap === 'string') return iap.replace(/^accounts\.google\.com:/, '');
  return process.env.DEV_IDENTITY ?? null;
}

const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; script-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};
const STATUS: Record<string, number> = { conflict: 409, permission: 403, validation: 422, bad_request: 400, unknown_user: 403, error: 500 };
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp4': 'video/mp4', '.webm': 'video/webm', '.vtt': 'text/vtt', '.jpg': 'image/jpeg', '.png': 'image/png' };

function send(res: ServerResponse, status: number, body: string | Buffer, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { ...SECURITY_HEADERS, 'content-type': type, 'cache-control': type.startsWith('application/json') ? 'no-store' : 'public, max-age=300' });
  res.end(body);
}

async function readBody(req: IncomingMessage): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error('too large');
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function api(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') return send(res, 405, '{"ok":false}');
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return send(res, 415, '{"ok":false}');
  // CSRF defence in depth: a browser request from another origin is refused (JSON content type already forces a preflight).
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin !== 'null') { try { if (new URL(origin).host !== req.headers.host) return send(res, 403, '{"ok":false}'); } catch { return send(res, 403, '{"ok":false}'); } }
  let op: Op;
  try { op = JSON.parse(await readBody(req)); } catch { return send(res, 400, JSON.stringify({ ok: false, error: { type: 'bad_request', message: 'בקשה לא תקינה' } })); }
  const who = await identity(req);
  // Anonymous or unverified callers are refused before any data is loaded.
  if (!who) return send(res, 403, JSON.stringify({ ok: false, error: { type: 'unknown_user', message: 'נדרשת הזדהות ארגונית' } }));
  const out = await serial(() => handle(store, op, who, DIRECTORY, today()));
  // Log the operation without personal data: kind, table and outcome only.
  console.log(JSON.stringify({ at: new Date().toISOString(), op: op?.kind, table: (op as { table?: string })?.table, ok: out.ok, err: out.ok ? undefined : out.error.type }));
  send(res, out.ok ? 200 : STATUS[out.error.type] ?? 500, JSON.stringify(out));
}

async function files(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://x');
  const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  let path = join(STATIC_DIR, rel);
  if (path !== STATIC_DIR && !path.startsWith(STATIC_DIR + sep)) return send(res, 404, 'not found', 'text/plain');
  try { if ((await stat(path)).isDirectory()) path = join(path, 'index.html'); } catch { path = join(STATIC_DIR, 'index.html'); }
  try { send(res, 200, await readFile(path), TYPES[extname(path)] ?? 'application/octet-stream'); } catch { send(res, 404, 'not found', 'text/plain'); }
}

export const server = createServer((req, res) => {
  const p = (req.url ?? '/').split('?')[0];
  if (p === '/healthz') return send(res, 200, '{"ok":true}');
  (p === '/api' ? api(req, res) : files(req, res)).catch((e) => { console.error(e); send(res, 500, '{"ok":false}'); });
});

if (process.env.NO_LISTEN !== '1') server.listen(PORT, () => console.log(`legislation-360 http runtime on :${PORT} (${PROD ? 'production' : 'dev'})`));
