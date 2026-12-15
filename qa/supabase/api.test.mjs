// Integration + RLS tests against the LOCAL Supabase stack (never a remote project).
// Prerequisites: `supabase start`, `supabase db reset`, `npm run build:edge`, `node scripts/seed-demo.mjs`.
// Run: npm run test:supabase
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { seed } from '../../scripts/seed-demo.mjs';

let env, creds, admin;
const sessions = {};
const FN = () => `${env.url}/functions/v1/l360-api`;

async function login(key) {
  const c = createClient(env.url, env.publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signInWithPassword({ email: creds[key].email, password: creds[key].password });
  if (error) throw error;
  sessions[key] = { client: c, token: data.session.access_token };
  return sessions[key];
}
async function api(key, op, headers = {}) {
  const r = await fetch(FN(), { method: 'POST', headers: { authorization: `Bearer ${sessions[key].token}`, apikey: env.publishable, 'content-type': 'application/json', ...headers }, body: JSON.stringify(op) });
  return { status: r.status, body: await r.json() };
}

before(async () => {
  ({ env, creds } = await seed({ quiet: true }));
  assert.equal(env.remote, false, 'tests run against the local stack only');
  admin = createClient(env.url, env.secret, { auth: { persistSession: false, autoRefreshToken: false } });
  // After `supabase db reset` the services restart: wait until auth and the function answer normally.
  for (let i = 0; i < 60; i++) {
    const h = await fetch(`${env.url}/auth/v1/health`, { headers: { apikey: env.publishable } }).catch(() => null);
    const f = await fetch(FN(), { method: 'POST', headers: { apikey: env.publishable }, body: '{}' }).catch(() => null);
    if (h?.ok && f?.status === 401) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  for (const k of Object.keys(creds)) await login(k);
});

test('anonymous caller is refused by the API', async () => {
  const r = await fetch(FN(), { method: 'POST', headers: { apikey: env.publishable, 'content-type': 'application/json' }, body: '{"kind":"snapshot"}' });
  assert.equal(r.status, 401);
});

test('public signup is disabled (invite-only)', async () => {
  const c = createClient(env.url, env.publishable, { auth: { persistSession: false } });
  const { error } = await c.auth.signUp({ email: 'stranger@example.com', password: 'Aa1aaaaaaaaaaaa' });
  assert.ok(error, 'signUp must fail');
});

test('RLS default deny: browser roles cannot read business tables or call service RPCs', async () => {
  const anon = createClient(env.url, env.publishable, { auth: { persistSession: false } });
  for (const c of [anon, sessions.moj_lead.client]) {
    const snap = await c.rpc('l360_snapshot');
    assert.ok(snap.error, 'l360_snapshot must be denied');
    const apply = await c.rpc('l360_apply', { p_changes: [], p_audit: [], p_user: null, p_org: null, p_correlation: crypto.randomUUID() });
    assert.ok(apply.error, 'l360_apply must be denied');
    const users = await c.rpc('l360_admin_users');
    assert.ok(users.error, 'l360_admin_users must be denied');
    const rec = await c.schema('app').from('records').select('*').limit(1);
    assert.ok(rec.error, 'app schema is not exposed');
  }
});

test('user_prefs are private to their owner', async () => {
  const a = sessions.moj_lead.client, b = sessions.moj_referent.client;
  const ins = await a.from('user_prefs').upsert({ user_id: creds.moj_lead.user_id, prefs: { density: 'compact' } }).select();
  assert.ifError(ins.error);
  const other = await b.from('user_prefs').select('*');
  assert.ifError(other.error);
  assert.ok(other.data.every((r) => r.user_id === creds.moj_referent.user_id), 'referent sees only own prefs');
  const steal = await b.from('user_prefs').upsert({ user_id: creds.moj_lead.user_id, prefs: { hacked: true } });
  assert.ok(steal.error, 'cannot write someone else\'s prefs');
});

test('identity comes from the session, not from the client', async () => {
  const r = await api('moj_referent', { kind: 'whoami' });
  assert.equal(r.status, 200);
  assert.equal(r.body.me.id, 'p04');
  assert.equal(r.body.me.role, 'referent');
  assert.equal(r.body.org_id, 'moj');
});

test('Treasury snapshot is least-privilege (no legislative items, trimmed people)', async () => {
  const t = await api('treasury', { kind: 'snapshot' });
  const l = await api('moj_lead', { kind: 'snapshot' });
  assert.equal(t.status, 200);
  assert.equal(t.body.data.legislative_items.length, 0);
  assert.ok(l.body.data.legislative_items.length > 0);
  assert.ok(t.body.data.people.length < l.body.data.people.length);
  assert.ok(t.body.audit.every((e) => ['cycles', 'decisions', 'anchor_cards', 'procedure_stages', 'lists'].includes(e.table)));
});

test('write is versioned, audited in the same transaction, and a stale write gets a conflict', async () => {
  const s = await api('moj_lead', { kind: 'snapshot' });
  const item = s.body.data.legislative_items[0];
  const before = (await admin.rpc('l360_status')).data.audit;
  const ok = await api('moj_lead', { kind: 'update', table: 'legislative_items', id: item.id, patch: { title: 'עדכון בדיקה 1' }, expectedVersion: item.version });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.row.version, item.version + 1);
  const after = (await admin.rpc('l360_status')).data.audit;
  assert.ok(after > before, 'audit rows were written');
  // Second user still holds the old version → conflict, nothing written.
  const stale = await api('moj_lead', { kind: 'update', table: 'legislative_items', id: item.id, patch: { title: 'עדכון ישן' }, expectedVersion: item.version });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.type, 'conflict');
  assert.equal((await admin.rpc('l360_status')).data.audit, after, 'a refused write leaves no audit');
});

