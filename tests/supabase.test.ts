import { describe, expect, it } from 'vitest';
import { buildSeed } from '../src/seed/seed';
import { DEMO_TODAY } from '../src/config/settings';
import { serveApi, diffTables, tempPassword, toTables, DbConflict, type Db, type Deps, type Profile, type ApplyArgs } from '../src/core/sbapi';
import { RemoteRepository, type ConflictInfo, type SyncState, type Transport } from '../src/core/remote';
import type { AuditEntry, Tables } from '../src/core/types';

// An in-memory stand-in for the Postgres RPCs, with the same version guard as public.l360_apply.
function fakeDb() {
  const tables = buildSeed();
  let records: Record<string, Record<string, unknown>[]> = JSON.parse(JSON.stringify(tables));
  let audit: AuditEntry[] = [];
  const profiles = new Map<string, Profile>();
  const idem = new Map<string, unknown>();
  const applied: ApplyArgs[] = [];
  const add = (user_id: string, person_id: string, org_id: string, extra: Partial<Profile> = {}) =>
    profiles.set(user_id, { user_id, person_id, org_id, active: true, must_change_password: false, allowed_roles: org_id === 'treasury' ? ['treasury'] : ['arrangements_lead', 'drafting_lead', 'referent', 'drafter', 'measurement_lead', 'management', 'admin'], ...extra });
  const db: Db = {
    profile: async (u) => profiles.get(u) ?? null,
    snapshot: async () => JSON.parse(JSON.stringify({ records, audit })),
    async apply(a) {
      const next = JSON.parse(JSON.stringify(records)) as typeof records;
      for (const c of a.changes) {
        const rows = (next[c.tbl] ??= []);
        const i = rows.findIndex((r) => r.id === c.id);
        if (c.expected === null) { if (i >= 0) throw new DbConflict('dup'); rows.push(c.row); }
        else { if (i < 0 || rows[i].version !== c.expected) throw new DbConflict('version'); rows[i] = c.row; }
      }
      records = next; audit = [...audit, ...a.audit]; applied.push(a);
      if (a.idem) idem.set(a.idem, a.result);
    },
    idempotent: async (k) => idem.get(k) ?? null,
    adminUsers: async () => [...profiles.values()].map((p) => ({ ...p, email: `${p.person_id}@example.test` })),
    upsertProfile: async (a) => { const cur = profiles.get(a.user); profiles.set(a.user, { ...(cur ?? { allowed_roles: ['admin', 'referent', 'arrangements_lead'], must_change_password: true, active: true }), user_id: a.user, person_id: a.person, org_id: a.org, ...(a.active !== undefined ? { active: a.active } : {}), ...(a.mustChange !== undefined ? { must_change_password: a.mustChange } : {}) } as Profile); },
    status: async () => ({ orgs: { moj: ['arrangements_lead', 'referent', 'admin', 'drafter'], treasury: ['treasury'] } }),
  };
  const created: string[] = [];
  const deps: Deps = { db, auth: { createUser: async () => { const id = crypto.randomUUID(); created.push(id); return id; }, setPassword: async () => undefined, setBlocked: async () => undefined } };
  return { deps, add, applied, tables, profiles };
}
const req = (userId: string, op: unknown, idem?: string) => ({ userId, op: op as never, idem, correlation: crypto.randomUUID() });

