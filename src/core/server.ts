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

export type ErrorType = 'conflict' | 'permission' | 'validation' | 'bad_request' | 'unknown_user' | 'error' | 'network' | 'access_denied' | 'must_change_password' | 'unauthenticated';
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
/** SEC (F4): limits on what a client may send in one write. */
export const MAX_STRING = 20000;
const FIELD_RE = /^[a-z][a-z0-9_]{0,40}$/;
/** Fields whose value is an object by design. Everything else is a primitive or an array of primitives. */
const OBJECT_FIELDS = new Set(['origin', 'target_dates', 'benchmark', 'thresholds', 'identification', 'chain', 'proportionality', 'monitoring', 'roi', 'payload', 'decisions', 'anchors', 'public_indicators', 'stage_log']);
/** Fields that legitimately hold either a number or a text state (e.g. baseline: number | "יש למדוד"). */
const MIXED_FIELDS = new Set(['baseline']);
const isMissingState = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && ['unknown', 'not_relevant', 'not_done'].includes((v as { missing?: unknown }).missing as string);
const kind = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const deepSize = (v: unknown) => { try { return JSON.stringify(v)?.length ?? 0; } catch { return Infinity; } };

/**
 * Shape check for a patch or a new row, before it reaches the Repository: field names are plain identifiers,
 * values are primitives (or arrays of primitives) unless the field is an object by design, strings are bounded,
 * and a field keeps the JSON type it already has in that table (a title cannot become an object and crash the UI).
 */
export function shapeProblems(table: TableName, obj: Record<string, unknown>, data: Tables): string | null {
  if (Object.getPrototypeOf(obj) !== Object.prototype && Object.getPrototypeOf(obj) !== null) return 'מבנה נתונים לא תקין';
  if (deepSize(obj) > 200000) return 'הבקשה גדולה מדי';
  const rows = (data[table] ?? []) as unknown as Record<string, unknown>[];
  for (const [k, v] of Object.entries(obj)) {
    if (!FIELD_RE.test(k)) return `שם שדה לא תקין: ${k.slice(0, 40)}`;
    if (v === undefined || v === null) continue;
    // The explicit "missing" state (Maybe<T>: unknown / not relevant / יש למדוד) is valid wherever a value is.
    if (isMissingState(v)) continue;
    const kv = kind(v);
    if (typeof v === 'string' && v.length > MAX_STRING) return `ערך ארוך מדי בשדה ${k}`;
    if (typeof v === 'number' && !Number.isFinite(v)) return `מספר לא תקין בשדה ${k}`;
    if (kv === 'object' && !OBJECT_FIELDS.has(k)) return `ערך לא תקין בשדה ${k}`;
    if (kv === 'array' && !OBJECT_FIELDS.has(k) && (v as unknown[]).some((x) => x !== null && typeof x === 'object')) return `ערך לא תקין בשדה ${k}`;
    const seen = rows.find((r) => r[k] !== undefined && r[k] !== null)?.[k];
    if (seen !== undefined) { const why = deepMismatch(v, seen, MIXED_FIELDS.has(k)); if (why !== null) return `סוג ערך לא תקין בשדה ${k}${why}`; }
    else if (kv === 'object' || kv === 'array') { if (!primitiveLeaves(v, 3)) return `ערך לא תקין בשדה ${k}`; }
  }
  return null;
}

/**
 * SEC (F4, verifier round 2): the new value must have the same JSON shape as the value the field already
 * has elsewhere in the table — recursively: object keys that exist in the reference keep their kind, array
 * elements match the reference's elements. A title stays a string; identification.title stays a string.
 */
