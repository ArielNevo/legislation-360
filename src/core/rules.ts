// Pure business rules: dates, exceptions with severity, measurement schedule, diagnosis.
import type { Indicator, IndicatorTarget, LegislativeItem, MeasurementGate, Observation, ProcedureStage, Tables } from './types';
import { TOOL_TYPES, GOAL_TYPES } from './types';
import { EXCEPTION_SEVERITY, MEASUREMENT_SCHEDULE, SEVERITY_ORDER, THRESHOLDS, type Severity } from '../config/settings';

/* ---------------- dates ---------------- */
const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
};
const fmt = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Calendar month arithmetic, clamped to the last day of the month (31.01 + 1 month = 28/29.02). */
export function addMonths(iso: string, months: number): string {
  const { y, m, d } = parse(iso);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12), nm = (total % 12) + 1;
  return fmt(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}
export const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/* ---------------- measurement schedule ---------------- */
export interface MeasurementPoint { date: string; label: string; kind: 'annual' | 'interim' | 'expost' | 'pre_expiry' }

/** Points after commencement: 12, 24 (interim review), 36 (full ex-post). For a temporary provision a
 *  mandatory evaluation 6 months before expiry; points after it are dropped. */
export function measurementSchedule(commencement: string, expiry?: string): MeasurementPoint[] {
  const pts: MeasurementPoint[] = MEASUREMENT_SCHEDULE.pointsMonths.map((m) => ({
    date: addMonths(commencement, m),
    label: m === MEASUREMENT_SCHEDULE.interimMonths ? `${m} חודשים · ביקורת ביניים` : m === MEASUREMENT_SCHEDULE.expostMonths ? `${m} חודשים · הערכה בדיעבד` : `${m} חודשים`,
    kind: m === MEASUREMENT_SCHEDULE.interimMonths ? 'interim' : m === MEASUREMENT_SCHEDULE.expostMonths ? 'expost' : 'annual',
  }));
  if (!expiry) return pts;
  const pre = addMonths(expiry, -MEASUREMENT_SCHEDULE.temporaryLeadMonths);
  const kept = pts.filter((p) => p.date < pre);
  if (pre > commencement) kept.push({ date: pre, label: `${MEASUREMENT_SCHEDULE.temporaryLeadMonths} חודשים לפני פקיעה · הערכה מחייבת`, kind: 'pre_expiry' });
  return kept;
}
export const measurementPoints = (c: string, e?: string) => measurementSchedule(c, e).map((p) => p.date);

/* ---------------- populations ---------------- */
/** Work units: signs replace their chapter, so a split chapter is not counted twice. */
export function workUnits(items: LegislativeItem[]): LegislativeItem[] {
  const parents = new Set(items.filter((i) => i.parent_id && !i.deleted_at).map((i) => i.parent_id));
  return items.filter((i) => !i.deleted_at && !parents.has(i.id));
}
export const activeUnits = (t: Pick<Tables, 'legislative_items'>) => workUnits(t.legislative_items).filter((i) => !i.commencement_date);

/** Approver blocks, counted on the item that holds the request (a split chapter included). One definition for the dashboard metric and the coordination screen. */
export const isApproverBlock = (c: { role: string; status: string }) => c.role === 'approver' && (c.status === 'objects' || c.status === 'no_response');
export function approverBlockedIds(t: Pick<Tables, 'legislative_items' | 'coordination_requests'>): string[] {
  const live = new Set(t.legislative_items.filter((i) => !i.deleted_at && !i.commencement_date).map((i) => i.id));
  return [...new Set(t.coordination_requests.filter((c) => !c.deleted_at && isApproverBlock(c) && live.has(c.item_id)).map((c) => c.item_id))];
}

/* ---------------- exceptions ---------------- */
export const GATE1_BEFORE_STAGE = 'st03'; // הפצת תזכיר
export const GATE2_BEFORE_STAGE = 'st09'; // הנחה על שולחן הכנסת
const stageOrder = (stages: ProcedureStage[], id: string) => stages.find((s) => s.id === id)?.order ?? 0;

export type ExceptionKind =
  | 'no_lead_referent' | 'gate1_missing' | 'gate2_missing' | 'gate_returned' | 'open_dispute_overdue'
  | 'milestone_slipped' | 'task_overdue' | 'task_blocking_overdue' | 'not_confirmed' | 'drafting_unassigned'
  | 'coordination_no_response' | 'observation_due' | 'pages_behind' | 'baseline_missing' | 'limitations_missing';

