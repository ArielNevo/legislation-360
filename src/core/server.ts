// Shared server-side handler for the pilot (Apps Script) and production (HTTP) runtimes.
//
// The client never says who it is: the runtime resolves the actor from its own identity source
// (Apps Script: Session.getActiveUser(); Cloud Run: the IAP header) and passes it in. Every write
// goes through MemoryRepository, so permissions, validation, versioning and the audit log are
// enforced here, on the server side of the Repository interface, exactly as in the demo.
import { ConflictError, MemoryRepository, PermissionError, ValidationError, type NewRow } from './repository';
import type { AuditEntry, Person, TableName, Tables } from './types';
import { TABLE_NAMES } from './types';

export type Op =
  | { kind: 'snapshot' }
  | { kind: 'update'; table: TableName; id: string; patch: Record<string, unknown>; expectedVersion: number; via?: AuditEntry['via'] }
  | { kind: 'create'; table: TableName; data: Record<string, unknown>; via?: AuditEntry['via'] }
  | { kind: 'delete'; table: TableName; id: string; expectedVersion: number }
  | { kind: 'undo'; auditIds: string[] };

export type ErrorType = 'conflict' | 'permission' | 'validation' | 'bad_request' | 'unknown_user' | 'error';
export type OpResult =
  | { ok: true; me: Person; data?: Tables; audit?: AuditEntry[]; row?: unknown; auditIds?: string[]; today?: string }
  | { ok: false; error: { type: ErrorType; message: string } };

/** Persistence port. Implementations: JSON file (tested), Postgres via Drizzle (scaffold), Apps Script sheet (scaffold). */
export interface Store {
  load(): { data: Tables; audit: AuditEntry[] };
  save(data: Tables, audit: AuditEntry[]): void;
}

/** The client may only claim the import path with an import role; 'undo' and 'sync' are server-assigned (N3). */
const viaFor = (v: unknown, me: Person): AuditEntry['via'] =>
  v === 'ai_suggestion' && ['arrangements_lead', 'measurement_lead', 'admin'].includes(me.role) ? 'ai_suggestion' : v === 'import' && (me.role === 'arrangements_lead' || me.role === 'admin') ? 'import' : 'direct';
const isTable = (t: unknown): t is TableName => typeof t === 'string' && (TABLE_NAMES as string[]).includes(t);
const bad = (message: string): OpResult => ({ ok: false, error: { type: 'bad_request', message } });

/** Identity mapping: the runtime's verified identity (e-mail) → a person row. Kept outside the demo seed (no e-mails in code). */
export function resolveActor(data: Tables, identity: string | null | undefined, directory: Record<string, string>): Person | null {
  if (!identity) return null;
  const id = identity.trim().toLowerCase();
  const pid = directory[id] ?? Object.entries(directory).find(([k]) => k.trim().toLowerCase() === id)?.[1];
  const p = pid ? data.people.find((x) => x.id === pid && !x.deleted_at && x.active !== false) : undefined;
  // The ministry viewer stays closed (spec): no access until a separate approval.
  return p && p.role !== 'ministry_viewer' ? p : null;
}

/**
 * Run one operation for one verified actor. `store` is read before and written after each write,
 * so the caller must serialise calls (Apps Script: LockService; HTTP: a single-process queue or a DB transaction).
 */
export function handle(store: Store, op: Op, identity: string | null | undefined, directory: Record<string, string>, today: string): OpResult {
  const { data, audit } = store.load();
  const me = resolveActor(data, identity, directory);
  if (!me) return { ok: false, error: { type: 'unknown_user', message: 'המשתמש אינו מוכר במערכת. פנו למנהל המערכת.' } };
  if (!op || typeof op !== 'object') return bad('בקשה לא תקינה');
  // The server's business date travels with the snapshot, so the client never computes with a different 'today' (N1).
  if (op.kind === 'snapshot') return { ok: true, me, data: visibleTables(data), audit, today };

  let dirty = false;
  const repo = new MemoryRepository(data, { today, onChange: () => { dirty = true; } }, audit);
  try {
    let row: unknown;
    switch (op.kind) {
      case 'update':
        if (!isTable(op.table) || typeof op.id !== 'string' || typeof op.expectedVersion !== 'number' || !op.patch || typeof op.patch !== 'object') return bad('עדכון לא תקין');
        if ('id' in op.patch || 'version' in op.patch || 'created_at' in op.patch) return bad('אי אפשר לשנות שדות מערכת');
        row = repo.update(op.table, op.id, op.patch as never, op.expectedVersion, me, viaFor(op.via, me));
        break;
      case 'create':
        if (!isTable(op.table) || !op.data || typeof op.data !== 'object') return bad('יצירה לא תקינה');
        row = repo.create(op.table, op.data as NewRow<typeof op.table>, me, viaFor(op.via, me));
        break;
      case 'delete':
        if (!isTable(op.table) || typeof op.id !== 'string' || typeof op.expectedVersion !== 'number') return bad('מחיקה לא תקינה');
        repo.softDelete(op.table, op.id, op.expectedVersion, me);
        break;
      case 'undo':
        if (!Array.isArray(op.auditIds) || !op.auditIds.every((x) => typeof x === 'string')) return bad('ביטול לא תקין');
        repo.undo(op.auditIds, me);
        break;
      default:
        return bad('פעולה לא מוכרת');
    }
    const auditIds = repo.lastAuditIds();
    if (dirty) store.save(data, repo.audit());
    return { ok: true, me, row, auditIds };
  } catch (e) {
    const type: ErrorType = e instanceof ConflictError ? 'conflict' : e instanceof PermissionError ? 'permission' : e instanceof ValidationError ? 'validation' : 'error';
    return { ok: false, error: { type, message: e instanceof Error ? e.message : String(e) } };
  }
}

/** Rows a client receives. Soft-deleted rows stay on the server for the audit trail. */
function visibleTables(data: Tables): Tables {
  return Object.fromEntries(TABLE_NAMES.map((t) => [t, ((data[t] ?? []) as { deleted_at?: string }[]).filter((r) => !r.deleted_at)])) as unknown as Tables;
}
