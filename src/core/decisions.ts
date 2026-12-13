// Booklet decisions: process stages, time in stage, comment-round SLA, page effectiveness and indicator coverage.
// Pure functions over the tables; the UI and the validation layer use the same code.
import { DECISION_SLA, DECISION_STAGES, NON_WORKING_DATES, WEEKEND_DAYS } from '../config/decisions';
import { cardStatus } from './anchors';
import { addDays, daysBetween } from './rules';
import type { AnchorCard, Decision, DecisionStage, Person, StageEntry } from './types';

/** Allowed moves. "awaiting Treasury" → "distributed" opens another comment round. */
export const STAGE_MOVES: Record<DecisionStage, DecisionStage[]> = {
  received: ['distributed'],
  distributed: ['awaiting_treasury', 'done'],
  awaiting_treasury: ['distributed', 'done'],
  done: ['distributed'],
};

const lead = (a: Person) => a.role === 'arrangements_lead' || a.role === 'admin';

/** Who may make a move. Server-enforced (validation) and used by the UI to show only the actions you can take. */
export function canMove(actor: Person, d: Pick<Decision, 'stage' | 'referent_id'>, to: DecisionStage): boolean {
  if (actor.active === false) return false;
  const from = d.stage ?? 'received';
  if (!STAGE_MOVES[from].includes(to)) return false;
  const isRef = actor.role === 'referent' && !!d.referent_id && d.referent_id === actor.id;
  if (from === 'received') return lead(actor);
  if (from === 'distributed') return lead(actor) || isRef;
  // The referent may close the decision ("סיום טיפול") from either open stage.
  if (from === 'awaiting_treasury') return to === 'distributed' ? lead(actor) || actor.role === 'treasury' : lead(actor) || isRef;
  return lead(actor); // reopen a finished decision
}

export const currentStage = (d: Decision): DecisionStage => d.stage ?? d.stage_log?.at(-1)?.stage ?? 'received';

export interface Span { stage: DecisionStage; from: string; to: string; days: number; current: boolean; round?: number }

/** Time in each stage, entry by entry (a stage can repeat across rounds). The current stage runs until today. */
export function spans(d: Decision, today: string): Span[] {
  const log = d.stage_log ?? [];
  let round = 0;
  return log.map((e, i) => {
    if (e.stage === 'distributed') round++;
    const next = log[i + 1];
    const to = next ? next.date : today;
    return { stage: e.stage, from: e.date, to, days: Math.max(0, daysBetween(e.date, to)), current: !next, round: e.stage === 'distributed' || e.stage === 'awaiting_treasury' ? round : undefined };
  });
}

export const daysInStage = (d: Decision, today: string) => spans(d, today).at(-1)?.days ?? 0;

/** Total days per stage across all rounds. */
export function totalsByStage(d: Decision, today: string): Record<DecisionStage, number> {
  const out = Object.fromEntries(DECISION_STAGES.map((s) => [s, 0])) as Record<DecisionStage, number>;
  for (const s of spans(d, today)) if (s.stage !== 'done') out[s.stage] += s.days;
  return out;
}

export type RoundStatus = 'on_time' | 'late' | 'open' | 'due_soon' | 'overdue';
export interface Round { n: number; distributed: string; due: string; allowed: number; responded?: string; took?: number; status: RoundStatus; daysLeft?: number }

/** Comment rounds: every distribution to the referent opens one. Round 1 = 4 days, later rounds = 3 (calendar days). */
export function rounds(d: Decision, today: string): Round[] {
  const log = d.stage_log ?? [];
  const out: Round[] = [];
  log.forEach((e, i) => {
    if (e.stage !== 'distributed') return;
    const n = out.length + 1;
    const allowed = n === 1 ? DECISION_SLA.round1Days : DECISION_SLA.round2Days;
    const due = addDays(e.date, allowed);
    const responded = log[i + 1]?.date;
    if (responded) {
      const took = daysBetween(e.date, responded);
      out.push({ n, distributed: e.date, due, allowed, responded, took, status: took <= allowed ? 'on_time' : 'late' });
    } else {
      const daysLeft = daysBetween(today, due);
      out.push({ n, distributed: e.date, due, allowed, daysLeft, status: daysLeft < 0 ? 'overdue' : daysLeft <= DECISION_SLA.dueSoonDays ? 'due_soon' : 'open' });
    }
  });
  return out;
}

