// Pure business rules: exceptions, measurement schedule, diagnosis matrix, dashboard metrics.
import type {
  ExPostConclusion, Indicator, LegislativeItem, MeasurementGate, Observation, ProcedureStage, Tables,
} from './types';
import { TOOL_TYPES, isMissing } from './types';

export const addMonths = (iso: string, m: number) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + m);
  return d.toISOString().slice(0, 10);
};
export const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Measurement points: 12/24/36 months after commencement; for a temporary provision the last
 *  point is moved to before the expiry date, and points after expiry are dropped. */
export function measurementPoints(commencement: string, expiry?: string): string[] {
  const pts = [12, 24, 36].map((m) => addMonths(commencement, m));
  if (!expiry) return pts;
  const before = addDays(expiry, -30); // last point: 30 days before expiry
  const kept = pts.filter((p) => p < before);
  if (!kept.includes(before) && before > commencement) kept.push(before);
  return kept;
}

/** Stage order helpers. Gate 1 must close before the memorandum; gate 2 before tabling. */
export const GATE1_BEFORE_STAGE = 'st03'; // הפצת תזכיר
export const GATE2_BEFORE_STAGE = 'st09'; // הנחה על שולחן הכנסת

const stageOrder = (stages: ProcedureStage[], id: string) => stages.find((s) => s.id === id)?.order ?? 0;

export type ExceptionKind =
  | 'no_lead_referent'
  | 'gate1_missing'
  | 'gate2_missing'
  | 'gate_returned'
  | 'open_dispute_overdue'
  | 'milestone_slipped'
  | 'task_overdue'
  | 'not_confirmed'
  | 'drafting_unassigned'
  | 'coordination_no_response'
  | 'observation_due'
  | 'pages_behind'
  | 'baseline_missing'
  | 'limitations_missing';

export const EXCEPTION_LABELS: Record<ExceptionKind, string> = {
  no_lead_referent: 'אין רפרנט מוביל',
  gate1_missing: 'שער מדידה 1 לא אושר והפריט עבר לתזכיר',
  gate2_missing: 'שער מדידה 2 לא אושר לקראת הנחה',
  gate_returned: 'שער הוחזר לתיקון',
  open_dispute_overdue: 'מחלוקת פתוחה שעבר מועד הכרעתה',
  milestone_slipped: 'אבן דרך נדחתה ממועדה המקורי',
  task_overdue: 'משימה באיחור',
  not_confirmed: 'לא אושרר היום',
  drafting_unassigned: 'אין מבנה משויך',
  coordination_no_response: 'גורם מאשר לא הגיב',
  observation_due: 'נדרשת תצפית מדידה',
  pages_behind: 'עמודים רבים נותרו מול המועד',
  baseline_missing: 'מדד ללא ערך בסיס',
  limitations_missing: 'מדד ללא מגבלות (שדה חובה)',
};

export interface ExceptionHit { kind: ExceptionKind; item_id: string; detail?: string }

export function findExceptions(t: Tables, today: string): ExceptionHit[] {
  const hits: ExceptionHit[] = [];
  const items = t.legislative_items.filter((i) => !i.deleted_at);
  const gate = (id: string, g: 1 | 2) => t.measurement_gates.find((x) => x.item_id === id && x.gate === g);
  for (const it of items) {
    const ord = stageOrder(t.procedure_stages, it.stage_id);
    if (!it.lead_referent_id) hits.push({ kind: 'no_lead_referent', item_id: it.id });
    if (!it.drafter_id && ord >= stageOrder(t.procedure_stages, 'st05') && !it.commencement_date)
      hits.push({ kind: 'drafting_unassigned', item_id: it.id });
    const g1 = gate(it.id, 1), g2 = gate(it.id, 2);
    if (ord >= stageOrder(t.procedure_stages, GATE1_BEFORE_STAGE) && g1?.state !== 'approved')
      hits.push({ kind: 'gate1_missing', item_id: it.id });
    if (ord >= stageOrder(t.procedure_stages, GATE2_BEFORE_STAGE) - 1 && g2?.state !== 'approved')
      hits.push({ kind: 'gate2_missing', item_id: it.id });
    for (const g of [g1, g2]) if (g?.state === 'returned') hits.push({ kind: 'gate_returned', item_id: it.id, detail: g.reason });
    if (!it.commencement_date && it.last_confirmed !== today) hits.push({ kind: 'not_confirmed', item_id: it.id });
    if (!it.commencement_date && it.pages_total - it.pages_done > 15 && ord <= stageOrder(t.procedure_stages, 'st07'))
      hits.push({ kind: 'pages_behind', item_id: it.id, detail: `${it.pages_total - it.pages_done} עמודים` });
  }
  for (const d of t.decisions_needed) if (!d.deleted_at && !d.resolution && d.due < today)
    hits.push({ kind: 'open_dispute_overdue', item_id: d.item_id, detail: d.issue });
  for (const m of t.milestones) if (!m.deleted_at && !m.actual && m.planned_current > m.planned_original)
    hits.push({ kind: 'milestone_slipped', item_id: m.item_id, detail: `${m.label}: ${daysBetween(m.planned_original, m.planned_current)} ימים` });
  for (const k of t.tasks) if (!k.deleted_at && k.status !== 'done' && k.due < today)
    hits.push({ kind: 'task_overdue', item_id: k.item_id, detail: k.title });
  for (const c of t.coordination_requests) if (!c.deleted_at && c.role === 'approver' && c.status === 'no_response')
    hits.push({ kind: 'coordination_no_response', item_id: c.item_id, detail: c.party });
  for (const ind of t.indicators) {
    if (ind.deleted_at) continue;
    if (isMissing(ind.baseline)) hits.push({ kind: 'baseline_missing', item_id: ind.item_id, detail: ind.name });
    if (!ind.limitations.trim()) hits.push({ kind: 'limitations_missing', item_id: ind.item_id, detail: ind.name });
  }
  for (const it of items) {
    if (!it.commencement_date) continue;
    for (const p of measurementPoints(it.commencement_date, it.expiry_date)) {
      // request goes out 30 days ahead and stays open 60 days after the point
      if (daysBetween(today, p) > 30 || daysBetween(p, today) > 60) continue;
      for (const ind of t.indicators.filter((x) => x.item_id === it.id && !x.deleted_at)) {
        const has = t.observations.some((o) => o.indicator_id === ind.id && Math.abs(daysBetween(o.date, p)) <= 60);
        if (!has) hits.push({ kind: 'observation_due', item_id: it.id, detail: `${ind.name} · ${p}` });
      }
    }
  }
  return hits;
}

