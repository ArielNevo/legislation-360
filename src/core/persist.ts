// Local-first persistence for the demo runtime: one JSON document under "l360.db".
import type { AuditEntry, Tables } from './types';
import { readJSON, removeKey, writeJSON } from './storage';

export const DB_KEY = 'l360.db';
export const SCHEMA_VERSION = 2;

interface Stored { schema: number; seed: number; saved_at: string; data: Tables; audit: AuditEntry[] }

/** Load the saved demo database, or a fresh seed when nothing is saved or the schema/seed changed. */
export function loadDb(seed: () => Tables, seedVersion: number): { data: Tables; audit: AuditEntry[]; restored: boolean } {
  const s = readJSON<Stored | null>(DB_KEY, null);
  if (s && s.schema === SCHEMA_VERSION && s.seed === seedVersion && s.data) return { data: s.data, audit: s.audit ?? [], restored: true };
  return { data: seed(), audit: [], restored: false };
}

export function saveDb(data: Tables, audit: AuditEntry[], seedVersion: number, now = new Date().toISOString()) {
  return writeJSON(DB_KEY, { schema: SCHEMA_VERSION, seed: seedVersion, saved_at: now, data, audit } satisfies Stored);
}

export const resetDb = () => removeKey(DB_KEY);
