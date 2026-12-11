import type { AuditEntry, Person, Role, Row, TableName, Tables } from './types';
import { canWrite } from './permissions';

export class ConflictError extends Error {
  constructor(public current: number, public expected: number) {
    super(`הרשומה עודכנה בינתיים על ידי משתמש אחר (גרסה ${current}, ציפית ל-${expected}). רעננו ונסו שוב.`);
  }
}
export class PermissionError extends Error {
  constructor(role: Role, table: string, field: string) {
    super(`אין הרשאה לתפקיד "${role}" לערוך ${table}.${field}`);
  }
}

type RowOf<T extends TableName> = Tables[T][number];

/**
 * One interface, three runtimes (memory / gas / http). Only the storage layer changes;
 * permission checks live behind this interface — i.e. on the "server" side of it.
 */
export interface Repository {
  list<T extends TableName>(table: T): RowOf<T>[];
  get<T extends TableName>(table: T, id: string): RowOf<T> | undefined;
  update<T extends TableName>(
    table: T,
    id: string,
    patch: Partial<RowOf<T>>,
    expectedVersion: number,
    actor: Person,
    via?: AuditEntry['via'],
  ): RowOf<T>;
  create<T extends TableName>(table: T, data: Omit<RowOf<T>, keyof Row>, actor: Person): RowOf<T>;
  softDelete(table: TableName, id: string, expectedVersion: number, actor: Person): void;
  audit(): AuditEntry[];
  subscribe(fn: () => void): () => void;
}

let seq = 0;
const newId = (p: string) => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}`;

export class MemoryRepository implements Repository {
  private log: AuditEntry[] = [];
  private listeners = new Set<() => void>();
  constructor(private data: Tables, private now: () => string = () => new Date().toISOString()) {}

  list<T extends TableName>(table: T): RowOf<T>[] {
    return (this.data[table] as RowOf<T>[]).filter((r) => !r.deleted_at);
  }
  get<T extends TableName>(table: T, id: string) {
    return this.list(table).find((r) => r.id === id);
  }

  update<T extends TableName>(
    table: T,
    id: string,
    patch: Partial<RowOf<T>>,
    expectedVersion: number,
    actor: Person,
    via: AuditEntry['via'] = 'direct',
  ): RowOf<T> {
    const rows = this.data[table] as RowOf<T>[];
    const idx = rows.findIndex((r) => r.id === id && !r.deleted_at);
    if (idx < 0) throw new Error(`לא נמצאה רשומה ${id}`);
    const row = rows[idx];
    for (const [field, value] of Object.entries(patch)) {
      if (!canWrite(actor, table, field, row as unknown as Record<string, unknown>, value)) {
        throw new PermissionError(actor.role, table, field);
      }
    }
    if (row.version !== expectedVersion) throw new ConflictError(row.version, expectedVersion);
    const at = this.now();
    for (const [field, value] of Object.entries(patch)) {
      const old = (row as unknown as Record<string, unknown>)[field];
      if (JSON.stringify(old) === JSON.stringify(value)) continue;
      this.log.push({ id: newId('aud'), at, actor_id: actor.id, table, row_id: id, field, old_value: old, new_value: value, via });
    }
    const next = { ...row, ...patch, version: row.version + 1, updated_at: at } as RowOf<T>;
    rows[idx] = next;
    this.emit();
    return next;
  }

  create<T extends TableName>(table: T, data: Omit<RowOf<T>, keyof Row>, actor: Person): RowOf<T> {
    if (!canWrite(actor, table, '*', data as Record<string, unknown>)) throw new PermissionError(actor.role, table, '*');
    const at = this.now();
    const row = { ...data, id: newId(table.slice(0, 3)), version: 1, created_at: at, updated_at: at } as RowOf<T>;
    (this.data[table] as RowOf<T>[]).push(row);
    this.log.push({ id: newId('aud'), at, actor_id: actor.id, table, row_id: row.id, field: '*', old_value: null, new_value: 'created', via: 'direct' });
    this.emit();
    return row;
  }

  softDelete(table: TableName, id: string, expectedVersion: number, actor: Person) {
    this.update(table, id, { deleted_at: this.now() } as never, expectedVersion, actor);
  }

  audit() {
    return [...this.log];
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((f) => f());
  }
}
