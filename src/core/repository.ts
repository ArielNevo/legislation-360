import type { AuditEntry, Origin, Person, Role, Row, TableName, Tables } from './types';
import { TABLE_NAMES } from './types';
import { canCreate, canDelete, canWrite, ctxFromTables, ROLE_LABELS } from './permissions';
import { ValidationError, validateWrite } from './validation';

export class ConflictError extends Error {
  constructor(public current: number, public expected: number) {
    super(`הרשומה עודכנה בינתיים (גרסה ${current}, ציפית ל-${expected}). השינוי שלך לא נשמר — רעננו ונסו שוב.`);
  }
}
export class PermissionError extends Error {
  detail: string;
  constructor(role: Role, table: string, field: string) {
    super(`אין לתפקיד "${ROLE_LABELS[role] ?? role}" הרשאה לבצע את השינוי הזה`);
    this.detail = `${table}.${field}`; // technical detail for logs, not shown in the UI
  }
}
export { ValidationError };

export type RowOf<T extends TableName> = Tables[T][number];
export type NewRow<T extends TableName> = Omit<RowOf<T>, keyof Row> & { origin?: Record<string, Origin> };

export interface WriteResult<T extends TableName> { row: RowOf<T>; auditIds: string[] }

/**
 * One interface, three runtimes (memory / gas / http). Only storage changes; permission checks and
 * validation live behind this interface — i.e. on the "server" side of it.
 */
export interface Repository {
  list<T extends TableName>(table: T): RowOf<T>[];
  get<T extends TableName>(table: T, id: string): RowOf<T> | undefined;
  tables(): Tables;
  update<T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>, expectedVersion: number, actor: Person, via?: AuditEntry['via']): RowOf<T>;
  create<T extends TableName>(table: T, data: NewRow<T>, actor: Person, via?: AuditEntry['via']): RowOf<T>;
  softDelete(table: TableName, id: string, expectedVersion: number, actor: Person): void;
  /** Reverse a set of audit entries (newest first) as a new, audited change. */
  undo(auditIds: string[], actor: Person): void;
  audit(): AuditEntry[];
  lastAuditIds(): string[];
  subscribe(fn: () => void): () => void;
}

const SYSTEM_FIELDS = new Set(['id', 'version', 'created_at', 'updated_at', 'origin', 'deleted_at']);

/** SEC (F6): an undo request is one user action; a bigger list is refused (no O(n·m) work for the server). */
export const UNDO_MAX_IDS = 200;

const ID_RE = /^[a-z]{2,4}_[a-z0-9]{4,24}$/;

let seq = 0;
export const newId = (p: string) => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface RepoOptions {
  now?: () => string;
  today: string;
  /** Called after every successful change (persistence hook). */
  onChange?: (data: Tables, audit: AuditEntry[]) => void;
}

export class MemoryRepository implements Repository {
  private log: AuditEntry[];
  private listeners = new Set<() => void>();
  private lastIds: string[] = [];
  private now: () => string;
  constructor(private data: Tables, private opts: RepoOptions, audit: AuditEntry[] = []) {
    // Timestamps are anchored to the app's "today" (the demo date in the demo), keeping the time of day for ordering.
    this.now = opts.now ?? (() => `${opts.today}T${new Date().toISOString().slice(11)}`);
    this.log = audit;
    for (const t of TABLE_NAMES) if (!this.data[t]) (this.data as unknown as Record<string, unknown[]>)[t] = [];
  }

  tables(): Tables {
    return Object.fromEntries(TABLE_NAMES.map((t) => [t, this.list(t)])) as unknown as Tables;
  }
  list<T extends TableName>(table: T): RowOf<T>[] {
    return (this.data[table] as RowOf<T>[]).filter((r) => !r.deleted_at);
  }
  get<T extends TableName>(table: T, id: string) {
    return this.list(table).find((r) => r.id === id);
  }