export const EXCEPTION_LABELS: Record<ExceptionKind, string> = {
  no_lead_referent: 'אין רפרנט מוביל',
  gate1_missing: 'שער מדידה 1 לא אושר והפריט עבר לתזכיר',
  gate2_missing: 'שער מדידה 2 לא אושר לקראת הנחה',
  gate_returned: 'שער מדידה הוחזר לתיקון',
  open_dispute_overdue: 'מחלוקת פתוחה שעבר מועד הכרעתה',
  milestone_slipped: 'אבן דרך נדחתה ממועדה המקורי',
  task_overdue: 'משימה באיחור',
  task_blocking_overdue: 'משימה באיחור שחוסמת אבן דרך',
  not_confirmed: 'לא אושרר היום',
  drafting_unassigned: 'אין מבנה משויך',
  coordination_no_response: 'גורם מאשר לא הגיב',
  observation_due: 'נדרשת תצפית מדידה',
  pages_behind: 'עמודים רבים נותרו מול המועד',
  baseline_missing: 'מדד ללא ערך בסיס',
  limitations_missing: 'מדד ללא מגבלות (שדה חובה)',
};

/** What to do about each exception — the action text in "requires a decision today". */
export const EXCEPTION_ACTION: Record<ExceptionKind, string> = {
  no_lead_referent: 'לשייך רפרנט מוביל',
  gate1_missing: 'להשלים ולהגיש את שער 1',
  gate2_missing: 'להשלים את כרטיס המדידה (שער 2)',
  gate_returned: 'לתקן לפי ההערה ולהגיש שוב',
  open_dispute_overdue: 'להכריע במחלוקת',
  milestone_slipped: 'לאשר מועד חדש או להחזיר למסלול',
  task_overdue: 'לסגור או לעדכן מועד',
  task_blocking_overdue: 'לסגור את המשימה החוסמת',
  not_confirmed: 'לאשרר שהמידע עדכני',
  drafting_unassigned: 'לשייך מבנה',
  coordination_no_response: 'לפנות שוב לגורם המאשר',
  observation_due: 'להזין תצפית עם מקור ותאריך',
  pages_behind: 'לבחון חלוקת עבודה',
  baseline_missing: 'למדוד ערך בסיס לפני התחילה',
  limitations_missing: 'למלא מגבלות במדד',
};

/** Where in the item page each exception is handled. */
export const EXCEPTION_ANCHOR: Record<ExceptionKind, string> = {
  no_lead_referent: 'people', gate1_missing: 'gates', gate2_missing: 'gates', gate_returned: 'gates',
  open_dispute_overdue: 'coordination', milestone_slipped: 'milestones', task_overdue: 'tasks', task_blocking_overdue: 'tasks',
  not_confirmed: 'top', drafting_unassigned: 'people', coordination_no_response: 'coordination', observation_due: 'indicators',
  pages_behind: 'statuses', baseline_missing: 'indicators', limitations_missing: 'indicators',
};

export interface ExceptionHit {
  kind: ExceptionKind;
  item_id: string;
  severity: Severity;
  detail?: string;
  owner_id?: string;
  since: string; // date the exception started (or best known)
  anchor: string;
}