/** Is an indicator's latest observation at or beyond its target for that year? */
export function indicatorAchieved(ind: Indicator, obs: Observation[], commencement: string): boolean | undefined {
  const mine = obs.filter((o) => o.indicator_id === ind.id && !o.deleted_at).sort((a, b) => a.date.localeCompare(b.date));
  const last = mine.at(-1);
  if (!last) return undefined;
  const year = Math.max(1, Math.min(4, Math.ceil(daysBetween(commencement, last.date) / 365)));
  const target = ind.targets[year - 1];
  if (target === undefined) return undefined;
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

/** A group is "achieved" when a majority of its indicators with data met target. */
function groupAchieved(results: (boolean | undefined)[]): boolean | undefined {
  const known = results.filter((r): r is boolean => r !== undefined);
  if (!known.length) return undefined;
  return known.filter(Boolean).length * 2 > known.length;
}

export function diagnoseItem(t: Tables, item: LegislativeItem) {
  if (!item.commencement_date) return { tool: undefined, goal: undefined, diagnosis: 'insufficient_data' as Diagnosis };
  const inds = t.indicators.filter((i) => i.item_id === item.id && !i.deleted_at);
  const res = (pred: (i: Indicator) => boolean) =>
    groupAchieved(inds.filter(pred).map((i) => indicatorAchieved(i, t.observations, item.commencement_date!)));
  const tool = res((i) => TOOL_TYPES.includes(i.type));
  const goal = res((i) => !TOOL_TYPES.includes(i.type));
  return { tool, goal, diagnosis: diagnose(tool, goal) };
}

export function suggestConclusion(d: Diagnosis): ExPostConclusion {
  return d === 'works' ? 'achieved' : d === 'insufficient_data' ? 'undetermined' : d === 'other_cause' ? 'partial' : 'not_achieved';
}

export const gateLabel = (g?: MeasurementGate) =>
  ({ not_started: 'טרם התחיל', submitted: 'הוגש לאישור', approved: 'אושר', returned: 'הוחזר' })[g?.state ?? 'not_started'];

/** Dashboard metrics — every number is a direct query over the records, with drill-down ids. */
export function dashboardMetrics(t: Tables, today: string) {
  const items = t.legislative_items.filter((i) => !i.deleted_at);
  const active = items.filter((i) => !i.commencement_date);
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
  const gateOk = (id: string, g: 1 | 2) => t.measurement_gates.some((x) => x.item_id === id && x.gate === g && x.state === 'approved');
  const exc = findExceptions(t, today);
  return [
    { key: 'active', label: 'פריטים פעילים', ids: ids(active) },
    { key: 'with_lead', label: 'עם רפרנט מוביל', ids: ids(active.filter((i) => i.lead_referent_id)) },
    { key: 'disputes', label: 'במחלוקת', ids: ids(active.filter((i) => i.coordination_status === 'dispute')) },
    { key: 'agreed', label: 'תיאום הושלם', ids: ids(active.filter((i) => i.coordination_status === 'agreed')) },
    { key: 'drafting', label: 'בהבניה', ids: ids(active.filter((i) => i.drafting_status === 'drafting' || i.drafting_status === 'review')) },
    { key: 'gate1', label: 'שער 1 אושר', ids: ids(active.filter((i) => gateOk(i.id, 1))) },
    { key: 'gate2', label: 'שער 2 אושר', ids: ids(active.filter((i) => gateOk(i.id, 2))) },
    { key: 'confirmed', label: 'אושררו היום', ids: ids(active.filter((i) => i.last_confirmed === today)) },
    { key: 'exceptions', label: 'פריטים עם חריג', ids: [...new Set(exc.map((e) => e.item_id))] },
    { key: 'in_force', label: 'חוקים בתוקף', ids: ids(items.filter((i) => i.commencement_date)) },
  ];
}
