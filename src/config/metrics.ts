// Metrics dictionary: every number on the dashboard is defined here — name, definition, formula,
// good direction, owner and frequency — and computed by a deterministic query over the records.
import type { Tables } from '../core/types';
import { activeUnits, daysBetween, findExceptions, itemSeverity, workUnits, gateOf, measurementSchedule } from '../core/rules';
import { KEY_DATES } from './settings';

export type Direction = 'up' | 'down' | 'neutral';
export interface MetricResult { value: number; ids: string[]; display?: string; denominator?: number }
export interface MetricDef {
  id: string;
  name: string;
  definition: string;
  formula: string; // human-readable formula (points to the function below)
  good: Direction;
  owner: string;
  frequency: string;
  unit?: string;
  compute: (t: Tables, today: string) => MetricResult;
}

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

export const METRICS: MetricDef[] = [
  {
    id: 'days_to_tabling', name: 'ימים להנחה על שולחן הכנסת', unit: 'ימים',
    definition: `מספר הימים מתאריך ההדגמה עד ${KEY_DATES.tabling.date.split('-').reverse().join('.')}.`,
    formula: 'daysBetween(today, KEY_DATES.tabling)', good: 'neutral', owner: 'מתכלל חוק ההסדרים', frequency: 'יומי',
    compute: (t, today) => ({ value: daysBetween(today, KEY_DATES.tabling.date), ids: activeUnits(t).map((i) => i.id) }),
  },
  {
    id: 'critical_items', name: 'פריטים בחסימה קריטית', unit: 'פריטים',
    definition: 'יחידות עבודה פעילות שיש להן לפחות חריג אחד בחומרה "קריטי".',
    formula: 'count(activeUnits where itemSeverity = critical)', good: 'down', owner: 'מתכלל חוק ההסדרים', frequency: 'יומי',
    compute: (t, today) => {
      const hits = findExceptions(t, today);
      const units = activeUnits(t);
      const ids = units.filter((u) => itemSeverity(hits, u.id) === 'critical').map((u) => u.id);
      return { value: ids.length, ids, denominator: units.length };
    },
  },
  {
    id: 'confirm_rate', name: 'שיעור אשרור היום', unit: '%',
    definition: 'שיעור יחידות העבודה הפעילות שאושררו היום ("המידע עדכני").',
    formula: 'count(last_confirmed = today) / count(activeUnits)', good: 'up', owner: 'רפרנטים ומבנים', frequency: 'יומי',
    compute: (t, today) => {
      const units = activeUnits(t);
      const ids = units.filter((u) => u.last_confirmed === today).map((u) => u.id);
      return { value: pct(ids.length, units.length), ids, denominator: units.length, display: `${pct(ids.length, units.length)}%` };
    },
  },
  {
    id: 'pages_remaining', name: 'עמודים שנותרו', unit: 'עמודים',
    definition: 'סך העמודים שטרם הובנו ביחידות העבודה הפעילות (פרק מפוצל נספר דרך הסימנים שלו).',
    formula: 'sum(pages_total − pages_done) over activeUnits', good: 'down', owner: 'מתכלל הבניית החקיקה', frequency: 'יומי',
    compute: (t) => {
      const units = activeUnits(t).filter((u) => u.pages_total - u.pages_done > 0);
      return { value: units.reduce((a, u) => a + u.pages_total - u.pages_done, 0), ids: units.map((u) => u.id) };
    },
  },
  {
    id: 'active', name: 'יחידות עבודה פעילות', unit: 'פריטים',
    definition: 'פרקים וסימנים שטרם נכנסו לתוקף. פרק שפוצל לסימנים נספר דרך הסימנים בלבד.',
    formula: 'count(workUnits where commencement_date is empty)', good: 'neutral', owner: 'מתכלל חוק ההסדרים', frequency: 'יומי',
    compute: (t) => { const ids = activeUnits(t).map((i) => i.id); return { value: ids.length, ids }; },
  },
  {
    id: 'with_lead', name: 'עם רפרנט מוביל', unit: '%',
    definition: 'שיעור יחידות העבודה הפעילות שיש להן רפרנט מוביל.',
    formula: 'count(lead_referent_id) / count(activeUnits)', good: 'up', owner: 'מתכלל חוק ההסדרים', frequency: 'יומי',
    compute: (t) => { const u = activeUnits(t); const ids = u.filter((i) => i.lead_referent_id).map((i) => i.id); return { value: pct(ids.length, u.length), ids, denominator: u.length, display: `${ids.length}/${u.length}` }; },
  },
  {
    id: 'disputes', name: 'במחלוקת', unit: 'פריטים',
    definition: 'יחידות עבודה פעילות שסטטוס התיאום שלהן "במחלוקת".',
    formula: "count(coordination_status = 'dispute')", good: 'down', owner: 'רפרנטים', frequency: 'יומי',
    compute: (t) => { const ids = activeUnits(t).filter((i) => i.coordination_status === 'dispute').map((i) => i.id); return { value: ids.length, ids }; },
  },
  {
    id: 'agreed', name: 'תיאום הושלם', unit: 'פריטים',
    definition: 'יחידות עבודה פעילות שסטטוס התיאום שלהן "מתואם".',
    formula: "count(coordination_status = 'agreed')", good: 'up', owner: 'רפרנטים', frequency: 'יומי',
    compute: (t) => { const ids = activeUnits(t).filter((i) => i.coordination_status === 'agreed').map((i) => i.id); return { value: ids.length, ids }; },
  },
  {
    id: 'in_drafting', name: 'בהבניה או בבקרה', unit: 'פריטים',
    definition: 'יחידות עבודה פעילות שסטטוס ההבניה שלהן "בהבניה" או "בבקרה".',
    formula: "count(drafting_status in ('drafting','review'))", good: 'neutral', owner: 'מתכלל הבניית החקיקה', frequency: 'יומי',
    compute: (t) => { const ids = activeUnits(t).filter((i) => i.drafting_status === 'drafting' || i.drafting_status === 'review').map((i) => i.id); return { value: ids.length, ids }; },
  },
  {
    id: 'gate1_rate', name: 'שער 1 אושר', unit: '%',
    definition: 'שיעור יחידות העבודה הפעילות ששער המדידה 1 שלהן אושר.',
    formula: "count(gate1.state = 'approved') / count(activeUnits)", good: 'up', owner: 'אחראי מדידה', frequency: 'יומי',
    compute: (t) => { const u = activeUnits(t); const ids = u.filter((i) => gateOf(t, i.id, 1)?.state === 'approved').map((i) => i.id); return { value: pct(ids.length, u.length), ids, denominator: u.length, display: `${ids.length}/${u.length}` }; },
  },
  {
    id: 'gate2_rate', name: 'שער 2 אושר', unit: '%',
    definition: 'שיעור יחידות העבודה הפעילות ששער המדידה 2 שלהן אושר.',
    formula: "count(gate2.state = 'approved') / count(activeUnits)", good: 'up', owner: 'אחראי מדידה', frequency: 'יומי',
    compute: (t) => { const u = activeUnits(t); const ids = u.filter((i) => gateOf(t, i.id, 2)?.state === 'approved').map((i) => i.id); return { value: pct(ids.length, u.length), ids, denominator: u.length, display: `${ids.length}/${u.length}` }; },
  },
  {
    id: 'decisions_overdue', name: 'הכרעות שעבר מועדן', unit: 'מחלוקות',
    definition: 'מחלוקות פתוחות (ללא הכרעה) שמועד היעד שלהן עבר.',
    formula: 'count(decisions_needed where resolution empty and due < today)', good: 'down', owner: 'מתכלל חוק ההסדרים', frequency: 'יומי',
    compute: (t, today) => { const d = t.decisions_needed.filter((x) => !x.deleted_at && !x.resolution && x.due < today); return { value: d.length, ids: [...new Set(d.map((x) => x.item_id))] }; },
  },
  {
    id: 'approver_blocks', name: 'פריטים שגורם מאשר חוסם', unit: 'פריטים',
    definition: 'יחידות עבודה פעילות שבהן גורם בתפקיד "מאשר" מתנגד או לא הגיב.',
    formula: "count(distinct item where cr.role='approver' and cr.status in ('objects','no_response'))", good: 'down', owner: 'רפרנטים', frequency: 'יומי',
    compute: (t) => {
      const active = new Set(activeUnits(t).map((u) => u.id));
      const ids = [...new Set(t.coordination_requests.filter((c) => !c.deleted_at && c.role === 'approver' && (c.status === 'objects' || c.status === 'no_response') && active.has(c.item_id)).map((c) => c.item_id))];
      return { value: ids.length, ids };
    },
  },
  {
    id: 'in_force', name: 'חוקים בתוקף במדידה', unit: 'חוקים',
    definition: 'פרקים שנכנסו לתוקף ונמצאים בתקופת המדידה בדיעבד.',
    formula: 'count(workUnits where commencement_date is set)', good: 'neutral', owner: 'אחראי מדידה', frequency: 'חודשי',
    compute: (t) => { const ids = workUnits(t.legislative_items).filter((i) => i.commencement_date).map((i) => i.id); return { value: ids.length, ids }; },
  },
  {
    id: 'next_measurement', name: 'ימים לנקודת המדידה הקרובה', unit: 'ימים',
    definition: 'הזמן עד נקודת המדידה הקרובה מבין כל החוקים שבתוקף (12/24/36 חודשים או 6 חודשים לפני פקיעה).',
    formula: 'min(measurementSchedule(...).date ≥ today) − today', good: 'neutral', owner: 'אחראי מדידה', frequency: 'יומי',
    compute: (t, today) => {
      const next = workUnits(t.legislative_items).filter((i) => i.commencement_date)
        .flatMap((i) => measurementSchedule(i.commencement_date!, i.expiry_date).map((p) => ({ id: i.id, d: p.date })))
        .filter((p) => p.d >= today).sort((a, b) => a.d.localeCompare(b.d))[0];
      return next ? { value: daysBetween(today, next.d), ids: [next.id] } : { value: 0, ids: [] };
    },
  },
];

export const metric = (id: string) => METRICS.find((m) => m.id === id)!;
export const computeAll = (t: Tables, today: string) => Object.fromEntries(METRICS.map((m) => [m.id, m.compute(t, today)])) as Record<string, MetricResult>;