function deepMismatch(v: unknown, ref: unknown, mixed = false, depth = 0): string | null {
  if (v === null || v === undefined || ref === null || ref === undefined || isMissingState(v) || isMissingState(ref)) return null;
  const a = kind(v), b = kind(ref);
  if (a !== b && !(mixed && (a === 'string' || a === 'number') && (b === 'string' || b === 'number'))) return '';
  if (depth > 4) return '';
  if (a === 'array') {
    const sample = (ref as unknown[]).find((x) => x !== null && x !== undefined);
    if (sample === undefined) return primitiveLeaves(v, 3) ? null : '';
    for (const x of v as unknown[]) { const w = deepMismatch(x, sample, false, depth + 1); if (w !== null) return w; }
  } else if (a === 'object') {
    const r = ref as Record<string, unknown>;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (!FIELD_RE.test(k) && !/^[a-z0-9_]{1,40}$/i.test(k)) return '';
      const w = k in r ? deepMismatch(x, r[k], MIXED_FIELDS.has(k), depth + 1) : primitiveLeaves(x, 2) ? null : '';
      if (w !== null) return w ? w : `.${k}`;
    }
  }
  return null;
}
/** Only primitives (or nested arrays/objects of primitives up to `depth`). */
function primitiveLeaves(v: unknown, depth: number): boolean {
  if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) return typeof v !== 'number' || Number.isFinite(v as number);
  if (depth <= 0 || typeof v !== 'object') return false;
  return Object.values(v as object).every((x) => primitiveLeaves(x, depth - 1));
}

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
  if (op.kind === 'snapshot') return { ok: true, me, data: visibleTables(data, me), audit: visibleAudit(data, audit, me), today };

  let dirty = false;
  const repo = new MemoryRepository(data, { today, onChange: () => { dirty = true; } }, audit);
  try {
    let row: unknown;
    switch (op.kind) {
      case 'update':
        if (!isTable(op.table) || typeof op.id !== 'string' || typeof op.expectedVersion !== 'number' || !op.patch || typeof op.patch !== 'object') return bad('עדכון לא תקין');
        if ('id' in op.patch || 'version' in op.patch || 'created_at' in op.patch) return bad('אי אפשר לשנות שדות מערכת');
        { const p = shapeProblems(op.table, op.patch, data); if (p) return bad(p); }
        row = repo.update(op.table, op.id, op.patch as never, op.expectedVersion, me, viaFor(op.via, me));
        break;
      case 'create':
        if (!isTable(op.table) || !op.data || typeof op.data !== 'object' || Array.isArray(op.data)) return bad('יצירה לא תקינה');
        { const p = shapeProblems(op.table, op.data, data); if (p) return bad(p); }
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
    // SEC (F4): known business errors carry a user-facing Hebrew message; anything else is logged, never echoed.
    if (type === 'error') { console.error('handle failed', e); return { ok: false, error: { type, message: 'אירעה שגיאה בשרת. השינוי לא נשמר.' } }; }
    return { ok: false, error: { type, message: e instanceof Error ? e.message : String(e) } };
  }
}

/**
 * SEC (F9): the audit log a client receives. Entries about soft-deleted rows stay on the server
 * (admin sees everything); everyone else gets the trail of rows they can still see.
 */
function visibleAudit(data: Tables, audit: AuditEntry[], me: Person): AuditEntry[] {
  if (me.role === 'admin') return audit;
  const deleted = new Set<string>();
  for (const t of TABLE_NAMES) for (const r of (data[t] ?? []) as { id: string; deleted_at?: string }[]) if (r.deleted_at) deleted.add(`${t}:${r.id}`);
  return audit.filter((e) => !deleted.has(`${e.table}:${e.row_id}`) && (me.role !== 'treasury' || (TREASURY_TABLES.has(e.table as TableName) && e.table !== 'people')));
}

/** SEC: least privilege for users from the Ministry of Finance — booklet decisions and what they need to read them. */
// The CDO effectiveness card (scores, explanation cards, management recommendations) is internal to the Ministry of Justice.
const TREASURY_TABLES = new Set<TableName>(['cycles', 'people', 'decisions', 'anchor_cards', 'procedure_stages', 'lists']);

/** Rows a client receives. Soft-deleted rows stay on the server for the audit trail. */
function visibleTables(data: Tables, me?: Person): Tables {
  const out = Object.fromEntries(TABLE_NAMES.map((t) => [t, me?.role === 'treasury' && !TREASURY_TABLES.has(t) ? [] : ((data[t] ?? []) as { deleted_at?: string }[]).filter((r) => !r.deleted_at)])) as unknown as Tables;
  // People: only those the decision screens name (referents of decisions, the leads, Treasury users), with name and role.
  if (me?.role === 'treasury') {
    const named = new Set(out.decisions.map((d) => d.referent_id).filter(Boolean));
    out.people = out.people.filter((p) => named.has(p.id) || p.role === 'arrangements_lead' || p.role === 'treasury')
      .map((p) => ({ id: p.id, version: p.version, created_at: p.created_at, updated_at: p.updated_at, name: p.name, role: p.role, unit: '', active: p.active }) as Person);
  }
  return out;
}