export function findExceptions(t: Tables, today: string): ExceptionHit[] {
  const hits: ExceptionHit[] = [];
  const units = workUnits(t.legislative_items);
  const itemById = new Map(t.legislative_items.map((i) => [i.id, i]));
  const add = (kind: ExceptionKind, item_id: string, since: string, detail?: string, owner_id?: string) => {
    const it = itemById.get(item_id);
    if (!it || it.deleted_at) return;
    hits.push({ kind, item_id, severity: EXCEPTION_SEVERITY[kind], detail, owner_id: owner_id ?? it.lead_referent_id, since, anchor: EXCEPTION_ANCHOR[kind] });
  };
  const gate = (id: string, g: 1 | 2) => t.measurement_gates.find((x) => x.item_id === id && x.gate === g && !x.deleted_at);
  const leadOf = t.people.find((p) => p.role === 'arrangements_lead')?.id;
  const draftLead = t.people.find((p) => p.role === 'drafting_lead')?.id;
  const ord = (id: string) => stageOrder(t.procedure_stages, id);

  for (const it of units) {
    if (it.commencement_date) continue;
    const o = ord(it.stage_id);
    // Stable 'since': an unrelated edit must not reset an exception's age (updated_at would). Best known start = creation.
    const since = it.created_at.slice(0, 10);
    if (!it.lead_referent_id) add('no_lead_referent', it.id, it.created_at.slice(0, 10), undefined, leadOf);
    if (!it.drafter_id && o >= ord('st05')) add('drafting_unassigned', it.id, since, undefined, draftLead);
    const g1 = gate(it.id, 1), g2 = gate(it.id, 2);
    if (o >= ord(GATE1_BEFORE_STAGE) && g1?.state !== 'approved' && g1?.state !== 'returned') add('gate1_missing', it.id, since);
    if (o >= ord(GATE2_BEFORE_STAGE) - 1 && g2?.state !== 'approved' && g2?.state !== 'returned') add('gate2_missing', it.id, since);
    for (const g of [g1, g2]) if (g?.state === 'returned') add('gate_returned', it.id, g.date ?? since, `שער ${g.gate}: ${g.reason ?? ''}`);
    if (it.last_confirmed !== today) add('not_confirmed', it.id, it.last_confirmed ?? since);
    if (it.pages_total - it.pages_done > THRESHOLDS.pagesBehind && o >= ord('st05') && o <= ord('st07'))
      add('pages_behind', it.id, since, `${it.pages_total - it.pages_done} עמודים`, it.drafter_id ?? draftLead);
  }
  const unitIds = new Set(units.filter((u) => !u.commencement_date).map((u) => u.id));
  const parentOf = (id: string) => (unitIds.has(id) ? id : t.legislative_items.find((i) => i.parent_id === id && unitIds.has(i.id))?.id ?? id);
  for (const d of t.decisions_needed) if (!d.deleted_at && !d.resolution && d.due < today)
    add('open_dispute_overdue', parentOf(d.item_id), d.due, d.issue, leadOf);
  for (const m of t.milestones) if (!m.deleted_at && !m.actual && m.planned_current > m.planned_original)
    add('milestone_slipped', parentOf(m.item_id), m.planned_original, `${m.label}: נדחה ב-${daysBetween(m.planned_original, m.planned_current)} ימים`);
  for (const k of t.tasks) if (!k.deleted_at && k.status !== 'done' && k.due < today)
    add(k.blocks_milestone_id ? 'task_blocking_overdue' : 'task_overdue', parentOf(k.item_id), k.due, k.title, k.owner_id);
  for (const c of t.coordination_requests) if (!c.deleted_at && c.role === 'approver' && c.status === 'no_response')
    add('coordination_no_response', parentOf(c.item_id), c.created_at.slice(0, 10), c.party);
  for (const ind of t.indicators) {
    if (ind.deleted_at || !ind.item_id) continue;
    const ml = t.measurement_gates.find((g) => g.item_id === ind.item_id && g.gate === 1)?.measurement_owner_id;
    if (ind.baseline && typeof ind.baseline === 'object') add('baseline_missing', ind.item_id, ind.updated, ind.name, ml);
    if (!ind.limitations.trim()) add('limitations_missing', ind.item_id, ind.updated, ind.name, ml);
  }
  for (const it of units) {
    if (!it.commencement_date) continue;
    const ml = t.measurement_gates.find((g) => g.item_id === it.id && g.gate === 1)?.measurement_owner_id;
    for (const p of measurementSchedule(it.commencement_date, it.expiry_date)) {
      if (daysBetween(today, p.date) > THRESHOLDS.observationLeadDays || daysBetween(p.date, today) > THRESHOLDS.observationGraceDays) continue;
      for (const ind of t.indicators.filter((x) => x.item_id === it.id && !x.deleted_at)) {
        const has = t.observations.some((o) => o.indicator_id === ind.id && !o.deleted_at && Math.abs(daysBetween(o.date, p.date)) <= THRESHOLDS.observationGraceDays);
        if (!has) add('observation_due', it.id, addDays(p.date, -THRESHOLDS.observationLeadDays), `${ind.name} · ${p.date.split('-').reverse().join('.')}`, ml);
      }
    }
  }
  return hits.sort((a, b) => SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity] || a.since.localeCompare(b.since));
}

/** Item severity = the highest severity among its exceptions. */
export function itemSeverity(hits: ExceptionHit[], itemId: string): Severity | 'none' {
  let best: Severity | 'none' = 'none';
  for (const h of hits) if (h.item_id === itemId && SEVERITY_ORDER[h.severity] > SEVERITY_ORDER[best]) best = h.severity;
  return best;
}