test('permissions are enforced on the server (referent cannot edit an item that is not theirs; treasury cannot touch items)', async () => {
  const s = await api('moj_lead', { kind: 'snapshot' });
  const foreign = s.body.data.legislative_items.find((i) => i.lead_referent_id !== 'p04');
  const r = await api('moj_referent', { kind: 'update', table: 'legislative_items', id: foreign.id, patch: { title: 'x' }, expectedVersion: foreign.version });
  assert.equal(r.status, 403);
  const t = await api('treasury', { kind: 'update', table: 'legislative_items', id: foreign.id, patch: { title: 'x' }, expectedVersion: foreign.version });
  assert.ok([403, 422].includes(t.status));
});

test('idempotency key: a retried write is applied once', async () => {
  const s = await api('moj_lead', { kind: 'snapshot' });
  const item = s.body.data.legislative_items[1];
  const key = `test-${crypto.randomUUID()}`;
  const op = { kind: 'update', table: 'legislative_items', id: item.id, patch: { title: 'חזרתיות' }, expectedVersion: item.version };
  const a = await api('moj_lead', op, { 'idempotency-key': key });
  const b = await api('moj_lead', op, { 'idempotency-key': key });
  assert.equal(a.status, 200);
  assert.equal(b.status, 200, JSON.stringify(b.body));
  assert.equal(b.body.replayed, true);
  const s2 = await api('moj_lead', { kind: 'snapshot' });
  assert.equal(s2.body.data.legislative_items.find((i) => i.id === item.id).version, item.version + 1);
});

test('admin operations are refused for non-admins', async () => {
  const r = await api('moj_lead', { kind: 'admin_users' });
  assert.equal(r.status, 403);
});

test('admin creates an account (temp password, must change), deactivates it, and the user is locked out', async () => {
  const email = `invitee-${Date.now()}@example.com`;
  const c = await api('admin', { kind: 'admin_create_user', email, person_id: 'p05', org_id: 'moj' });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.ok(c.body.temp_password.length >= 12);
  // Wrong organisation for the role is refused.
  const bad = await api('admin', { kind: 'admin_create_user', email: `x-${Date.now()}@example.com`, person_id: 'p06', org_id: 'treasury' });
  assert.equal(bad.status, 422);

  const u = createClient(env.url, env.publishable, { auth: { persistSession: false } });
  const si = await u.auth.signInWithPassword({ email, password: c.body.temp_password });
  assert.ifError(si.error);
  creds.invitee = { email, password: c.body.temp_password };
  sessions.invitee = { client: u, token: si.data.session.access_token };
  const blocked = await api('invitee', { kind: 'snapshot' });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.type, 'must_change_password');
  const np = 'Bb2' + crypto.randomUUID().replace(/-/g, '');
  assert.ifError((await u.auth.updateUser({ password: np })).error);
  assert.equal((await api('invitee', { kind: 'password_changed' })).status, 200);
  assert.equal((await api('invitee', { kind: 'snapshot' })).status, 200);

  const off = await api('admin', { kind: 'admin_set_active', user_id: c.body.user_id, active: false });
  assert.equal(off.status, 200);
  assert.ok([401, 403].includes((await api('invitee', { kind: 'snapshot' })).status), 'deactivated user is refused even with a live token');
  const again = await createClient(env.url, env.publishable, { auth: { persistSession: false } }).auth.signInWithPassword({ email, password: np });
  assert.ok(again.error, 'deactivated user cannot sign in');
});

test('change feed carries table names only and respects role (Treasury)', async () => {
  const l = await sessions.moj_lead.client.from('change_feed').select('*').order('id', { ascending: false }).limit(20);
  assert.ifError(l.error);
  assert.ok(l.data.length > 0);
  assert.deepEqual(Object.keys(l.data[0]).sort(), ['at', 'id', 'tbl']);
  const t = await sessions.treasury.client.from('change_feed').select('tbl');
  assert.ok(t.data.every((r) => ['cycles', 'people', 'decisions', 'anchor_cards', 'procedure_stages', 'lists'].includes(r.tbl)));
});

test('audit log is append-only even for the service role', async () => {
  const { error } = await admin.schema('app').from('audit_log').delete().neq('id', '');
  assert.ok(error, 'delete on audit_log must fail');
});

test('true concurrency: 5 simultaneous writes with the same version → exactly one wins, the rest get a conflict', async () => {
  const s = await api('moj_lead', { kind: 'snapshot' });
  const item = s.body.data.legislative_items[2];
  const results = await Promise.all([1, 2, 3, 4, 5].map((n) =>
    api('moj_lead', { kind: 'update', table: 'legislative_items', id: item.id, patch: { title: `מקבילי ${n}` }, expectedVersion: item.version })));
  const codes = results.map((r) => r.status).sort();
  assert.equal(codes.filter((c) => c === 200).length, 1, `codes: ${codes}`);
  assert.equal(codes.filter((c) => c === 409).length, 4, `codes: ${codes}`);
});