  /**
   * Every changed field is checked against the row before AND after the change (so a row cannot be moved
   * into something the actor may not touch); a new row is checked field by field. Then the row is validated.
   */
  private check(table: TableName, actor: Person, before: Record<string, unknown> | undefined, after: Record<string, unknown>, fields: string[], patch: Record<string, unknown>) {
    const ctx = ctxFromTables(this.data);
    if (!before && !canCreate(actor, table, after, ctx)) throw new PermissionError(actor.role, table, '*');
    for (const f of fields) {
      const v = before ? patch[f] : after[f];
      if ((before && !canWrite(actor, table, f, before, v, ctx)) || !canWrite(actor, table, f, after, v, ctx)) throw new PermissionError(actor.role, table, f);
    }
    const problems = validateWrite(table, before, after, actor, this.data, this.opts.today);
    if (problems.length) throw new ValidationError(problems);
  }

  update<T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>, expectedVersion: number, actor: Person, via: AuditEntry['via'] = 'direct'): RowOf<T> {
    const rows = this.data[table] as RowOf<T>[];
    const idx = rows.findIndex((r) => r.id === id && !r.deleted_at);
    if (idx < 0) throw new Error(`לא נמצאה רשומה ${id}`);
    const row = rows[idx];
    const p = patch as Record<string, unknown>;
    // Identity and system timestamps are never patched (N2): renaming a row would orphan its children.
    for (const f of ['id', 'version', 'created_at', 'updated_at']) if (f in p) throw new PermissionError(actor.role, table, f);
    // SEC (F3): deleted_at is set only by softDelete (privileged) or by undo of the actor's own creation — never by a patch.
    if ('deleted_at' in p && via !== 'undo' && via !== 'delete') throw new PermissionError(actor.role, table, 'deleted_at');
    // SEC (F7): provenance changes only on the import path, as on create.
    if ('origin' in p && via !== 'import' && via !== 'undo') throw new PermissionError(actor.role, table, 'origin');
    // Permission before version: an unauthorised caller gets 403, never the current row version (409).
    const ctx0 = ctxFromTables(this.data);
    for (const f of Object.keys(p)) if (!SYSTEM_FIELDS.has(f) && !canWrite(actor, table, f, row as unknown as Record<string, unknown>, p[f], ctx0)) throw new PermissionError(actor.role, table, f);
    if (row.version !== expectedVersion) throw new ConflictError(row.version, expectedVersion);
    const changed = Object.keys(p).filter((f) => JSON.stringify((row as unknown as Record<string, unknown>)[f]) !== JSON.stringify(p[f]));
    if (!changed.length) return row;
    const next = { ...row, ...patch } as RowOf<T>;
    const fields = changed.filter((f) => f !== 'origin');
    if (changed.includes('origin')) {
      // Provenance may only change together with the field it describes; it is audited like any field.
      const was = ((row as unknown as Record<string, unknown>).origin ?? {}) as Record<string, unknown>;
      const now = (p.origin ?? {}) as Record<string, unknown>;
      const keys = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k]));
      if (!keys.length || keys.some((k) => !fields.includes(k))) throw new PermissionError(actor.role, table, 'origin');
    }
    this.check(table, actor, row as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>, fields, p);
    const at = this.now();
    this.lastIds = [];
    for (const field of changed) {
      const e: AuditEntry = { id: newId('aud'), at, actor_id: actor.id, table, row_id: id, field, old_value: (row as unknown as Record<string, unknown>)[field], new_value: p[field], via };
      this.log.push(e);
      this.lastIds.push(e.id);
    }
    rows[idx] = { ...next, version: row.version + 1, updated_at: at };
    this.emit();
    return rows[idx];
  }

  create<T extends TableName>(table: T, data: NewRow<T>, actor: Person, via: AuditEntry['via'] = 'direct'): RowOf<T> {
    const at = this.now();
    // A client-generated id (pilot/production mirror) is kept when well-formed and unused, so rows that
    // reference it in the same session stay linked; otherwise the repository assigns one.
    const wanted = (data as { id?: unknown }).id;
    const id = typeof wanted === 'string' && ID_RE.test(wanted) && !(this.data[table] as Row[]).some((r) => r.id === wanted) ? wanted : newId(table.replace(/_/g, '').slice(0, 3)); // 'ai_suggestions' → 'ais_…' (matches ID_RE)
    // SEC (verifier): system fields are never client-supplied on create (a row cannot be born hidden or pre-versioned).
    for (const f of ['version', 'created_at', 'updated_at', 'deleted_at']) if ((data as Record<string, unknown>)[f] !== undefined) throw new PermissionError(actor.role, table, f);
    // Provenance on a new row is accepted only from the import and suggestion paths (N3).
    if ((data as { origin?: unknown }).origin !== undefined && via !== 'import') throw new PermissionError(actor.role, table, 'origin');
    const row = { ...data, id, version: 1, created_at: at, updated_at: at } as unknown as RowOf<T>;
    const r = row as unknown as Record<string, unknown>;
    this.check(table, actor, undefined, r, Object.keys(r).filter((f) => !SYSTEM_FIELDS.has(f) && r[f] !== undefined), {});
    (this.data[table] as RowOf<T>[]).push(row);
    const e: AuditEntry = { id: newId('aud'), at, actor_id: actor.id, table, row_id: row.id, field: '*', old_value: null, new_value: 'נוצר', via };
    this.log.push(e);
    this.lastIds = [e.id];
    this.emit();
    return row;
  }

  softDelete(table: TableName, id: string, expectedVersion: number, actor: Person) {
    if (!canDelete(actor)) throw new PermissionError(actor.role, table, 'deleted_at');
    this.update(table, id, { deleted_at: this.now() } as never, expectedVersion, actor, 'delete');
  }

  undo(auditIds: string[], actor: Person) {
    if (auditIds.length > UNDO_MAX_IDS) throw new ValidationError([`אפשר לבטל עד ${UNDO_MAX_IDS} שינויים בפעולה אחת`]);
    const wanted = new Set(auditIds);
    const entries = this.log.filter((e) => wanted.has(e.id)).reverse();
    // SEC (F6): a user undoes only their own changes (admin: any).
    if (actor.role !== 'admin' && entries.some((e) => e.actor_id !== actor.id)) throw new PermissionError(actor.role, 'audit', 'undo');
    const byRow = new Map<string, { table: TableName; id: string; patch: Record<string, unknown> }>();
    for (const e of entries) {
      const key = `${e.table}:${e.row_id}`;
      const g = byRow.get(key) ?? { table: e.table as TableName, id: e.row_id, patch: {} };
      if (e.field === '*') g.patch.deleted_at = this.now();
      else g.patch[e.field] = e.old_value;
      byRow.set(key, g);
    }
    // Undo must not silently overwrite a later change by someone else (N4): every field must still hold the value this action wrote.
    // A row this action created, then someone else changed, is not deleted by undo either.
    const mine = new Set(auditIds);
    const first = entries.length ? entries[entries.length - 1].at : '';
    for (const g of byRow.values()) if (this.log.some((e) => !mine.has(e.id) && e.table === g.table && e.row_id === g.id && e.at >= first && entries.some((x) => x.field === '*' && x.table === g.table && x.row_id === g.id))) {
      const row = this.get(g.table, g.id);
      throw new ConflictError(row?.version ?? 0, row?.version ?? 0);
    }
    const latest = new Map<string, unknown>();
    for (const e of [...entries].reverse()) if (e.field !== '*') latest.set(`${e.table}:${e.row_id}:${e.field}`, e.new_value);
    for (const g of byRow.values()) {
      const row = this.get(g.table, g.id) as unknown as Record<string, unknown> | undefined;
      if (!row) continue;
      for (const f of Object.keys(g.patch)) {
        const k = `${g.table}:${g.id}:${f}`;
        if (latest.has(k) && JSON.stringify(row[f]) !== JSON.stringify(latest.get(k))) throw new ConflictError(row.version as number, row.version as number);
      }
    }
    for (const g of byRow.values()) {
      const row = this.get(g.table, g.id);
      if (row) this.update(g.table, g.id, g.patch as never, row.version, actor, 'undo');
    }
  }

  audit() { return [...this.log]; }
  lastAuditIds() { return [...this.lastIds]; }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }
  private emit() {
    this.opts.onChange?.(this.data, this.log);
    this.listeners.forEach((f) => f());
  }
}
