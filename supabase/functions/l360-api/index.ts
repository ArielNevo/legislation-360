// l360-api — the only write path of the Supabase runtime.
// Verifies the caller's Supabase session, then runs the shared core (bundled from src/core/sbapi.ts into
// ./_core.mjs by `npm run build:edge`). The service key below is provided by the platform as an environment
// variable at runtime (supabase-js is bundled into _core.mjs: no runtime network imports); it is never in the repository and never sent to the browser.
// deno-lint-ignore-file no-explicit-any
import { createClient, serveApi, DbConflict, DbDuplicate } from './_core.mjs';
type Deps = any;

const URL_ = Deno.env.get('SUPABASE_URL')!;
// Hosted projects expose the new secret keys as a JSON dictionary (SUPABASE_SECRET_KEYS); the legacy service_role key is the fallback.
function serverKey(): string {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default; if (k) return k; } catch { /* fall through */ }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!legacy) throw new Error('No server key in the function environment');
  return legacy;
}
const KEY = serverKey();
const ORIGINS = (Deno.env.get('L360_ALLOWED_ORIGINS') ?? 'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4180,http://localhost:4180')
  .split(',').map((s) => s.trim()).filter(Boolean);
const MAX_BODY = 300_000;
const sb = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

/** Business date: pinned by L360_TODAY (demo/pilot rehearsal) or today's date in Israel. */
const today = () => Deno.env.get('L360_TODAY') ?? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) {
    if (error.hint === 'conflict' || error.code === '40001') throw new DbConflict(error.message);
    if (error.hint === 'duplicate') throw new DbDuplicate(error.message);
    throw new Error(`${fn}: ${error.message}`);
  }
  return data as T;
}

const deps: Deps = {
  db: {
    profile: (u) => rpc('l360_profile', { p_user: u }),
    // The 5,000 most recent audit entries travel with each request (history + undo); older ones stay in the DB (export, admin).
    snapshot: () => rpc('l360_snapshot', { p_audit_limit: 5000 }),
    apply: (a) => rpc('l360_apply', { p_changes: a.changes, p_audit: a.audit, p_user: a.user, p_org: a.org, p_correlation: a.correlation, p_idem: a.idem ?? null, p_result: a.result ?? null }),
    idempotent: (k, u) => rpc('l360_idempotent', { p_idem: k, p_user: u }),
    adminUsers: () => rpc('l360_admin_users'),
    upsertProfile: (a) => rpc('l360_admin_upsert_profile', { p_actor_user: a.actorUser, p_actor_person: a.actorPerson, p_user: a.user, p_person: a.person, p_org: a.org, p_active: a.active ?? null, p_must_change: a.mustChange ?? null }),
    status: () => rpc('l360_status'),
  },
  auth: {
    async createUser(email, password) {
      const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true });
      if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
      return data.user.id;
    },
    async setPassword(id, password) {
      const { error } = await sb.auth.admin.updateUserById(id, { password });
      if (error) throw new Error(`setPassword: ${error.message}`);
    },
    async setBlocked(id, blocked) {
      const { error } = await sb.auth.admin.updateUserById(id, { ban_duration: blocked ? '876000h' : 'none' } as any);
      if (error) throw new Error(`setBlocked: ${error.message}`);
    },
  },
};

const SECURITY = { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' };
function cors(origin: string | null): Record<string, string> {
  if (!origin || !ORIGINS.includes(origin)) return {};
  return { 'access-control-allow-origin': origin, vary: 'Origin', 'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization, apikey, content-type, idempotency-key, x-client-info', 'access-control-max-age': '600' };
}
const json = (status: number, body: unknown, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...SECURITY, ...cors(origin), 'content-type': 'application/json; charset=utf-8' } });

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (origin && !ORIGINS.includes(origin)) return json(403, { ok: false, error: { type: 'permission', message: 'מקור לא מורשה' } }, null);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json(405, { ok: false, error: { type: 'bad_request', message: 'POST בלבד' } }, origin);

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = token ? await sb.auth.getUser(token) : { data: { user: null } };
  if (!auth?.user) return json(401, { ok: false, error: { type: 'unauthenticated', message: 'יש להתחבר מחדש.' } }, origin);

  const text = await req.text();
  if (text.length > MAX_BODY) return json(413, { ok: false, error: { type: 'bad_request', message: 'הבקשה גדולה מדי' } }, origin);
  let op: unknown;
  try { op = JSON.parse(text); } catch { return json(400, { ok: false, error: { type: 'bad_request', message: 'בקשה לא תקינה' } }, origin); }

  const correlation = crypto.randomUUID();
  try {
    const r = await serveApi({ userId: auth.user.id, op: op as any, idem: req.headers.get('idempotency-key'), correlation }, deps, today());
    return json(r.status, r.body, origin);
  } catch (e) {
    // Details go to the function log with the correlation id; the browser gets a generic message.
    console.error(correlation, e instanceof Error ? e.message : String(e));
    return json(500, { ok: false, error: { type: 'error', message: `שגיאת שרת (מזהה: ${correlation.slice(0, 8)})` } }, origin);
  }
});
