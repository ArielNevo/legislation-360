// Centralised lifecycle rules and validation. Called by the Repository before every write.
import type { AnchorCard, Decision, GateState, Indicator, MeasurementGate, Person, TableName, Tables } from './types';
import { decisionProblems } from './decisions';
import { cardProblems } from './anchors';
import { isMissing, TOOL_TYPES, GOAL_TYPES } from './types';
import { canApproveGate } from './permissions';
import { INDICATOR_LIMITS } from '../config/measurement';
import { statusDef } from '../config/statuses';

/** The law/topic an indicator counts toward: its item, else the item of its card, else the standalone card. */
export function indicatorGroup(t: Pick<Tables, 'measurement_cards'>, i: Pick<Indicator, 'item_id' | 'card_id'>): string | undefined {
  return i.item_id ?? (i.card_id ? t.measurement_cards.find((c) => c.id === i.card_id)?.item_id ?? `card:${i.card_id}` : undefined);
}

export class ValidationError extends Error {
  constructor(public problems: string[]) {
    super(problems.join(' · '));
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Web links only (http/https). Used for stored links and before rendering any href from data. */
export const isSafeUrl = (u: unknown): u is string => {
  if (typeof u !== 'string') return false;
  try { const p = new URL(u.trim()); return p.protocol === 'https:' || p.protocol === 'http:'; } catch { return false; }
};
/** Real calendar date only: the y/m/d must survive a round trip (2026-02-31 is rejected). */
export const isIsoDate = (s: unknown) => typeof s === 'string' && ISO.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Allowed gate transitions. Approved is final except for an admin re-open with a reason. */
export const GATE_TRANSITIONS: Record<GateState, GateState[]> = {
  not_started: ['submitted'],
  returned: ['submitted'],
  submitted: ['approved', 'returned'],
  approved: ['not_started'],
};

/** What a gate needs before it can be submitted. Pure, so the UI can show the same checklist. */
export function gateReadiness(gate: MeasurementGate, t: Pick<Tables, 'indicators' | 'measurement_cards'>): string[] {
  const missing: string[] = [];
  if (gate.gate === 1) {
    if (!gate.goal?.trim()) missing.push('מטרת השינוי');
    if (!gate.proposed_indicator?.trim()) missing.push('מדד תוצאה מוצע');
    if (!gate.tool_or_goal) missing.push('כלי או יעד');
    if (!gate.data_source?.trim()) missing.push('מקור נתונים');
    if (!gate.measurement_owner_id) missing.push('אחראי מדידה');
    return missing;
  }
  const inds = t.indicators.filter((i) => !i.deleted_at && indicatorGroup(t, i) === gate.item_id); // same group as the cap
  if (!inds.some((i) => TOOL_TYPES.includes(i.type))) missing.push('לפחות מדד כלי אחד (תשומה, תהליך או תפוקה)');
  if (!inds.some((i) => GOAL_TYPES.includes(i.type))) missing.push('לפחות מדד יעד אחד (תוצאה או השפעה)');
  if (inds.length > 10) missing.push('לכל היותר 10 מדדים (5 ליבה + 5 משלימים)');
  if (inds.filter((i) => i.core).length > 5) missing.push('לכל היותר 5 מדדי ליבה');
  for (const i of inds) missing.push(...indicatorProblems(i).map((p) => `${i.name}: ${p}`));
  return missing;
}

/** The mandatory fields of the 20-field card (CDO concept v5.1). */
export function indicatorProblems(i: Indicator): string[] {
  const p: string[] = [];
  if (!i.name?.trim()) p.push('שם המדד');
  if (!i.definition?.trim()) p.push('הגדרה');
  if (!i.data_source?.trim()) p.push('מקור נתונים ספציפי');
  if (!i.limitations?.trim()) p.push('מגבלות (שדה 17, חובה)');
  if (i.core && !i.balancing_indicator?.trim()) p.push('מדד מאזן (Goodhart) למדד ליבה');
  if (i.baseline === undefined || i.baseline === null || (typeof i.baseline === 'number' && !Number.isFinite(i.baseline)))
    p.push('ערך בסיס — מספר או "יש למדוד"');
  if (!i.targets || i.targets.length < 4 || i.targets.some((v) => !Number.isFinite(v))) p.push('יעדים לשנים 1–4');
  return p;
}

export function validateWrite(
  table: TableName,
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown>,
  actor: Person,
  t: Tables,
  today: string,
): string[] {
  const errs: string[] = [];
  switch (table) {
    case 'legislative_items': {
      // V1 pages
      const total = Number(after.pages_total), done = Number(after.pages_done);
      if (!Number.isInteger(total) || total < 0) errs.push('סך העמודים חייב להיות מספר שלם לא שלילי');
      if (!Number.isInteger(done) || done < 0 || done > total) errs.push('עמודים שהושלמו חייבים להיות בין 0 לסך העמודים');
      // V3 roles of assignees
      const person = (id: unknown) => t.people.find((p) => p.id === id);
      if (after.lead_referent_id && person(after.lead_referent_id)?.role !== 'referent') errs.push('רפרנט מוביל חייב להיות בעל תפקיד רפרנט');
      if (after.drafter_id && person(after.drafter_id)?.role !== 'drafter') errs.push('מבנה חייב להיות בעל תפקיד מבנה חקיקה');
      // V5 temporary provision
      if (after.legislation_type === 'temporary' && after.commencement_date && !after.expiry_date) errs.push('הוראת שעה עם מועד תחילה חייבת מועד פקיעה');
      if (after.expiry_date && after.commencement_date && String(after.expiry_date) <= String(after.commencement_date)) errs.push('מועד הפקיעה חייב להיות אחרי מועד התחילה');
      if (after.stage_id && !t.procedure_stages.some((s) => s.id === after.stage_id)) errs.push('שלב הליך לא קיים');
      break;
    }
    case 'milestones': // V2 dates
      for (const [f, label] of [['planned_original', 'מועד מקורי'], ['planned_current', 'מועד נוכחי']]) if (!isIsoDate(after[f])) errs.push(`תאריך לא תקין: ${label}`);
      if (after.actual && (!isIsoDate(after.actual) || String(after.actual) > today)) errs.push('מועד בפועל לא יכול להיות אחרי היום');
      break;
    case 'observations': // V4
      if (typeof after.value !== 'number' || !Number.isFinite(after.value)) errs.push('ערך התצפית חייב להיות מספר');
      if (!isIsoDate(after.date) || String(after.date) > today) errs.push('תאריך התצפית חייב להיות תקין ולא עתידי');
      if (!String(after.source ?? '').trim()) errs.push('חובה לציין מקור לתצפית');
      break;
    case 'indicators': { // V6
      const ind = after as unknown as Indicator;
      errs.push(...indicatorProblems(ind));
      // M4: the 10/5 cap is enforced here, not only in the UI.
      // One cap per law/topic: an item's own indicators and those of cards attached to it count together.
      const group = (i: Pick<Indicator, 'item_id' | 'card_id'>) => indicatorGroup(t, i);
      const g = group(ind);
      if (ind.item_id && !t.legislative_items.some((x) => x.id === ind.item_id && !x.deleted_at)) errs.push('הפריט של המדד לא קיים');
      if (ind.card_id && !t.measurement_cards.some((c) => c.id === ind.card_id && !c.deleted_at)) errs.push('כרטיס המדידה של המדד לא קיים');
      if (!g) errs.push('מדד חייב להיות משויך לפריט או לכרטיס מדידה');
      else if (!ind.deleted_at) {
        const prev = before as unknown as Indicator | undefined;
        const sameGroup = !!prev && !prev.deleted_at && group(prev) === g;
        const peers = t.indicators.filter((i) => !i.deleted_at && i.id !== ind.id && group(i) === g);
        if (!sameGroup && peers.length >= INDICATOR_LIMITS.total) errs.push(`לכל היותר ${INDICATOR_LIMITS.total} מדדים לחוק או לנושא`);
        if (ind.core && !(sameGroup && prev!.core) && peers.filter((i) => i.core).length >= INDICATOR_LIMITS.core) errs.push(`לכל היותר ${INDICATOR_LIMITS.core} מדדי ליבה`);
      }
      break;
    }
    case 'measurement_gates': { // V7 lifecycle
      const from = (before?.state ?? 'not_started') as GateState;
      const to = after.state as GateState;
      if (after.gate !== 1 && after.gate !== 2) errs.push('מספר שער חייב להיות 1 או 2');
      // A gate never moves to another item or changes number; otherwise duplicates appear (H2).
      if (before && (before.item_id !== after.item_id || before.gate !== after.gate)) errs.push('אי אפשר להעביר שער לפריט אחר או לשנות את מספרו');
      if (!before) {
        // H2: a gate is born "not started" and there is one gate per (item, gate number); it then moves only through the lifecycle.
        if (to !== 'not_started') errs.push('שער חדש נפתח במצב "טרם התחיל"');
        if (t.measurement_gates.some((x) => !x.deleted_at && x.item_id === after.item_id && x.gate === after.gate)) errs.push(`לפריט כבר יש שער ${String(after.gate)}`);
      }
      if (before && from !== to) {
        if (!GATE_TRANSITIONS[from].includes(to)) errs.push(`מעבר לא חוקי בשער: ${statusDef('gate', from).label} ← ${statusDef('gate', to).label}`);
        if ((to === 'approved' || to === 'returned') && !canApproveGate(actor)) errs.push('רק אחראי מדידה מאשר או מחזיר שער');
        if (to === 'returned' && !String(after.reason ?? '').trim()) errs.push('החזרה מחייבת נימוק');
        if (from === 'approved' && actor.role !== 'admin') errs.push('פתיחה מחדש של שער מאושר — מנהל מערכת בלבד');
        if (from === 'approved' && !String(after.reason ?? '').trim()) errs.push('פתיחה מחדש מחייבת נימוק');
        if (to === 'submitted') {
          const missing = gateReadiness(after as unknown as MeasurementGate, t);
          if (missing.length) errs.push(`חסר להגשה: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? ` ועוד ${missing.length - 4}` : ''}`);
        }
      }
      break;
    }
    case 'measurement_cards': { // M4: attaching a card to an item must not push that item over the cap
      if (before && before.item_id !== after.item_id && after.item_id && !after.deleted_at) {
        const mine = t.indicators.filter((i) => !i.deleted_at && i.card_id === after.id && !i.item_id);
        const target = t.indicators.filter((i) => !i.deleted_at && indicatorGroup(t, i) === after.item_id && !mine.includes(i));
        if (target.length + mine.length > INDICATOR_LIMITS.total) errs.push(`שיוך הכרטיס יעבור את התקרה של ${INDICATOR_LIMITS.total} מדדים לחוק`);
        if (target.filter((i) => i.core).length + mine.filter((i) => i.core).length > INDICATOR_LIMITS.core) errs.push(`שיוך הכרטיס יעבור את התקרה של ${INDICATOR_LIMITS.core} מדדי ליבה`);
      }
      break;
    }
    case 'decisions_needed': // V8
      if ('resolution' in after && after.resolution !== undefined && !String(after.resolution).trim()) errs.push('נוסח ההכרעה ריק');
      if (!isIsoDate(after.due)) errs.push('מועד יעד לא תקין');
      break;
    case 'documents': // SEC: only web links; blocks javascript:/data: URLs (stored XSS on click)
      if (!isSafeUrl(after.url)) errs.push('קישור למסמך חייב להתחיל ב-https:// או http://');
      break;
    case 'tasks':
      if (!String(after.title ?? '').trim()) errs.push('למשימה חייבת להיות כותרת');
      if (!isIsoDate(after.due)) errs.push('מועד יעד לא תקין');
      if (!t.people.some((p) => p.id === after.owner_id)) errs.push('בעל המשימה לא נמצא בטבלת האנשים');
      break;
    case 'ex_post_reviews': {
      const item = t.legislative_items.find((i) => i.id === after.item_id);
      if (!item?.commencement_date) errs.push('בדיקה בדיעבד אפשרית רק לחוק שנכנס לתוקף');
      if (!['achieved', 'partial', 'not_achieved', 'undetermined'].includes(String(after.conclusion))) errs.push('מסקנה לא חוקית');
      break;
    }
    case 'decisions':
      if (!after.deleted_at) errs.push(...decisionProblems(before as unknown as Decision | undefined, after as unknown as Decision, actor, today, t.people));
      break;
    case 'anchor_cards': {
      const c = after as unknown as AnchorCard;
      errs.push(...cardProblems(c));
      if (c.decision_id && !t.decisions.some((d) => d.id === c.decision_id && !d.deleted_at)) errs.push('ההחלטה של כרטיס העוגנים לא קיימת');
      if (before && before.decision_id !== c.decision_id) errs.push('אי אפשר להעביר כרטיס עוגנים להחלטה אחרת');
      if (!c.deleted_at && t.anchor_cards.some((x) => !x.deleted_at && x.id !== c.id && x.decision_id === c.decision_id)) errs.push('להחלטה כבר יש כרטיס עוגנים');
      for (const pi of c.public_indicators ?? []) if (!String(pi?.indicator ?? '').trim()) { errs.push('מדד ציבורי בלי ניסוח'); break; }
      break;
    }
    case 'indicator_targets':
      for (const f of ['target', 'success', 'failure']) if (!Number.isFinite(after[f] as number)) errs.push(`ערך לא תקין: ${f}`);
      break;
  }
  return errs;
}

/** Is a value a usable baseline (number) rather than an explicit missing state? */
export const hasBaseline = (i: Indicator) => !isMissing(i.baseline) && Number.isFinite(i.baseline as number);
