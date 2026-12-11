// ⚠ SCAFFOLD — NOT VERIFIED. Production store for the HTTP runtime: PostgreSQL via Drizzle ORM.
// Not compiled by `npm run build` (drizzle-orm / pg are not installed); excluded in server/tsconfig.json.
// Enabling it is part of the separately approved production scope (see server/README.md).
//
// Shape: one generic `records` table (table name, id, version, JSON row, soft delete) plus `audit_log`.
// The shared handler is synchronous, so a request: (1) loads a snapshot, (2) runs handle() against an
// in-memory copy, (3) writes only changed rows in ONE transaction with `WHERE version = <expected>`,
// so two Cloud Run instances can never overwrite each other (the loser gets a conflict and retries).
import { pgTable, text, integer, jsonb, timestamp, primaryKey, index } from 'drizzle-orm/pg-core';
import { and, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { AuditEntry, Tables } from '../../src/core/types';
import { TABLE_NAMES } from '../../src/core/types';

export const records = pgTable('records', {
  tbl: text('tbl').notNull(),
  id: text('id').notNull(),
  version: integer('version').notNull(),
  row: jsonb('row').notNull(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull(),
  deleted_at: timestamp('deleted_at', { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.tbl, t.id] }), index('records_tbl').on(t.tbl)]);

export const auditLog = pgTable('audit_log', {
  id: text('id').primaryKey(),
  at: timestamp('at', { withTimezone: true }).notNull(),
  actor_id: text('actor_id').notNull(),
  tbl: text('tbl').notNull(),
  row_id: text('row_id').notNull(),
  field: text('field').notNull(),
  old_value: jsonb('old_value'),
  new_value: jsonb('new_value'),
  via: text('via').notNull(),
}, (t) => [index('audit_row').on(t.tbl, t.row_id)]);

export async function loadSnapshot(db: NodePgDatabase): Promise<{ data: Tables; audit: AuditEntry[] }> {
  const rows = await db.select().from(records);
  const data = Object.fromEntries(TABLE_NAMES.map((t) => [t, [] as unknown[]])) as unknown as Record<string, unknown[]>;
  for (const r of rows) data[r.tbl]?.push(r.row);
  const audit = (await db.select().from(auditLog)).map((a) => ({ ...a, table: a.tbl, at: a.at.toISOString() })) as unknown as AuditEntry[];
  return { data: data as unknown as Tables, audit };
}

/** Persist the difference between `before` and `after` in one transaction with optimistic version checks. */
export async function saveDiff(db: NodePgDatabase, before: Tables, after: Tables, newAudit: AuditEntry[]) {
  await db.transaction(async (tx) => {
    for (const t of TABLE_NAMES) {
      const old = new Map((before[t] as { id: string; version: number }[]).map((r) => [r.id, r]));
      for (const r of after[t] as { id: string; version: number; updated_at: string; deleted_at?: string }[]) {
        const prev = old.get(r.id);
        if (!prev) {
          await tx.insert(records).values({ tbl: t, id: r.id, version: r.version, row: r, updated_at: new Date(r.updated_at) });
        } else if (prev.version !== r.version) {
          const res = await tx.update(records)
            .set({ version: r.version, row: r, updated_at: new Date(r.updated_at), deleted_at: r.deleted_at ? new Date(r.deleted_at) : null })
            .where(and(eq(records.tbl, t), eq(records.id, r.id), eq(records.version, prev.version)));
          if ((res as unknown as { rowCount: number }).rowCount !== 1) throw new Error('conflict');
        }
      }
    }
    if (newAudit.length) await tx.insert(auditLog).values(newAudit.map((a) => ({ ...a, tbl: a.table, at: new Date(a.at) })));
  });
}
