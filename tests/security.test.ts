/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyIapJwt, type JwkSet } from '../server/http/iap';
import { isSafeUrl } from '../src/core/validation';
import { buildSeed } from '../src/seed/seed';
import { DEMO_TODAY } from '../src/config/settings';
import { MemoryRepository } from '../src/core/repository';

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const keys = async (): Promise<JwkSet> => ({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
const AUD = '/projects/1/global/backendServices/2';
const NOW = 1_800_000_000;
const jwt = (payload: object, header: object = { alg: 'ES256', kid: 'k1' }, key = privateKey) => {
  const h = b64u(JSON.stringify(header)), p = b64u(JSON.stringify(payload));
  return `${h}.${p}.${b64u(sign('sha256', Buffer.from(`${h}.${p}`), { key, dsaEncoding: 'ieee-p1363' }))}`;
};
const good = { iss: 'https://cloud.google.com/iap', aud: AUD, iat: NOW - 10, exp: NOW + 600, email: 'User@Example.test' };

describe('IAP JWT verification', () => {
  it('accepts a valid token and returns the lower-cased e-mail', async () => {
    expect(await verifyIapJwt(jwt(good), AUD, keys, NOW)).toBe('user@example.test');
  });
  it('rejects forged, expired, wrong-audience, wrong-issuer, alg:none and missing tokens', async () => {
    expect(await verifyIapJwt(jwt(good, undefined, other.privateKey), AUD, keys, NOW)).toBeNull();
    expect(await verifyIapJwt(jwt({ ...good, exp: NOW - 120 }), AUD, keys, NOW)).toBeNull();
    expect(await verifyIapJwt(jwt({ ...good, aud: '/projects/9/x' }), AUD, keys, NOW)).toBeNull();
    expect(await verifyIapJwt(jwt({ ...good, iss: 'https://evil.example' }), AUD, keys, NOW)).toBeNull();
    const none = `${b64u(JSON.stringify({ alg: 'none', kid: 'k1' }))}.${b64u(JSON.stringify(good))}.`;
    expect(await verifyIapJwt(none, AUD, keys, NOW)).toBeNull();
    expect(await verifyIapJwt(undefined, AUD, keys, NOW)).toBeNull();
    expect(await verifyIapJwt(jwt(good), '', keys, NOW)).toBeNull();
    const [h, , s] = jwt(good).split('.');
    expect(await verifyIapJwt(`${h}.${b64u(JSON.stringify({ ...good, email: 'admin@example.test' }))}.${s}`, AUD, keys, NOW)).toBeNull();
  });
});

describe('stored links', () => {
  it('only http(s) URLs are accepted', () => {
    expect(isSafeUrl('https://example.org/a')).toBe(true);
    for (const u of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>', 'vbscript:x', '//evil', 'file:///etc/passwd']) expect(isSafeUrl(u)).toBe(false);
  });
  it('the repository refuses a javascript: document link', () => {
    const t = buildSeed();
    const repo = new MemoryRepository(t, { today: DEMO_TODAY, now: () => '2026-12-11T09:00:00.000Z' });
    const lead = t.people.find((p) => p.role === 'arrangements_lead')!;
    expect(() => repo.create('documents', { item_id: 'it01', kind: 'memo', title: 'x', url: 'javascript:alert(document.cookie)' } as never, lead)).toThrow();
  });
});

// ---- Findings of the independent security review (F2–F9) ----
import { handle, type Store } from '../src/core/server';
import { toCSV } from '../src/ui/kit';
import { UNDO_MAX_IDS } from '../src/core/repository';
import type { AuditEntry, Person, Tables } from '../src/core/types';

function world() {
  const t = buildSeed();
  const repo = new MemoryRepository(t, { today: DEMO_TODAY, now: () => '2026-12-11T09:00:00.000Z' });
  const by = (role: Person['role']) => t.people.find((p) => p.role === role)!;
  const item = t.legislative_items.find((i) => i.lead_referent_id)!;
  const ref = t.people.find((p) => p.id === item.lead_referent_id)!;
  return { t, repo, by, item, ref, lead: by('arrangements_lead'), mgmt: by('management'), admin: by('admin') };
}

describe('F2 create is deny-by-default', () => {
  it('read-only roles create nothing, and an empty row never skips the field checks', () => {
    const w = world();
    for (const table of ['people', 'cycles', 'documents', 'tasks', 'measurement_cards'] as const) expect(() => w.repo.create(table, {} as never, w.mgmt)).toThrow();
    expect(() => w.repo.create('people', {} as never, w.ref)).toThrow();
    expect(() => w.repo.create('cycles', {} as never, w.lead)).toThrow();
  });
  it('a measurement card is born with its author; an author-less card cannot be claimed', () => {
    const w = world();
    expect(() => w.repo.create('measurement_cards', { title: 'x' } as never, w.ref)).toThrow();
    const other = w.t.people.find((p) => p.role === 'referent' && p.id !== w.ref.id)!;
    expect(() => w.repo.create('measurement_cards', { title: 'x', author_id: other.id } as never, w.ref)).toThrow();
  });
});

describe('F3 deletion is privileged', () => {
  it('a referent cannot soft-delete their own item or a child row, by patch or by delete', () => {
    const w = world();
    const task = w.repo.create('tasks', { item_id: w.item.id, title: 'בדיקה', owner_id: w.ref.id, due: DEMO_TODAY, status: 'open', source: 'manual' } as never, w.ref);
    expect(() => w.repo.update('tasks', task.id, { deleted_at: 'x' } as never, task.version, w.ref)).toThrow(/הרשאה/);
    expect(() => w.repo.softDelete('tasks', task.id, task.version, w.ref)).toThrow(/הרשאה/);
    expect(() => w.repo.update('legislative_items', w.item.id, { deleted_at: 'x' } as never, w.item.version, w.ref)).toThrow();
    w.repo.softDelete('tasks', task.id, task.version, w.lead);
    expect(w.repo.get('tasks', task.id)).toBeUndefined();
  });
  it('undo of your own creation still removes the row', () => {
    const w = world();
    const task = w.repo.create('tasks', { item_id: w.item.id, title: 'בדיקה', owner_id: w.ref.id, due: DEMO_TODAY, status: 'open', source: 'manual' } as never, w.ref);
    w.repo.undo(w.repo.lastAuditIds(), w.ref);
    expect(w.repo.get('tasks', task.id)).toBeUndefined();
  });
});

describe('F6 undo limits', () => {
  it('refuses oversized lists and other people\'s changes', () => {
    const w = world();
    expect(() => w.repo.undo(Array.from({ length: UNDO_MAX_IDS + 1 }, (_, i) => `aud_${i}`), w.ref)).toThrow();
    w.repo.update('legislative_items', w.item.id, { title: 'x' } as never, w.item.version, w.lead);
    const ids = w.repo.lastAuditIds();
    expect(() => w.repo.undo(ids, w.ref)).toThrow(/הרשאה/);
    w.repo.undo(ids, w.lead);
  });
});

describe('F7 provenance on update', () => {
  it('origin changes only on the import path', () => {
    const w = world();
    expect(() => w.repo.update('legislative_items', w.item.id, { title: 'y', origin: { title: { source: 'fake', row: 1 } } } as never, w.item.version, w.lead)).toThrow(/הרשאה/);
  });
});

function srv() {
  let saved = JSON.stringify({ data: buildSeed(), audit: [] as AuditEntry[] });
  const store: Store = { load: () => JSON.parse(saved), save: (data: Tables, audit: AuditEntry[]) => { saved = JSON.stringify({ data, audit }); } };
  const t = buildSeed();
  const item = t.legislative_items.find((i) => i.lead_referent_id)!;
  const dir = { 'lead@example.test': t.people.find((p) => p.role === 'arrangements_lead')!.id, 'ref@example.test': item.lead_referent_id!, 'admin@example.test': t.people.find((p) => p.role === 'admin')!.id };
  return { item, call: (op: Parameters<typeof handle>[1], who: string) => handle(store, op, who, dir, DEMO_TODAY) };
}

describe('F4 shape checks at the server boundary', () => {
  it('rejects objects in plain fields, type changes, odd field names and oversized strings', () => {
    const s = srv();
    const upd = (patch: Record<string, unknown>) => s.call({ kind: 'update', table: 'legislative_items', id: s.item.id, patch, expectedVersion: s.item.version }, 'ref@example.test');
    expect(upd({ title: { x: 1 } })).toMatchObject({ ok: false, error: { type: 'bad_request' } });
    expect(upd({ title: ['a'] })).toMatchObject({ ok: false, error: { type: 'bad_request' } });
    expect(upd({ __proto__x: 1 })).toMatchObject({ ok: false, error: { type: 'bad_request' } });
    expect(upd({ title: 'x'.repeat(20001) })).toMatchObject({ ok: false, error: { type: 'bad_request' } });
    expect(upd({ pages_total: Infinity })).toMatchObject({ ok: false });
    expect(s.call({ kind: 'create', table: 'tasks', data: [] as never }, 'lead@example.test')).toMatchObject({ ok: false, error: { type: 'bad_request' } });
  });
  it('unexpected server errors are not echoed to the client', () => {
    const s = srv();
    const r = s.call({ kind: 'update', table: 'legislative_items', id: 'nope', patch: { notes: 'x' }, expectedVersion: 1 }, 'lead@example.test');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).not.toMatch(/TypeError|at |\.ts/);
  });
});

describe('F9 audit visibility', () => {
  it('entries of deleted rows reach only the admin', () => {
    const s = srv();
    const c = s.call({ kind: 'create', table: 'tasks', data: { item_id: s.item.id, title: 'סוד', owner_id: s.item.lead_referent_id, due: DEMO_TODAY, status: 'open', source: 'manual' } }, 'lead@example.test');
    expect(c.ok).toBe(true);
    const row = (c as { row: { id: string; version: number } }).row;
    expect(s.call({ kind: 'delete', table: 'tasks', id: row.id, expectedVersion: row.version }, 'lead@example.test').ok).toBe(true);
    const seen = (who: string) => { const r = s.call({ kind: 'snapshot' }, who); return r.ok ? r.audit!.some((e) => e.row_id === row.id) : null; };
    expect(seen('ref@example.test')).toBe(false);
    expect(seen('admin@example.test')).toBe(true);
  });
});

describe('F8 CSV export', () => {
  it('quotes CR, LF, quotes and commas, and neutralises formulas', () => {
    expect(toCSV([['a\rb']])).toBe('"a\rb"');
    expect(toCSV([['=1+1', 'x,y', 'say "hi"']])).toBe(`'=1+1,"x,y","say ""hi"""`);
  });
});

describe('verifier round 2', () => {
  it('F4: no number-for-string, and nested values keep their shape', () => {
    const s = srv();
    const t = buildSeed();
    const card = t.measurement_cards[0];
    const upd = (patch: Record<string, unknown>) => s.call({ kind: 'update', table: 'legislative_items', id: s.item.id, patch, expectedVersion: s.item.version }, 'ref@example.test');
    expect(upd({ title: 12345 })).toMatchObject({ ok: false, error: { type: 'bad_request' } });
    const cu = (patch: Record<string, unknown>) => s.call({ kind: 'update', table: 'measurement_cards', id: card.id, patch, expectedVersion: card.version }, 'admin@example.test');
    expect(cu({ identification: { title: { a: 1 } } })).toMatchObject({ ok: false, error: { type: 'bad_request' } });
    expect(cu({ problem_numbers: [1, 2, 3] })).toMatchObject({ ok: false, error: { type: 'bad_request' } });
    expect(cu({ chain: { ...card.chain, inputs: 5 } })).toMatchObject({ ok: false, error: { type: 'bad_request' } });
    expect(cu({ problem_numbers: ['א', 'ב', 'ג'] }).ok).toBe(true);
  });
  it('a row cannot be created hidden or with system fields', () => {
    const w = world();
    expect(() => w.repo.create('tasks', { item_id: w.item.id, title: 'x', owner_id: w.ref.id, due: DEMO_TODAY, status: 'open', source: 'manual', deleted_at: 'x' } as never, w.lead)).toThrow(/הרשאה/);
    expect(() => w.repo.create('tasks', { item_id: w.item.id, title: 'x', owner_id: w.ref.id, due: DEMO_TODAY, status: 'open', source: 'manual', version: 9 } as never, w.lead)).toThrow(/הרשאה/);
  });
  it('undo of your own import (with provenance) works', () => {
    const w = world();
    w.repo.update('legislative_items', w.item.id, { title: 'מיובא', origin: { ...(w.item.origin ?? {}), title: { source: 'file.csv', row: 2 } } } as never, w.item.version, w.lead, 'import');
    w.repo.undo(w.repo.lastAuditIds(), w.lead);
    expect(w.repo.get('legislative_items', w.item.id)?.title).toBe(w.item.title);
  });
  it('a malformed card does not crash the checklist', async () => {
    const { cardChecklist } = await import('../src/core/measurement');
    const bad = { identification: { title: { a: 1 } }, problem_numbers: [1, 2, 3], goals: null, chain: { inputs: 5 }, assumptions: 'x', proportionality: null, monitoring: {}, roi: {} };
    expect(() => cardChecklist(bad as never, [])).not.toThrow();
  });
});

describe('shape check keeps legitimate values', () => {
  it('a baseline may be a number or the explicit "missing" state, both ways', () => {
    const s = srv();
    const t = buildSeed();
    const ind = t.indicators.find((i) => typeof i.baseline === 'number')!;
    const r1 = s.call({ kind: 'update', table: 'indicators', id: ind.id, patch: { baseline: { missing: 'not_done' } }, expectedVersion: ind.version }, 'admin@example.test');
    expect(r1.ok).toBe(true);
    const r2 = s.call({ kind: 'update', table: 'indicators', id: ind.id, patch: { baseline: 42 }, expectedVersion: ind.version + 1 }, 'admin@example.test');
    expect(r2.ok).toBe(true);
    expect(s.call({ kind: 'update', table: 'indicators', id: ind.id, patch: { baseline: { missing: 'x', evil: 1 } }, expectedVersion: ind.version + 2 }, 'admin@example.test').ok).toBe(false);
  });
});
