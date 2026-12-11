import { describe, expect, it } from 'vitest';
import { buildSeed } from '../src/seed/seed';
import { DEMO_TODAY } from '../src/config/settings';
import { handle, type Op, type Store } from '../src/core/server';
import { RemoteRepository, type Transport } from '../src/core/remote';
import type { AuditEntry, Tables } from '../src/core/types';

// A server with an in-memory store that round-trips through JSON (as a file, a sheet or a DB would).
function server() {
  let saved = JSON.stringify({ data: buildSeed(), audit: [] as AuditEntry[] });
  const store: Store = {
    load: () => JSON.parse(saved),
    save: (data: Tables, audit: AuditEntry[]) => { saved = JSON.stringify({ data, audit }); },
  };
  const t = buildSeed();
  const lead = t.people.find((p) => p.role === 'arrangements_lead')!;
  const ref = t.people.find((p) => p.role === 'referent')!;
  const directory = { 'lead@example.test': lead.id, 'ref@example.test': ref.id };
  const call = (op: Op, who: string | null) => handle(store, op, who, directory, DEMO_TODAY);
  const transport = (who: string): Transport => ({ send: async (op) => JSON.parse(JSON.stringify(call(op, who))) });
  return { store, call, transport, lead, ref, t };
}

describe('server handler', () => {
  it('rejects unknown identities and never trusts the client for who it is', () => {
    const s = server();
    expect(s.call({ kind: 'snapshot' }, null)).toMatchObject({ ok: false, error: { type: 'unknown_user' } });
    expect(s.call({ kind: 'snapshot' }, 'someone@example.test')).toMatchObject({ ok: false, error: { type: 'unknown_user' } });
    const r = s.call({ kind: 'snapshot' }, 'LEAD@example.test ');
    expect(r.ok && r.me.id).toBe(s.lead.id);
  });

  it('enforces permissions, versions and validation on the server and persists only successful writes', () => {
    const s = server();
    const other = s.t.legislative_items.find((i) => i.lead_referent_id !== s.ref.id)!;
    const denied = s.call({ kind: 'update', table: 'legislative_items', id: other.id, patch: { title: 'x' }, expectedVersion: other.version }, 'ref@example.test');
    expect(denied).toMatchObject({ ok: false, error: { type: 'permission' } });

    const ok = s.call({ kind: 'update', table: 'legislative_items', id: other.id, patch: { pages_done: 1 }, expectedVersion: other.version }, 'lead@example.test');
    expect(ok.ok).toBe(true);
    expect(s.store.load().data.legislative_items.find((i) => i.id === other.id)!.version).toBe(other.version + 1);

    const stale = s.call({ kind: 'update', table: 'legislative_items', id: other.id, patch: { pages_done: 2 }, expectedVersion: other.version }, 'lead@example.test');
    expect(stale).toMatchObject({ ok: false, error: { type: 'conflict' } });

    const sys = s.call({ kind: 'update', table: 'legislative_items', id: other.id, patch: { version: 99 }, expectedVersion: other.version + 1 }, 'lead@example.test');
    expect(sys).toMatchObject({ ok: false, error: { type: 'bad_request' } });
    expect(s.store.load().audit.filter((a) => a.row_id === other.id)).toHaveLength(1);
  });
});

describe('remote repository', () => {
  it('serves reads from a mirror, sends writes to the server and adopts the server state', async () => {
    const s = server();
    const repo = await RemoteRepository.connect(s.transport('lead@example.test'), { today: DEMO_TODAY });
    expect(repo.me.id).toBe(s.lead.id);
    const item = repo.list('legislative_items')[0];
    repo.update('legislative_items', item.id, { pages_done: 3 }, item.version, repo.me);
    expect(repo.get('legislative_items', item.id)!.pages_done).toBe(3); // optimistic
    await repo.flush();
    expect(s.store.load().data.legislative_items.find((i) => i.id === item.id)!.pages_done).toBe(3);

    // undo from the toast uses local ids; the client maps them to the server's
    repo.update('legislative_items', item.id, { pages_done: 4 }, item.version + 1, repo.me);
    const ids = repo.lastAuditIds(); // read synchronously, as useWrite does
    expect(ids).toHaveLength(1);
    await repo.flush();
    repo.undo(ids, repo.me);
    await repo.flush();
    expect(s.store.load().data.legislative_items.find((i) => i.id === item.id)!.pages_done).toBe(3);
  });

  it('rolls back when the server rejects a write it could not see locally', async () => {
    const s = server();
    const errors: string[] = [];
    const repo = await RemoteRepository.connect(s.transport('lead@example.test'), { today: DEMO_TODAY, onError: (m) => errors.push(m) });
    const item = repo.list('legislative_items')[0];
    // Someone else changes the row on the server meanwhile.
    s.call({ kind: 'update', table: 'legislative_items', id: item.id, patch: { pages_done: 7 }, expectedVersion: item.version }, 'lead@example.test');
    repo.update('legislative_items', item.id, { pages_done: 5 }, item.version, repo.me);
    await repo.flush();
    expect(errors[0]).toMatch(/עודכנה בינתיים/);
    expect(repo.get('legislative_items', item.id)!.pages_done).toBe(7);
  });
});
