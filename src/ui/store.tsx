import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { MemoryRepository, type Repository } from '../core/repository';
import type { Person, Tables } from '../core/types';
import { buildSeed, SEED_VERSION } from '../seed/seed';
import { DEMO_TODAY } from '../config/settings';
import { loadDb, resetDb, saveDb } from '../core/persist';
import { readJSON, writeJSON } from '../core/storage';
import { track, type TelemetryEvent } from '../core/telemetry';
import { RemoteRepository, gasTransport, httpTransport } from '../core/remote';

/** Which runtime this build talks to: memory (demo, default) · gas (pilot) · http (production). */
export type Runtime = 'memory' | 'gas' | 'http';
export const RUNTIME: Runtime = (['gas', 'http'] as const).find((r) => r === import.meta.env.VITE_RUNTIME) ?? 'memory';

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
    const r = await RemoteRepository.connect(RUNTIME === 'gas' ? gasTransport() : httpTransport(), {
      today: import.meta.env.VITE_APP_TODAY ?? DEMO_TODAY,
      onError: (m) => remoteError?.(m),
    });
    serverMe = r.me;
    appToday = r.today;
    repo = r;
  }
  repo.subscribe(() => { tick++; });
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