describe('Supabase server core (sbapi)', () => {
  it('diffTables finds inserts and version moves, nothing else', () => {
    const a = buildSeed(); const b: Tables = JSON.parse(JSON.stringify(a));
    b.tasks[0] = { ...b.tasks[0], version: b.tasks[0].version + 1, title: 'x' };
    b.tasks.push({ ...b.tasks[1], id: 'new_task' });
    const d = diffTables(a, b);
    expect(d).toHaveLength(2);
    expect(d.find((c) => c.id === 'new_task')?.expected).toBeNull();
    expect(d.find((c) => c.id === a.tasks[0].id)?.expected).toBe(a.tasks[0].version);
  });

  it('toTables fills every table', () => {
    const t = toTables({ people: [] });
    expect(Object.keys(t).length).toBeGreaterThan(20);
    expect(t.decisions).toEqual([]);
  });

  it('temporary passwords meet the policy and differ', () => {
    const a = tempPassword(), b = tempPassword();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(12);
    expect(/[a-z]/.test(a) && /[A-Z]/.test(a) && /\d/.test(a)).toBe(true);
  });

  it('unknown, deactivated and wrong-organisation accounts are refused', async () => {
    const f = fakeDb();
    expect((await serveApi(req('nobody', { kind: 'snapshot' }), f.deps, DEMO_TODAY)).body).toMatchObject({ ok: false, error: { type: 'unknown_user' } });
    f.add('u1', 'p04', 'moj', { active: false });
    expect((await serveApi(req('u1', { kind: 'snapshot' }), f.deps, DEMO_TODAY)).status).toBe(403);
    f.add('u2', 'p04', 'treasury'); // a referent placed in the Treasury organisation
    expect((await serveApi(req('u2', { kind: 'snapshot' }), f.deps, DEMO_TODAY)).body).toMatchObject({ error: { type: 'access_denied' } });
    f.add('u3', 'p59', 'moj'); // ministry viewer stays closed
    expect((await serveApi(req('u3', { kind: 'snapshot' }), f.deps, DEMO_TODAY)).status).toBe(403);
  });

  it('must change a temporary password before anything else', async () => {
    const f = fakeDb(); f.add('u', 'p01', 'moj', { must_change_password: true });
    expect((await serveApi(req('u', { kind: 'snapshot' }), f.deps, DEMO_TODAY)).body).toMatchObject({ error: { type: 'must_change_password' } });
    expect((await serveApi(req('u', { kind: 'password_changed' }), f.deps, DEMO_TODAY)).status).toBe(200);
    expect((await serveApi(req('u', { kind: 'snapshot' }), f.deps, DEMO_TODAY)).status).toBe(200);
  });

  it('a write commits changed rows and only the NEW audit entries, atomically', async () => {
    const f = fakeDb(); f.add('lead', 'p01', 'moj');
    const item = f.tables.legislative_items[0];
    const r = await serveApi(req('lead', { kind: 'update', table: 'legislative_items', id: item.id, patch: { title: 'בדיקה' }, expectedVersion: item.version }), f.deps, DEMO_TODAY);
    expect(r.status).toBe(200);
    expect(f.applied).toHaveLength(1);
    expect(f.applied[0].changes.map((c) => c.id)).toEqual([item.id]);
    expect(f.applied[0].audit.length).toBeGreaterThan(0);
    expect(f.applied[0].audit.every((e) => e.row_id === item.id && e.actor_id === 'p01')).toBe(true);
    // Second write: the earlier audit is not sent again.
    await serveApi(req('lead', { kind: 'update', table: 'legislative_items', id: item.id, patch: { title: 'בדיקה 2' }, expectedVersion: item.version + 1 }), f.deps, DEMO_TODAY);
    expect(f.applied[1].audit.every((e) => e.new_value === 'בדיקה 2' || e.field !== 'title')).toBe(true);
  });

  it('stale version → 409 conflict; idempotent replay returns the first answer', async () => {
    const f = fakeDb(); f.add('lead', 'p01', 'moj');
    const item = f.tables.legislative_items[0];
    const op = { kind: 'update', table: 'legislative_items', id: item.id, patch: { title: 'א' }, expectedVersion: item.version };
    expect((await serveApi(req('lead', op, 'key-12345678'), f.deps, DEMO_TODAY)).status).toBe(200);
    const replay = await serveApi(req('lead', op, 'key-12345678'), f.deps, DEMO_TODAY);
    expect(replay.body.replayed).toBe(true);
    expect(f.applied).toHaveLength(1);
    expect((await serveApi(req('lead', op), f.deps, DEMO_TODAY)).status).toBe(409);
  });

  it('admin operations: only admins; role must fit the organisation; temp password returned once', async () => {
    const f = fakeDb(); f.add('adm', 'p57', 'moj'); f.add('lead', 'p01', 'moj');
    expect((await serveApi(req('lead', { kind: 'admin_users' }), f.deps, DEMO_TODAY)).status).toBe(403);
    const bad = await serveApi(req('adm', { kind: 'admin_create_user', email: 'x@example.test', person_id: 'p04', org_id: 'treasury' }), f.deps, DEMO_TODAY);
    expect(bad.status).toBe(422);
    const ok = await serveApi(req('adm', { kind: 'admin_create_user', email: 'ref@example.test', person_id: 'p04', org_id: 'moj' }), f.deps, DEMO_TODAY);
    expect(ok.status).toBe(200);
    expect(String(ok.body.temp_password).length).toBeGreaterThanOrEqual(12);
    const dup = await serveApi(req('adm', { kind: 'admin_create_user', email: 'ref2@example.test', person_id: 'p04', org_id: 'moj' }), f.deps, DEMO_TODAY);
    expect(dup.status).toBe(422);
    expect((await serveApi(req('adm', { kind: 'admin_set_active', user_id: 'adm', active: false }), f.deps, DEMO_TODAY)).status).toBe(400);
  });
});

describe('RemoteRepository saving states and conflict details', () => {
  it('reports saving → saved, and on a conflict gives original / server / attempted values', async () => {
    const f = fakeDb(); f.add('lead', 'p01', 'moj');
    const transport: Transport = { send: async (op) => (await serveApi(req('lead', op), f.deps, DEMO_TODAY)).body as never };
    const states: SyncState[] = []; const conflicts: ConflictInfo[] = [];
    const repo = await RemoteRepository.connect(transport, { today: DEMO_TODAY, onState: (s) => states.push(s), onConflict: (c) => conflicts.push(c) });
    const item = repo.list('legislative_items')[0];
    // Someone else edits first (server side).
    await serveApi(req('lead', { kind: 'update', table: 'legislative_items', id: item.id, patch: { title: 'שרת' }, expectedVersion: item.version }), f.deps, DEMO_TODAY);
    repo.update('legislative_items', item.id, { title: 'שלי' }, item.version, repo.me);
    expect(states.at(-1)?.pending).toBe(1);
    await repo.flush();
    expect(states.at(-1)).toMatchObject({ pending: 0, error: { type: 'conflict' } });
    expect(conflicts[0].fields[0]).toMatchObject({ field: 'title', server: 'שרת', attempted: 'שלי' });
    expect(repo.get('legislative_items', item.id)?.title).toBe('שרת');
    const cur = repo.get('legislative_items', item.id)!;
    repo.update('legislative_items', item.id, { title: 'שלי' }, cur.version, repo.me);
    await repo.flush();
    expect(states.at(-1)?.error).toBeUndefined();
    expect(states.at(-1)?.lastSyncAt).toBeTruthy();
  });
});
