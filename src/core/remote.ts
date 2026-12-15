// Client side of the pilot/production runtimes.
//
// Reads are served from a local mirror, so the synchronous Repository interface the UI uses stays the
// same in all three runtimes. A write is tried on the mirror first, which gives instant feedback and the
// same Hebrew errors, then sent to the server, which is the authority. After every server answer the
// mirror is replaced with a fresh snapshot, so server-assigned ids and versions win. A server rejection
// (conflict, permission, validation) rolls the mirror back and is reported through onError.
import { MemoryRepository, type NewRow, type Repository, type RowOf } from './repository';
import type { OpResult, Op } from './server';
import type { AuditEntry, Person, TableName, Tables } from './types';

export interface Transport { send(op: Op): Promise<OpResult> }

/** One field of a write that lost an optimistic-concurrency race: what the user started from, what the server holds now, what they tried. */
export interface ConflictField { field: string; original: unknown; server: unknown; attempted: unknown }
export interface ConflictInfo { table: TableName; id: string; fields: ConflictField[]; patch: Record<string, unknown> }

/** Saving state shown in the header (always as a word, never by colour alone). */
export interface SyncState { pending: number; lastSyncAt?: string; error?: { type: string; message: string } }

export interface RemoteOptions {
  today: string;
  onError?: (message: string, type?: string) => void;
  onSync?: (pending: number) => void;
  onState?: (s: SyncState) => void;
  onConflict?: (c: ConflictInfo) => void;
}

/** Fetch transport for the HTTP runtime (Cloud Run behind IAP: the identity comes from the proxy, not from us). */
export const httpTransport = (url = 'api'): Transport => ({
  async send(op) {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(op) });
    if (!r.ok && r.status !== 409 && r.status !== 403 && r.status !== 422 && r.status !== 400) return { ok: false, error: { type: 'error', message: `שגיאת שרת ${r.status}` } };
    return (await r.json()) as OpResult;
  },
});

interface GasRunner { withSuccessHandler(f: (v: OpResult) => void): GasRunner; withFailureHandler(f: (e: Error) => void): GasRunner; api(op: Op): void }
/** google.script.run transport for the Apps Script runtime. */
export const gasTransport = (): Transport => ({
  send: (op) => new Promise((resolve) => {
    const run = (globalThis as unknown as { google: { script: { run: GasRunner } } }).google.script.run;
    run.withSuccessHandler(resolve).withFailureHandler((e) => resolve({ ok: false, error: { type: 'error', message: e.message } })).api(op);
  }),
});

export class RemoteRepository implements Repository {
  private mirror!: MemoryRepository;
  private listeners = new Set<() => void>();
  private queue: Promise<void> = Promise.resolve();
  private pending = 0;
  /** Local (optimistic) audit ids → the ids the server assigned, so "undo" from a toast reaches the server. */
  private auditMap = new Map<string, string[]>();
  private state: SyncState = { pending: 0 };
  me!: Person;
  /** Extra identity facts the Supabase runtime returns (organisation). */
  meta: Record<string, unknown> = {};

  private constructor(private transport: Transport, private opts: RemoteOptions) {}

  /** Business date as the server sees it (falls back to the build-time option). */
  get today() { return this.opts.today; }

  /** Connect and load the first snapshot. Rejects when the user is not recognised. */
  static async connect(transport: Transport, opts: RemoteOptions): Promise<RemoteRepository> {
    const r = new RemoteRepository(transport, opts);
    await r.refresh();
    return r;
  }

  async refresh() {
    const res = await this.transport.send({ kind: 'snapshot' });
    if (!res.ok) throw new Error(res.error.message);
    this.me = res.me;
    const { org_id, org_name } = res as unknown as Record<string, unknown>;
    this.meta = { org_id, org_name };
    if (res.today) this.opts.today = res.today;
    this.mirror = new MemoryRepository(res.data!, { today: this.opts.today }, res.audit ?? []);
    this.state = { ...this.state, lastSyncAt: new Date().toISOString() };
    this.emit();
  }

  /** Resolves when every queued write has been answered (used by tests and before navigation). */
  flush() { return this.queue; }

