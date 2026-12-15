import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { MemoryRepository, type Repository } from '../core/repository';
import type { Person, Tables } from '../core/types';
import { buildSeed, SEED_VERSION } from '../seed/seed';
import { DEMO_TODAY } from '../config/settings';
import { loadDb, resetDb, saveDb } from '../core/persist';
import { readJSON, writeJSON, setPrefSink, SYNCED_PREF_KEYS } from '../core/storage';
import { track, type TelemetryEvent } from '../core/telemetry';
import { RemoteRepository, gasTransport, httpTransport, type ConflictInfo, type SyncState } from '../core/remote';

/** Which runtime this build talks to: memory (demo, default) · gas (pilot) · http (production) · supabase (shared pilot). */
export type Runtime = 'memory' | 'gas' | 'http' | 'supabase';
export const RUNTIME: Runtime = (['gas', 'http', 'supabase'] as const).find((r) => r === import.meta.env.VITE_RUNTIME) ?? 'memory';

export interface Toast { id: number; text: string; err?: boolean; undo?: string[] }

interface Ctx {
  repo: Repository;
  me: Person;
  setMe: (p: Person) => void;
  today: string;
  toasts: Toast[];
  notify: (text: string, opts?: { err?: boolean; undo?: string[] }) => void;
  dismiss: (id: number) => void;
  restored: boolean;
  reset: () => void;
  log: (screen: string, event: TelemetryEvent, detail?: string) => void;
  /** In the demo anyone can switch role; in pilot/production the server decides who you are. */
  runtime: Runtime;
}
const C = createContext<Ctx | null>(null);

// Demo: local-first, the database lives in this browser under "l360.db" (see src/core/persist.ts).
// Pilot/production: a RemoteRepository mirrors the server, which enforces permissions (src/core/server.ts).
let repo: Repository;
let restored = false;
let serverMe: Person | undefined;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let remoteError: ((m: string) => void) | undefined;

// Saving state and the latest unresolved conflict (remote runtimes). Small external stores so the header re-renders alone.
let syncState: SyncState = { pending: 0 };
let conflict = null as ConflictInfo | null;
let online = typeof navigator === 'undefined' ? true : navigator.onLine;
const syncListeners = new Set<() => void>();
const emitSync = () => syncListeners.forEach((f) => f());
const subSync = (cb: () => void) => { syncListeners.add(cb); return () => { syncListeners.delete(cb); }; };
let syncSnap = { state: syncState, online, conflict };
const getSync = () => (syncSnap.state === syncState && syncSnap.online === online && syncSnap.conflict === conflict ? syncSnap : (syncSnap = { state: syncState, online, conflict }));
/** Saving state for the header: pending writes, last successful sync, last error, network, open conflict. */
export function useSync() { return useSyncExternalStore(subSync, getSync); }
export function clearConflict() { conflict = null; emitSync(); }
/** Organisation of the signed-in account (Supabase runtime). */
export let account: { org_id?: string; org_name?: string } = {};

export async function initRuntime(): Promise<void> {
  if (RUNTIME === 'memory') {
    const initial = loadDb(buildSeed, SEED_VERSION);
    restored = initial.restored;
    repo = new MemoryRepository(initial.data, {
      today: DEMO_TODAY,
      onChange: (data: Tables, audit) => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => saveDb(data, audit, SEED_VERSION), 150);
      },
    }, initial.audit);
  } else {
    // The Supabase client is loaded only in that runtime, so the public demo bundle stays small.
    const sbm = RUNTIME === 'supabase' ? await import('../auth/supabase') : undefined;
    const transport = RUNTIME === 'gas' ? gasTransport() : sbm ? sbm.supabaseTransport() : httpTransport();
    const r = await RemoteRepository.connect(transport, {
      today: import.meta.env.VITE_APP_TODAY ?? DEMO_TODAY,
      // A conflict opens the comparison dialog instead of a toast.
      onError: (m, type) => { if (type !== 'conflict') remoteError?.(m); },
      onState: (st) => { syncState = st; emitSync(); },
      onConflict: (c) => { conflict = c; emitSync(); },
    });
    serverMe = r.me;
    appToday = r.today;
    account = r.meta as typeof account;
    syncState = { pending: 0, lastSyncAt: new Date().toISOString() };
    repo = r;
    if (sbm) wireSupabase(r, sbm);
  }
  repo.subscribe(() => { tick++; });
}

