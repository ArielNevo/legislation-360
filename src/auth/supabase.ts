// Browser side of the Supabase runtime (VITE_RUNTIME=supabase).
// Only the PUBLISHABLE key is used here — it is designed to be public; every business read/write goes through the
// l360-api Edge Function, which checks the session and the permissions on the server.
// The session is stored through src/core/storage.ts under keys that start with "l360." (shared-origin rule).
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readJSON, removeKey, writeJSON } from '../core/storage';
import type { Transport } from '../core/remote';
import type { Op, OpResult } from '../core/server';

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const supabaseConfigured = () => !!URL_ && !!KEY;

const storage = {
  getItem: (k: string) => readJSON<string | null>(k, null),
  setItem: (k: string, v: string) => { writeJSON(k, v); },
  removeItem: (k: string) => removeKey(k),
};

let client: SupabaseClient | undefined;
export function sb(): SupabaseClient {
  if (!supabaseConfigured()) throw new Error('חסרות הגדרות התחברות (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY).');
  client ??= createClient(URL_!, KEY!, {
    auth: { storageKey: 'l360.auth', storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}

export const fnUrl = () => `${URL_}/functions/v1/l360-api`;

/** Called when the session can no longer be refreshed (expired, revoked, user deactivated). */
let onAuthLost: (() => void) | undefined;
export const setOnAuthLost = (f: () => void) => { onAuthLost = f; };

const WRITES = new Set(['update', 'create', 'delete', 'undo']);
const newKey = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');

/** Raw call to the Edge Function with the current session. */
export async function callApi(op: unknown, idem?: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const { data } = await sb().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { status: 401, body: { ok: false, error: { type: 'unauthenticated', message: 'יש להתחבר מחדש.' } } };
  const r = await fetch(fnUrl(), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, apikey: KEY!, 'content-type': 'application/json', ...(idem ? { 'idempotency-key': idem } : {}) },
    body: JSON.stringify(op),
  });
  let body: Record<string, unknown>;
  try { body = await r.json(); } catch { body = { ok: false, error: { type: 'error', message: `שגיאת שרת ${r.status}` } }; }
  return { status: r.status, body };
}

/**
 * Transport for RemoteRepository. A write carries an idempotency key and is retried with the SAME key on a network
 * failure (up to 3 tries with back-off), so a lost answer never applies a change twice.
 */
export const supabaseTransport = (): Transport => ({
  async send(op: Op): Promise<OpResult> {
    const idem = WRITES.has(op.kind) ? newKey() : undefined;
    let lastErr = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        let r = await callApi(op, idem);
        if (r.status === 401) {
          const ref = await sb().auth.refreshSession();
          if (ref.error || !ref.data.session) { onAuthLost?.(); return r.body as unknown as OpResult; }
          r = await callApi(op, idem);
        }
        return r.body as unknown as OpResult;
      } catch (e) {
        lastErr = e instanceof Error ? e.message : String(e);
        await new Promise((res) => setTimeout(res, 400 * 2 ** attempt));
      }
    }
    return { ok: false, error: { type: 'network', message: `אין חיבור לשרת. השינוי לא נשמר (${lastErr}).` } };
  },
});

/** Realtime: the metadata-only change feed tells us that something changed; the caller re-reads its own snapshot. */
export function subscribeChanges(onChange: () => void): () => void {
  const ch = sb().channel('l360-feed').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'change_feed' }, () => onChange()).subscribe();
  return () => { void sb().removeChannel(ch); };
}

/** Personal preferences (private by default, RLS: owner only). */
export async function loadPrefs(): Promise<Record<string, unknown>> {
  const { data } = await sb().from('user_prefs').select('prefs').maybeSingle();
  return (data?.prefs as Record<string, unknown>) ?? {};
}
export async function savePrefs(prefs: Record<string, unknown>): Promise<void> {
  const { data } = await sb().auth.getUser();
  if (!data.user) return;
  await sb().from('user_prefs').upsert({ user_id: data.user.id, prefs, updated_at: new Date().toISOString() });
}
