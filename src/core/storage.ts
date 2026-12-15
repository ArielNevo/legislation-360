// Local-first storage for the demo runtime. Every key starts with "l360." — the site shares its origin
// (arielnevo.github.io) with other apps, so we never read, write or clear any other key.
export const PREFIX = 'l360.';

const ok = (k: string) => {
  if (!k.startsWith(PREFIX)) throw new Error(`storage key must start with ${PREFIX}`);
  return k;
};

function store(): Storage | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; } catch { return undefined; }
}

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = store()?.getItem(ok(key));
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * SEC (F11): in the pilot/production runtimes (shared work computers, real data) the browser keeps no
 * usage or research data. Telemetry, feedback and study answers are demo-only until a server-side
 * channel with its own privacy review exists.
 */
const REMOTE = (() => { try { const r = (import.meta as { env?: Record<string, string> }).env?.VITE_RUNTIME; return r === 'gas' || r === 'http' || r === 'supabase'; } catch { return false; } })();
export const LOCAL_ONLY_KEYS = new Set(['l360.telemetry', 'l360.feedback', 'l360.study', 'l360.db']);
export const localDataAllowed = (key: string) => !REMOTE || !LOCAL_ONLY_KEYS.has(key);

/** Personal display preferences that follow the user between computers in the Supabase runtime (public.user_prefs). */
export const SYNCED_PREF_KEYS = new Set(['l360.items.cols']);
let prefSink: ((key: string, value: unknown) => void) | undefined;
export const setPrefSink = (f: typeof prefSink) => { prefSink = f; };

export function writeJSON(key: string, value: unknown): boolean {
  if (!localDataAllowed(key)) return false;
  try {
    store()?.setItem(ok(key), JSON.stringify(value));
    if (SYNCED_PREF_KEYS.has(key)) prefSink?.(key, value);
    return true;
  } catch {
    return false; // quota or privacy mode: the demo keeps working in memory
  }
}

export function removeKey(key: string) {
  try { store()?.removeItem(ok(key)); } catch { /* ignore */ }
}

/** Remove only our own keys. */
export function clearOwnKeys(except: string[] = []) {
  const s = store();
  if (!s) return;
  const own: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k && k.startsWith(PREFIX) && !except.includes(k)) own.push(k);
  }
  own.forEach((k) => s.removeItem(k));
}
