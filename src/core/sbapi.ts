// Supabase runtime — the server side of one request, independent of Deno/Node so it can be unit-tested.
//
// The Edge Function (supabase/functions/l360-api/index.ts) verifies the Supabase JWT and calls `serveApi`
// with the verified user id. Business operations run through the SAME shared core as the other runtimes
// (handle() in ./server.ts: permissions, validation, versions, per-field audit); this file only adds:
//   • identity → person mapping through app.profiles (+ organisation/role compatibility, deactivation),
//   • an atomic commit: changed rows + audit + change feed in one Postgres transaction with version checks,
//   • idempotency keys, admin account management, and status codes.
// Nothing here trusts the client for identity, role or organisation.
import { handle, type Op, type OpResult, type Store } from './server';
import type { AuditEntry, Person, Tables } from './types';
import { TABLE_NAMES } from './types';

export interface Profile {
  user_id: string; person_id: string; org_id: string; org_name?: string; active: boolean;
  must_change_password: boolean; allowed_roles: string[];
}
export interface Change { tbl: string; id: string; expected: number | null; row: Record<string, unknown> }
export interface ApplyArgs { changes: Change[]; audit: AuditEntry[]; user: string; org: string; correlation: string; idem?: string; result?: unknown }
export class DbConflict extends Error {}
export class DbDuplicate extends Error {}

export interface Db {
  profile(userId: string): Promise<Profile | null>;
  snapshot(): Promise<{ records: Record<string, unknown[]>; audit: AuditEntry[] }>;
  /** One transaction. Throws DbConflict when a row's version moved, DbDuplicate on a replayed idempotency key. */
  apply(a: ApplyArgs): Promise<void>;
  idempotent(key: string, userId: string): Promise<unknown | null>;
  adminUsers(): Promise<unknown[]>;
  upsertProfile(a: { actorUser: string; actorPerson: string; user: string; person: string; org: string; active?: boolean; mustChange?: boolean }): Promise<void>;
  status(): Promise<Record<string, unknown>>;
}
export interface AuthAdmin {
  createUser(email: string, password: string): Promise<string>;
  setPassword(userId: string, password: string): Promise<void>;
  /** Blocks sign-in and refresh for a deactivated user (and lifts the block). */
  setBlocked(userId: string, blocked: boolean): Promise<void>;
}
export interface Deps { db: Db; auth: AuthAdmin }

export type AdminOp =
  | { kind: 'admin_users' }
  | { kind: 'admin_status' }
  | { kind: 'admin_create_user'; email: string; person_id: string; org_id: string }
  | { kind: 'admin_set_active'; user_id: string; active: boolean }
  | { kind: 'admin_reset_password'; user_id: string };
export type ApiOp = Op | AdminOp | { kind: 'whoami' } | { kind: 'password_changed' };

export interface ApiRequest { userId: string; op: ApiOp; idem?: string | null; correlation: string }
export interface ApiResponse { status: number; body: Record<string, unknown> }

const STATUS: Record<string, number> = { conflict: 409, permission: 403, validation: 422, bad_request: 400, unknown_user: 403, access_denied: 403, must_change_password: 403, error: 500 };
const fail = (type: string, message: string): ApiResponse => ({ status: STATUS[type] ?? 500, body: { ok: false, error: { type, message } } });
const WRITE_KINDS = new Set(['update', 'create', 'delete', 'undo']);
export const CONFLICT_MESSAGE = 'הרשומה עודכנה בינתיים על ידי משתמש אחר. הנתונים רועננו — בדקו את הערכים ונסו שוב.';
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEM = /^[A-Za-z0-9_-]{8,100}$/;

/** Turn the records map from l360_snapshot into the Tables shape the core expects (every table present). */
export function toTables(records: Record<string, unknown[]>): Tables {
  return Object.fromEntries(TABLE_NAMES.map((t) => [t, (records[t] ?? []) as unknown[]])) as unknown as Tables;
}

/** Rows that differ between two table sets (new id → insert, version moved → update with the old version as the guard). */
export function diffTables(before: Tables, after: Tables): Change[] {
  const out: Change[] = [];
  for (const t of TABLE_NAMES) {
    const old = new Map(((before[t] ?? []) as { id: string; version: number }[]).map((r) => [r.id, r]));
    for (const r of (after[t] ?? []) as unknown as (Record<string, unknown> & { id: string; version: number })[]) {
      const prev = old.get(r.id);
      if (!prev) out.push({ tbl: t, id: r.id, expected: null, row: r });
      else if (prev.version !== r.version) out.push({ tbl: t, id: r.id, expected: prev.version, row: r });
    }
  }
  return out;
}