  get pendingWrites() { return this.pending; }

  /** Re-read the server snapshot when nothing is waiting to be sent (Realtime event, tab focus). */
  async refreshIfIdle() {
    if (this.pending > 0) return;
    try { await this.refresh(); this.setState({ lastSyncAt: new Date().toISOString(), error: undefined }); }
    catch (e) { this.setState({ error: { type: 'network', message: e instanceof Error ? e.message : String(e) } }); }
  }

  private setState(patch: Partial<SyncState>) {
    this.state = { ...this.state, ...patch, pending: this.pending };
    this.opts.onState?.(this.state);
  }

  private push(op: Op, localIds = this.mirror.lastAuditIds(), original?: Record<string, unknown>) {
    this.pending++;
    this.opts.onSync?.(this.pending);
    this.setState({});
    this.queue = this.queue.then(async () => {
      let res: OpResult;
      try { res = await this.transport.send(op); } catch (e) { res = { ok: false, error: { type: 'network', message: e instanceof Error ? e.message : String(e) } }; }
      if (!res.ok) this.opts.onError?.(res.error.message, res.error.type);
      else if (res.auditIds) localIds.forEach((id) => this.auditMap.set(id, res.auditIds!));
      try { await this.refresh(); } catch (e) { this.opts.onError?.(e instanceof Error ? e.message : String(e), 'network'); }
      if (!res.ok && res.error.type === 'conflict' && op.kind === 'update') {
        const server = this.mirror.get(op.table, op.id) as unknown as Record<string, unknown> | undefined;
        const fields = Object.keys(op.patch).map((f) => ({ field: f, original: original?.[f], server: server?.[f], attempted: op.patch[f] }));
        this.opts.onConflict?.({ table: op.table, id: op.id, fields, patch: op.patch });
      }
      this.pending--;
      this.opts.onSync?.(this.pending);
      this.setState(res.ok ? { lastSyncAt: new Date().toISOString(), error: undefined } : { error: { type: res.error.type, message: res.error.message } });
    });
  }

  list<T extends TableName>(table: T) { return this.mirror.list(table); }
  get<T extends TableName>(table: T, id: string) { return this.mirror.get(table, id); }
  tables(): Tables { return this.mirror.tables(); }
  audit() { return this.mirror.audit(); }
  lastAuditIds() { return this.mirror.lastAuditIds(); }

  update<T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>, expectedVersion: number, actor: Person, via: AuditEntry['via'] = 'direct') {
    const original = { ...(this.mirror.get(table, id) as unknown as Record<string, unknown> | undefined) };
    const row = this.mirror.update(table, id, patch, expectedVersion, actor, via);
    this.push({ kind: 'update', table, id, patch: patch as Record<string, unknown>, expectedVersion, via }, undefined, original);
    this.emit();
    return row;
  }
  create<T extends TableName>(table: T, data: NewRow<T>, actor: Person, via: AuditEntry['via'] = 'direct') {
    const row = this.mirror.create(table, data, actor, via);
    // Send the mirror's id so follow-up rows that reference it stay linked on the server.
    this.push({ kind: 'create', table, data: { ...(data as unknown as Record<string, unknown>), id: row.id }, via });
    this.emit();
    return row;
  }
  softDelete(table: TableName, id: string, expectedVersion: number, actor: Person) {
    this.mirror.softDelete(table, id, expectedVersion, actor);
    this.push({ kind: 'delete', table, id, expectedVersion });
    this.emit();
  }
  undo(auditIds: string[], actor: Person) {
    const serverIds = [...new Set(auditIds.flatMap((id) => this.auditMap.get(id) ?? [id]))];
    const known = new Set(this.mirror.audit().map((e) => e.id));
    // Before the server answered, the mirror still holds the local ids; after a refresh it holds the server's.
    this.mirror.undo([...auditIds, ...serverIds].filter((id) => known.has(id)), actor);
    this.push({ kind: 'undo', auditIds: serverIds });
    this.emit();
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }
  private emit() { this.listeners.forEach((f) => f()); }
}
