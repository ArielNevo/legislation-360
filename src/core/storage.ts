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

export function writeJSON(key: string, value: unknown): boolean {
  try {
    store()?.setItem(ok(key), JSON.stringify(value));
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