/** Sync without polling: Realtime change-feed events and tab focus trigger a re-read; online/offline is tracked; unsaved work is protected. */
function wireSupabase(r: RemoteRepository, { loadPrefs, savePrefs, subscribeChanges }: typeof import('../auth/supabase')) {
  let t: ReturnType<typeof setTimeout> | undefined;
  const soon = () => { clearTimeout(t); t = setTimeout(() => void r.refreshIfIdle(), 600); };
  try { subscribeChanges(soon); } catch { /* Realtime unavailable: focus refresh still works */ }
  addEventListener('focus', soon);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(); });
  addEventListener('online', () => { online = true; emitSync(); soon(); });
  addEventListener('offline', () => { online = false; emitSync(); });
  addEventListener('beforeunload', (e) => { if (r.pendingWrites > 0) { e.preventDefault(); e.returnValue = ''; } });
  // Personal preferences follow the user between computers.
  void loadPrefs().then((p) => {
    for (const k of SYNCED_PREF_KEYS) if (p[k] !== undefined) writeJSON(k, p[k]);
    let pt: ReturnType<typeof setTimeout> | undefined;
    setPrefSink((k, v) => { p[k] = v; clearTimeout(pt); pt = setTimeout(() => void savePrefs(p), 800); });
  }).catch(() => undefined);
}

let tick = 0;
/** Business 'today': the demo date in memory mode, the server's date in remote mode. */
let appToday = DEMO_TODAY;

const ME_KEY = 'l360.me';
let toastSeq = 1;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [me, setMeState] = useState<Person>(() => {
    if (serverMe) return serverMe;
    const id = readJSON<string | null>(ME_KEY, null);
    const ppl = repo.list('people');
    return ppl.find((p) => p.id === id && p.role !== 'ministry_viewer') ?? ppl.find((p) => p.role === 'arrangements_lead')!;
  });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const notify = useCallback((text: string, opts: { err?: boolean; undo?: string[] } = {}) => {
    const id = toastSeq++;
    setToasts((t) => [...t.slice(-2), { id, text, ...opts }]);
    setTimeout(() => dismiss(id), opts.undo ? 8000 : 5000);
  }, [dismiss]);
  remoteError = (m) => notify(m, { err: true });
  const setMe = useCallback((p: Person) => {
    if (RUNTIME !== 'memory') return; setMeState(p); writeJSON(ME_KEY, p.id); track(p.role, 'shell', 'role_switch', p.role); }, []);
  const log = useCallback((screen: string, event: TelemetryEvent, detail?: string) => track(me.role, screen, event, detail), [me.role]);
  const reset = useCallback(() => { if (RUNTIME === 'memory') { resetDb(); location.reload(); } }, []);
  const value = useMemo(() => ({ repo, me, setMe, today: appToday, toasts, notify, dismiss, restored, reset, log, runtime: RUNTIME }),
    [me, setMe, toasts, notify, dismiss, reset, log]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useStore() {
  const ctx = useContext(C)!;
  useSyncExternalStore((cb) => ctx.repo.subscribe(cb), () => tick);
  return ctx;
}

/** Live snapshot of all tables (re-renders on every change). */
let cache: { tick: number; t?: Tables } = { tick: -1 };
export function useTables(): Tables {
  useStore();
  if (cache.tick !== tick || !cache.t) cache = { tick, t: repo.tables() };
  return cache.t!;
}

/**
 * Wraps a write: reports conflicts, permission and validation errors in Hebrew instead of throwing,
 * and offers "undo" for the audit entries the write created.
 */
export function useWrite() {
  const { notify, repo } = useStore();
  return (fn: () => void, ok?: string, opts: { undo?: boolean } = { undo: true }): boolean => {
    try {
      // Undo covers every audit entry the action created (one action may write several rows), not only the last write.
      const start = repo.audit().length;
      fn();
      const ids = repo.audit().slice(start).map((e) => e.id);
      if (ok) notify(ok, { undo: opts.undo && ids.length ? ids : undefined });
      return true;
    } catch (e) {
      notify((e as Error).message, { err: true });
      return false;
    }
  };
}
