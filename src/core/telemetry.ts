// Local, private usage measurement. No names or personal identifiers: role, screen, event, time.
// Nothing ever leaves the browser. Ring buffer capped by THRESHOLDS.telemetryMax.
import { THRESHOLDS } from '../config/settings';
import { readJSON, writeJSON } from './storage';
import type { Role } from './types';

export type TelemetryEvent =
  | 'screen_view' | 'drilldown' | 'exception_open' | 'exception_closed' | 'filter' | 'confirm' | 'undo'
  | 'export' | 'video_play' | 'wizard_step' | 'feedback' | 'study_task_done' | 'role_switch';

export interface TEvent { t: string; role: Role; screen: string; event: TelemetryEvent; detail?: string }
const KEY = 'l360.telemetry';

export function track(role: Role, screen: string, event: TelemetryEvent, detail?: string) {
  const list = readJSON<TEvent[]>(KEY, []);
  list.push({ t: new Date().toISOString(), role, screen, event, detail });
  writeJSON(KEY, list.slice(-THRESHOLDS.telemetryMax));
}

export const readTelemetry = () => readJSON<TEvent[]>(KEY, []);

export function usageSummary(events: TEvent[]) {
  const screens = new Map<string, number>();
  for (const e of events) if (e.event === 'screen_view') screens.set(e.screen, (screens.get(e.screen) ?? 0) + 1);
  const opened = events.filter((e) => e.event === 'exception_open');
  const closed = events.filter((e) => e.event === 'exception_closed');
  const durations: number[] = [];
  for (const c of closed) {
    // Both events carry "<kind>:<item id>"; match the same exception, else the last open on the same item.
    const item = (d?: string) => d?.split(':').at(-1);
    const before = opened.filter((x) => x.t <= c.t);
    const o = before.filter((x) => x.detail === c.detail).at(-1) ?? before.filter((x) => item(x.detail) === item(c.detail)).at(-1);
    if (o) durations.push((Date.parse(c.t) - Date.parse(o.t)) / 60000);
  }
  durations.sort((a, b) => a - b);
  const median = durations.length ? durations[Math.floor(durations.length / 2)] : undefined;
  const byRole = new Map<string, number>();
  for (const e of events) byRole.set(e.role, (byRole.get(e.role) ?? 0) + 1);
  return {
    total: events.length,
    topScreens: [...screens.entries()].sort((a, b) => b[1] - a[1]),
    medianMinutesToClose: median,
    confirms: events.filter((e) => e.event === 'confirm').length,
    byRole: [...byRole.entries()],
  };
}
