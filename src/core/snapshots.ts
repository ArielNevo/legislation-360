// Daily snapshots of the dashboard metrics (stored under l360.snapshots).
// For the demo, a deterministic synthetic history of 60 days is generated backwards from today's real values
// and is labelled "היסטוריית דמה" wherever it is shown.
import type { Tables } from './types';
import { computeAll } from '../config/metrics';
import { addDays } from './rules';
import { readJSON, writeJSON } from './storage';

export interface Snapshot { date: string; values: Record<string, number>; synthetic: boolean }
const KEY = 'l360.snapshots';
const TRACKED = ['critical_items', 'confirm_rate', 'pages_remaining', 'disputes', 'gate1_rate', 'approver_blocks', 'active'];

/** Seeded PRNG (mulberry32) so the history is identical on every machine. */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function todaySnapshot(t: Tables, today: string): Snapshot {
  const all = computeAll(t, today);
  return { date: today, values: Object.fromEntries(TRACKED.map((k) => [k, all[k].value])), synthetic: false };
}

/** 60 days back, consistent with today's values: pages fall over time, criticals drift, confirmation hovers. */
export function syntheticHistory(current: Snapshot, days = 60): Snapshot[] {
  const r = rng(360);
  const out: Snapshot[] = [];
  for (let d = days; d >= 1; d--) {
    const v = current.values;
    const noise = (amp: number) => (r() - 0.5) * 2 * amp;
    out.push({
      date: addDays(current.date, -d),
      synthetic: true,
      values: {
        pages_remaining: Math.round(v.pages_remaining + d * 3.4 + noise(6)),
        critical_items: Math.max(0, Math.round(v.critical_items - d * 0.06 + noise(1.5))),
        confirm_rate: Math.max(30, Math.min(100, Math.round(v.confirm_rate - 8 + d * 0.05 + noise(9)))),
        disputes: Math.max(0, Math.round(v.disputes + (d > 30 ? 2 : 0) + noise(1.2))),
        gate1_rate: Math.max(0, Math.round(v.gate1_rate - d * 0.45 + noise(2))),
        approver_blocks: Math.max(0, Math.round(v.approver_blocks + d * 0.04 + noise(1.3))),
        active: v.active,
      },
    });
  }
  return out;
}

/** Load history; refresh today's real snapshot; generate synthetic history once. */
export function loadSnapshots(t: Tables, today: string): Snapshot[] {
  const cur = todaySnapshot(t, today);
  let all = readJSON<Snapshot[]>(KEY, []);
  if (!all.some((s) => s.synthetic)) all = [...syntheticHistory(cur), ...all];
  all = [...all.filter((s) => s.date !== today), cur].sort((a, b) => a.date.localeCompare(b.date)).slice(-120);
  writeJSON(KEY, all);
  return all;
}

export const yesterdayOf = (snaps: Snapshot[], today: string) => snaps.filter((s) => s.date < today).at(-1);