export const isBusinessDay = (iso: string) => !WEEKEND_DAYS.includes(new Date(iso + 'T00:00:00Z').getUTCDay()) && !NON_WORKING_DATES.includes(iso);

/** Business days after `a` up to and including `b` (Sun–Thu, minus listed non-working dates). Same day = 0. */
export function businessDaysBetween(a: string, b: string): number {
  if (b <= a) return 0;
  let n = 0;
  for (let d = addDays(a, 1); d <= b; d = addDays(d, 1)) if (isBusinessDay(d)) n++;
  return n;
}

/** SLA from the Treasury's memo to distribution to the referent, in business days. */
export function distributionSla(d: Decision) {
  const distributed = d.stage_log?.find((e) => e.stage === 'distributed')?.date;
  const days = d.memo_date && distributed ? businessDaysBetween(d.memo_date, distributed) : undefined;
  return { memo: d.memo_date, distributed, days, ok: days === undefined ? undefined : days <= DECISION_SLA.distributionBusinessDays };
}

/** Effectiveness of the legal work on the text: pages distributed vs pages submitted to the government. */
export function pagesEffect(d: Decision) {
  const r = d.pages_received, s = d.pages_submitted;
  if (!r || s === undefined || s === null) return { received: r, submitted: s };
  return { received: r, submitted: s, delta: s - r, pct: Math.round(((s - r) / r) * 100) };
}

export const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const rate = (ok: number, all: number) => (all ? Math.round((ok / all) * 100) : undefined);

/** Process analysis for managers: where time goes, SLA compliance, page effectiveness, measurement coverage. */
export function analysis(decisions: Decision[], cards: AnchorCard[], today: string) {
  const ds = decisions.filter((d) => !d.deleted_at && d.stage_log?.length);
  const byStage = Object.fromEntries(DECISION_STAGES.map((s) => [s, ds.filter((d) => currentStage(d) === s).length])) as Record<DecisionStage, number>;
  const avgDays = Object.fromEntries(DECISION_STAGES.filter((s) => s !== 'done').map((s) => {
    const xs = ds.flatMap((d) => spans(d, today).filter((x) => x.stage === s).map((x) => x.days));
    return [s, median(xs)];
  })) as Record<DecisionStage, number | undefined>;
  const all = ds.flatMap((d) => rounds(d, today).map((r) => ({ d, r })));
  const closed = (n: 1 | 2) => all.filter(({ r }) => (n === 1 ? r.n === 1 : r.n >= 2) && r.responded);
  const r1 = closed(1), r2 = closed(2);
  const overdue = all.filter(({ r }) => r.status === 'overdue');
  const dueSoon = all.filter(({ r }) => r.status === 'due_soon');
  const dist = ds.map(distributionSla).filter((x) => x.days !== undefined);
  const pages = ds.map(pagesEffect).filter((p) => p.pct !== undefined);
  const cov = ds.map((d) => cardStatus(cards.find((c) => c.decision_id === d.id && !c.deleted_at)));
  return {
    total: ds.length,
    byStage,
    medianDaysInStage: avgDays,
    round1: { closed: r1.length, onTimeRate: rate(r1.filter(({ r }) => r.status === 'on_time').length, r1.length), medianTook: median(r1.map(({ r }) => r.took!)) },
    round2: { closed: r2.length, onTimeRate: rate(r2.filter(({ r }) => r.status === 'on_time').length, r2.length), medianTook: median(r2.map(({ r }) => r.took!)) },
    overdue: overdue.map(({ d, r }) => ({ decision: d, round: r })),
    dueSoon: dueSoon.map(({ d, r }) => ({ decision: d, round: r })),
    distribution: { measured: dist.length, onTimeRate: rate(dist.filter((x) => x.ok).length, dist.length), medianDays: median(dist.map((x) => x.days!)) },
    pages: { measured: pages.length, received: pages.reduce((a, p) => a + (p.received ?? 0), 0), submitted: pages.reduce((a, p) => a + (p.submitted ?? 0), 0), medianPct: median(pages.map((p) => p.pct!)) },
    measurement: { complete: cov.filter((c) => c.state === 'complete').length, partial: cov.filter((c) => c.state === 'partial').length, none: cov.filter((c) => c.state === 'none').length, red: cov.filter((c) => c.red > 0).length },
  };
}