/** A temporary password that meets the project policy (12+ chars, lower, upper, digit). Shown once to the admin. */
export function tempPassword(len = 16): string {
  const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789'];
  const all = sets.join('');
  const rnd = new Uint32Array(len);
  crypto.getRandomValues(rnd);
  const chars = Array.from(rnd, (n, i) => (i < sets.length ? sets[i] : all)[n % (i < sets.length ? sets[i].length : all.length)]);
  // Shuffle so the guaranteed classes are not always first.
  const order = new Uint32Array(len); crypto.getRandomValues(order);
  return chars.map((c, i) => [order[i], c] as const).sort((a, b) => a[0] - b[0]).map(([, c]) => c).join('');
}

/** Resolve the caller. Null person = no access (unknown, deactivated, closed role, or role not allowed in the organisation). */
async function identify(deps: Deps, userId: string, data: Tables): Promise<{ profile: Profile; person: Person } | ApiResponse> {
  const profile = await deps.db.profile(userId);
  if (!profile) return fail('unknown_user', 'החשבון אינו משויך לאף משתמש במערכת. פנו למנהל המערכת.');
  if (!profile.active) return fail('access_denied', 'החשבון הושבת. פנו למנהל המערכת.');
  const person = data.people.find((p) => p.id === profile.person_id && !p.deleted_at && p.active !== false);
  if (!person || person.role === 'ministry_viewer') return fail('access_denied', 'אין לחשבון הרשאת גישה פעילה. פנו למנהל המערכת.');
  if (!profile.allowed_roles.includes(person.role)) return fail('access_denied', 'התפקיד אינו מותר בארגון שאליו משויך החשבון. פנו למנהל המערכת.');
  return { profile, person };
}

export async function serveApi(req: ApiRequest, deps: Deps, today: string): Promise<ApiResponse> {
  const op = req.op as ApiOp | undefined;
  if (!op || typeof op !== 'object' || typeof (op as { kind?: unknown }).kind !== 'string') return fail('bad_request', 'בקשה לא תקינה');
  if (req.idem != null && !IDEM.test(req.idem)) return fail('bad_request', 'מפתח חזרתיות לא תקין');

  const snap = await deps.db.snapshot();
  const data = toTables(snap.records);
  const who = await identify(deps, req.userId, data);
  if ('status' in who) return who;
  const { profile, person } = who;
  const meta = { org_id: profile.org_id, org_name: profile.org_name, must_change_password: profile.must_change_password };

  if (op.kind === 'whoami') return { status: 200, body: { ok: true, me: person, ...meta } };
  if (op.kind === 'password_changed') {
    await deps.db.upsertProfile({ actorUser: req.userId, actorPerson: person.id, user: req.userId, person: profile.person_id, org: profile.org_id, mustChange: false });
    return { status: 200, body: { ok: true } };
  }
  if (profile.must_change_password) return fail('must_change_password', 'יש להחליף את הסיסמה הזמנית לפני שממשיכים.');
  if (op.kind.startsWith('admin_')) return admin(op as AdminOp, req, deps, person, data);

  // Idempotent replay: a write retried after a lost answer returns the first answer.
  if (req.idem && WRITE_KINDS.has(op.kind)) {
    const prior = await deps.db.idempotent(req.idem, req.userId);
    if (prior) return { status: 200, body: { ...(prior as object), replayed: true } };
  }

  const before = structuredClone(data);
  // The core appends to the audit array it is given, so remember which entries existed BEFORE the call.
  const known = new Set(snap.audit.map((e) => e.id));
  let saved: { data: Tables; audit: AuditEntry[] } | null = null;
  const store: Store = { load: () => ({ data, audit: snap.audit }), save: (d, a) => { saved = { data: d, audit: a }; } };
  // The directory maps the verified auth user id to its person; handle() re-checks the person (active, closed roles).
  const out: OpResult = handle(store, op as Op, req.userId, { [req.userId.toLowerCase()]: profile.person_id }, today);
  if (!out.ok) return { status: STATUS[out.error.type] ?? 500, body: out as unknown as Record<string, unknown> };
  const body = { ...out, ...meta } as Record<string, unknown>;
  if (!saved) return { status: 200, body };

  const s = saved as { data: Tables; audit: AuditEntry[] };
  const changes = diffTables(before, s.data);
  const newAudit = s.audit.filter((e) => !known.has(e.id));
  const result = { ok: true, me: person, row: out.row, auditIds: out.auditIds };
  try {
    await deps.db.apply({ changes, audit: newAudit, user: req.userId, org: profile.org_id, correlation: req.correlation, idem: req.idem ?? undefined, result });
  } catch (e) {
    if (e instanceof DbConflict) return fail('conflict', CONFLICT_MESSAGE);
    if (e instanceof DbDuplicate && req.idem) {
      const prior = await deps.db.idempotent(req.idem, req.userId);
      if (prior) return { status: 200, body: { ...(prior as object), replayed: true } };
    }
    throw e;
  }
  return { status: 200, body };
}

