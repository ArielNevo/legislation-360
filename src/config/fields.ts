import { STATUS, type StatusDomain } from './statuses';

/** Hebrew names of fields shown outside their own screen (conflict dialog, audit). Unknown fields fall back to the key. */
export const FIELD_LABELS: Record<string, string> = {
  title: 'כותרת', status: 'סטטוס', policy_status: 'סטטוס מדיניות', coordination_status: 'סטטוס תיאום',
  drafting_status: 'סטטוס הבניה', stage_id: 'שלב בהליך', stage: 'שלב', pages_total: 'עמודים (סה"כ)', pages_done: 'עמודים שהושלמו',
  due: 'מועד', due_date: 'מועד', owner_id: 'אחראי', lead_referent_id: 'רפרנט מוביל', drafter_id: 'מבנה חקיקה',
  referent_id: 'רפרנט', position: 'עמדה', decision_due: 'מועד הכרעה', role: 'תפקיד', state: 'מצב', goal: 'מטרה',
  pages_received: 'עמודים שהתקבלו', pages_submitted: 'עמודים שהוגשו', name: 'שם', active: 'פעיל',
};

/** Which status vocabulary a table field uses, so a value is shown as its Hebrew word. */
const FIELD_DOMAIN: Record<string, StatusDomain> = {
  'coordination_requests.status': 'cr_status', 'coordination_requests.role': 'cr_role',
  'legislative_items.policy_status': 'policy', 'legislative_items.coordination_status': 'coordination',
  'legislative_items.drafting_status': 'drafting', 'tasks.status': 'task', 'measurement_gates.state': 'gate',
  'decisions.stage': 'dstage', 'ex_post_reviews.conclusion': 'conclusion',
};

export const fieldLabel = (field: string) => FIELD_LABELS[field] ?? field;
export function valueLabel(table: string, field: string, v: unknown): string {
  if (v === undefined || v === null || v === '') return '—';
  const d = FIELD_DOMAIN[`${table}.${field}`];
  if (d && typeof v === 'string' && STATUS[d][v]) return STATUS[d][v].label;
  if (typeof v === 'boolean') return v ? 'כן' : 'לא';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}