/** Validation of a decision write. Returns Hebrew problems. */
export function decisionProblems(before: Decision | undefined, after: Decision, actor: Person, today: string, people: Person[]): string[] {
  const errs: string[] = [];
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  if (!String(after.title ?? '').trim()) errs.push('להחלטה חייבת להיות כותרת');
  if (!['program', 'efficiency'].includes(after.kind)) errs.push('מסלול לא חוקי (התייעלות פיסקלית או תוכנית כלכלית)');
  if (!Number.isInteger(after.page) || after.page < 1) errs.push('מספר עמוד בחוברת חייב להיות מספר שלם חיובי');
  if (after.complexity !== undefined && !['policy', 'medium', 'high'].includes(after.complexity)) errs.push('רמת מורכבות לא חוקית');
  for (const f of ['pages_received', 'pages_submitted'] as const) {
    const v = after[f];
    if (v !== undefined && v !== null && (!Number.isInteger(v) || v < 0 || v > 5000)) errs.push('מספר עמודים חייב להיות מספר שלם לא שלילי');
  }
  if (after.memo_date !== undefined && after.memo_date !== '' && (!ISO.test(after.memo_date) || after.memo_date > today)) errs.push('תאריך הפצת התזכיר חייב להיות תקין ולא עתידי');
  const firstDate = after.stage_log?.[0]?.date;
  if (after.memo_date && firstDate && after.memo_date > firstDate) errs.push('תאריך הפצת התזכיר לא יכול להיות אחרי קבלת ההחלטה');
  if (after.referent_id && people.find((p) => p.id === after.referent_id)?.role !== 'referent') errs.push('הרפרנט חייב להיות בעל תפקיד רפרנט');

  const log: StageEntry[] = after.stage_log ?? [];
  // A new decision always opens with a stage log, so it is counted in every view and SLA.
  if (!before && after.stage === undefined && !log.length) errs.push('החלטה חדשה נפתחת בשלב "התקבל מהאוצר"');
  // SEC (review H1): an added entry is signed by the actor and dated today. Only the lead or admin may record
  // an earlier date (e.g. a move that happened before it was entered); the audit trail keeps who did it.
  const mayBackdate = lead(actor);
  const checkAdded = (e: StageEntry) => {
    if (e.by !== actor.id) errs.push('רשומה ביומן השלבים נחתמת בשם המשתמש שמבצע אותה');
    if (!mayBackdate && e.date !== today) errs.push('מעבר שלב נרשם בתאריך של היום');
  };
  if (after.stage !== undefined || log.length) {
    if (!log.length) errs.push('חסר יומן שלבים');
    else {
      if (log[log.length - 1].stage !== after.stage) errs.push('השלב הנוכחי חייב להתאים לרשומה האחרונה ביומן השלבים');
      if (log[0].stage !== 'received') errs.push('יומן השלבים מתחיל ב"התקבל מהאוצר"');
      for (let i = 0; i < log.length; i++) {
        const e = log[i];
        if (!ISO.test(e.date) || e.date > today) { errs.push('תאריך בשלב חייב להיות תקין ולא עתידי'); break; }
        if (i > 0 && (e.date < log[i - 1].date || !STAGE_MOVES[log[i - 1].stage].includes(e.stage))) { errs.push('סדר השלבים או התאריכים ביומן אינו חוקי'); break; }
      }
    }
    const prev = before?.stage_log ?? [];
    if (before) {
      // Append-only: history is never rewritten (admin may correct).
      const same = prev.every((e, i) => log[i] && log[i].stage === e.stage && log[i].date === e.date);
      if (!same && actor.role !== 'admin') errs.push('אי אפשר לשנות היסטוריית שלבים — רק להוסיף שלב');
      const added = log.slice(prev.length);
      if (added.length > 1 && actor.role !== 'admin') errs.push('מעבר אחד בכל פעם');
      if (added.length === 1) {
        checkAdded(added[0]);
        const from = prev.at(-1)?.stage ?? 'received';
        if (!canMove(actor, { stage: from, referent_id: before.referent_id }, added[0].stage) && actor.role !== 'admin') errs.push('אין לך הרשאה לבצע את המעבר הזה');
        if (added[0].stage === 'distributed' && !after.referent_id) errs.push('יש לשייך רפרנט לפני הפצה');
      }
    } else if (log.length !== 1 && actor.role !== 'admin') errs.push('החלטה חדשה נפתחת בשלב "התקבל מהאוצר"');
    else if (log.length === 1) checkAdded(log[0]);
  }
  return errs;
}