async function admin(op: AdminOp, req: ApiRequest, deps: Deps, me: Person, data: Tables): Promise<ApiResponse> {
  if (me.role !== 'admin') return fail('permission', 'פעולה זו שמורה למנהל המערכת.');
  const ok = (extra: Record<string, unknown> = {}): ApiResponse => ({ status: 200, body: { ok: true, ...extra } });
  switch (op.kind) {
    case 'admin_users': return ok({ users: await deps.db.adminUsers() });
    case 'admin_status': return ok({ status: await deps.db.status() });
    case 'admin_create_user': {
      const email = String(op.email ?? '').trim().toLowerCase();
      if (!EMAIL.test(email)) return fail('validation', 'כתובת דוא"ל לא תקינה');
      const person = data.people.find((p) => p.id === op.person_id && !p.deleted_at);
      if (!person) return fail('validation', 'האדם לא נמצא ברשימת האנשים');
      const users = (await deps.db.adminUsers()) as { person_id: string }[];
      if (users.some((u) => u.person_id === person.id)) return fail('validation', 'לאדם זה כבר יש חשבון');
      const orgs = await orgRoles(deps, op.org_id);
      if (!orgs) return fail('validation', 'ארגון לא מוכר');
      if (!orgs.includes(person.role)) return fail('validation', 'התפקיד של האדם אינו מותר בארגון שנבחר');
      const password = tempPassword();
      const uid = await deps.auth.createUser(email, password);
      await deps.db.upsertProfile({ actorUser: req.userId, actorPerson: me.id, user: uid, person: person.id, org: op.org_id, active: true, mustChange: true });
      // The temporary password is returned once, to the admin only, and never stored or logged by the app.
      return ok({ user_id: uid, temp_password: password });
    }
    case 'admin_set_active': {
      if (!UUID.test(String(op.user_id))) return fail('bad_request', 'מזהה משתמש לא תקין');
      if (op.user_id === req.userId) return fail('validation', 'אי אפשר להשבית את החשבון שלך');
      const u = ((await deps.db.adminUsers()) as { user_id: string; person_id: string; org_id: string }[]).find((x) => x.user_id === op.user_id);
      if (!u) return fail('validation', 'החשבון לא נמצא');
      await deps.db.upsertProfile({ actorUser: req.userId, actorPerson: me.id, user: u.user_id, person: u.person_id, org: u.org_id, active: !!op.active });
      await deps.auth.setBlocked(u.user_id, !op.active);
      return ok();
    }
    case 'admin_reset_password': {
      if (!UUID.test(String(op.user_id))) return fail('bad_request', 'מזהה משתמש לא תקין');
      const u = ((await deps.db.adminUsers()) as { user_id: string; person_id: string; org_id: string }[]).find((x) => x.user_id === op.user_id);
      if (!u) return fail('validation', 'החשבון לא נמצא');
      const password = tempPassword();
      await deps.auth.setPassword(u.user_id, password);
      await deps.db.upsertProfile({ actorUser: req.userId, actorPerson: me.id, user: u.user_id, person: u.person_id, org: u.org_id, mustChange: true });
      return ok({ temp_password: password });
    }
    default: return fail('bad_request', 'פעולה לא מוכרת');
  }
}

async function orgRoles(deps: Deps, orgId: string): Promise<string[] | null> {
  const st = await deps.db.status();
  const orgs = (st.orgs ?? {}) as Record<string, string[]>;
  return orgs[orgId] ?? null;
}