export function severityDistribution(t: Tables, today: string) {
  const hits = findExceptions(t, today);
  const units = activeUnits(t);
  const dist = { critical: 0, warning: 0, info: 0, none: 0 };
  for (const u of units) dist[itemSeverity(hits, u.id)]++;
  return { ...dist, total: units.length, criticalShare: units.length ? dist.critical / units.length : 0 };
}

/* ---------------- indicators and diagnosis ---------------- */
export function targetsFor(ind: Indicator, rows: IndicatorTarget[]) {
  const mine = rows.filter((r) => r.indicator_id === ind.id && !r.deleted_at).sort((a, b) => a.year - b.year);
  return [1, 2, 3, 4].map((y) => {
    const r = mine.find((m) => m.year === y);
    return { year: y, target: r?.target ?? ind.targets[y - 1], success: r?.success, failure: r?.failure };
  });
}

/** Measurement year of a date relative to commencement (1..4). */
export const measurementYear = (commencement: string, date: string) =>
  Math.max(1, Math.min(4, Math.ceil(daysBetween(commencement, date) / 365.25)));

/** Did the latest observation reach that year's target (field 12)? */
export function indicatorAchieved(ind: Indicator, obs: Observation[], commencement: string): boolean | undefined {
  const last = obs.filter((o) => o.indicator_id === ind.id && !o.deleted_at).sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (!last) return undefined;
  const target = ind.targets[measurementYear(commencement, last.date) - 1];
  if (target === undefined || !Number.isFinite(target)) return undefined;
  return ind.higher_is_better ? last.value >= target : last.value <= target;
}

export type Diagnosis = 'works' | 'logic_problem' | 'implementation_problem' | 'other_cause' | 'insufficient_data';
export const DIAGNOSIS_LABELS: Record<Diagnosis, string> = {
  works: 'החוק עובד כמתוכנן',
  logic_problem: 'בעיה בלוגיקת ההתערבות: החוק יושם ולא השפיע',
  implementation_problem: 'בעיה ביישום; עוד אי אפשר לשפוט את החוק',
  other_cause: 'השיפור נובע כנראה מגורם אחר',
  insufficient_data: 'אין די נתונים לאבחנה',
};

/** Tool × goal diagnosis matrix. */
export function diagnose(toolAchieved: boolean | undefined, goalAchieved: boolean | undefined): Diagnosis {
  if (toolAchieved === undefined || goalAchieved === undefined) return 'insufficient_data';
  if (toolAchieved && goalAchieved) return 'works';
  if (toolAchieved && !goalAchieved) return 'logic_problem';
  if (!toolAchieved && !goalAchieved) return 'implementation_problem';
  return 'other_cause';
}

/** A group is "achieved" when a majority of its indicators with data met target (TODO: לאשר — כלל הרוב). */
export function groupAchieved(results: (boolean | undefined)[]): boolean | undefined {
  const known = results.filter((r): r is boolean => r !== undefined);
  if (!known.length) return undefined;
  return known.filter(Boolean).length * 2 > known.length;
}

export function diagnoseItem(t: Pick<Tables, 'indicators' | 'observations'>, item: LegislativeItem) {
  if (!item.commencement_date) return { tool: undefined, goal: undefined, diagnosis: 'insufficient_data' as Diagnosis };
  const inds = t.indicators.filter((i) => i.item_id === item.id && !i.deleted_at);
  const res = (pred: (i: Indicator) => boolean) =>
    groupAchieved(inds.filter(pred).map((i) => indicatorAchieved(i, t.observations, item.commencement_date!)));
  const tool = res((i) => TOOL_TYPES.includes(i.type));
  const goal = res((i) => GOAL_TYPES.includes(i.type)); // efficiency stands apart from the matrix
  return { tool, goal, diagnosis: diagnose(tool, goal) };
}

export function suggestConclusion(d: Diagnosis) {
  return d === 'works' ? 'achieved' : d === 'insufficient_data' ? 'undetermined' : d === 'other_cause' ? 'partial' : 'not_achieved';
}

export const gateOf = (t: Pick<Tables, 'measurement_gates'>, itemId: string, g: 1 | 2): MeasurementGate | undefined =>
  t.measurement_gates.find((x) => x.item_id === itemId && x.gate === g && !x.deleted_at);
