import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { MemoryRepository, type Repository } from '../core/repository';
import type { Person, Tables } from '../core/types';
import { buildSeed, SEED_VERSION } from '../seed/seed';
import { DEMO_TODAY } from '../config/settings';
import { loadDb, resetDb, saveDb } from '../core/persist';
import { readJSON, writeJSON } from '../core/storage';
import { track, type TelemetryEvent } from '../core/telemetry';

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
}
const C = createContext<Ctx | null>(null);

// Local-first: the demo database lives in this browser under "l360.db" (see src/core/persist.ts).
const initial = loadDb(buildSeed, SEED_VERSION);
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const repo = new MemoryRepository(initial.data, {
  today: DEMO_TODAY,
  onChange: (data: Tables, audit) => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveDb(data, audit, SEED_VERSION), 150);
  },
}, initial.audit);

let tick = 0;
repo.subscribe(() => { tick++; });

const ME_KEY = 'l360.me';
let toastSeq = 1;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [me, setMeState] = useState<Person>(() => {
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
  const setMe = useCallback((p: Person) => { setMeState(p); writeJSON(ME_KEY, p.id); track(p.role, 'shell', 'role_switch', p.role); }, []);
  const log = useCallback((screen: string, event: TelemetryEvent, detail?: string) => track(me.role, screen, event, detail), [me.role]);
  const reset = useCallback(() => { resetDb(); location.reload(); }, []);
  const value = useMemo(() => ({ repo, me, setMe, today: DEMO_TODAY, toasts, notify, dismiss, restored: initial.restored, reset, log }),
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
      fn();
      if (ok) notify(ok, { undo: opts.undo ? repo.lastAuditIds() : undefined });
      return true;
    } catch (e) {
      notify((e as Error).message, { err: true });
      return false;
    }
  };
}
