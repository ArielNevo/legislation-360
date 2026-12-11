import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { MemoryRepository, type Repository } from '../core/repository';
import type { Person } from '../core/types';
import { buildSeed, DEMO_TODAY } from '../seed/seed';

interface Ctx {
  repo: Repository;
  me: Person;
  setMe: (p: Person) => void;
  today: string;
  toast: string;
  notify: (m: string) => void;
}
const C = createContext<Ctx | null>(null);

const repo = new MemoryRepository(buildSeed());

export function StoreProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Person>(() => repo.list('people').find((p) => p.role === 'arrangements_lead')!);
  const [toast, setToast] = useState('');
  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(''), 4000); };
  return <C.Provider value={{ repo, me, setMe, today: DEMO_TODAY, toast, notify }}>{children}</C.Provider>;
}

let tick = 0;
repo.subscribe(() => { tick++; });

export function useStore() {
  const ctx = useContext(C)!;
  useSyncExternalStore((cb) => ctx.repo.subscribe(cb), () => tick);
  return ctx;
}

/** Wraps a write: reports conflicts and permission errors in Hebrew instead of throwing. */
export function useWrite() {
  const { notify } = useStore();
  return (fn: () => void, ok?: string) => {
    try { fn(); if (ok) notify(ok); } catch (e) { notify((e as Error).message); }
  };
}
