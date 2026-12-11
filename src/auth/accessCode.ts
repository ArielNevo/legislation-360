// Access-code layer ("שכבת קוד"): a code required before entering the app.
//
// IMPORTANT: on a static host (GitHub Pages) this is a client-side gate. It keeps casual
// visitors out of the demo, but it is NOT a security boundary: the bundle is public.
// The demo holds fictional data only. Real authentication is Apps Script (pilot) and IAP (prod).

const SALT = 'l360:';
const SESSION_KEY = 'l360.access';
const ATTEMPTS_KEY = 'l360.attempts';
export const SESSION_HOURS = 12;
export const MAX_ATTEMPTS = 5;

/** Hash configured at build time (VITE_ACCESS_CODE_HASH). Empty → the gate is off. */
export const configuredHash = (): string => (import.meta.env.VITE_ACCESS_CODE_HASH ?? '').trim().toLowerCase();
export const gateEnabled = () => configuredHash().length === 64;

export async function hashCode(code: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SALT + code.trim()));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface Session { hash: string; until: number }
interface Attempts { count: number; lockedUntil: number }

export function hasValidSession(now = Date.now()): boolean {
  if (!gateEnabled()) return true;
  for (const store of [sessionStorage, localStorage]) {
    try {
      const s = JSON.parse(store.getItem(SESSION_KEY) ?? 'null') as Session | null;
      // A session is bound to the current hash: changing the code logs everyone out.
      if (s && s.hash === configuredHash() && s.until > now) return true;
    } catch { /* ignore malformed */ }
  }
  return false;
}

function readAttempts(): Attempts {
  try { return JSON.parse(localStorage.getItem(ATTEMPTS_KEY) ?? '') as Attempts; } catch { return { count: 0, lockedUntil: 0 }; }
}

export function lockedForMs(now = Date.now()) {
  return Math.max(0, readAttempts().lockedUntil - now);
}

export type TryResult = { ok: true } | { ok: false; remaining: number; lockedMs: number };

export async function tryCode(code: string, remember: boolean, now = Date.now()): Promise<TryResult> {
  const locked = lockedForMs(now);
  if (locked > 0) return { ok: false, remaining: 0, lockedMs: locked };
  const ok = (await hashCode(code)) === configuredHash();
  if (ok) {
    localStorage.removeItem(ATTEMPTS_KEY);
    const session: Session = { hash: configuredHash(), until: now + SESSION_HOURS * 3_600_000 };
    (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(session));
    return { ok: true };
  }
  const a = readAttempts();
  const count = a.count + 1;
  // After MAX_ATTEMPTS failures: lock for 1 min, doubling with every further failure.
  const lockedUntil = count >= MAX_ATTEMPTS ? now + 60_000 * 2 ** (count - MAX_ATTEMPTS) : 0;
  localStorage.setItem(ATTEMPTS_KEY, JSON.stringify({ count, lockedUntil }));
  return { ok: false, remaining: Math.max(0, MAX_ATTEMPTS - count), lockedMs: Math.max(0, lockedUntil - now) };
}

export function signOut() {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}
