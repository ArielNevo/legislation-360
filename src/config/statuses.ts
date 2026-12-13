// Single source of truth for how every status looks. No status colour is hard-coded anywhere else.
//
// Tone semantics (one meaning per colour):
//   critical → red      : blocking / critical only
//   late     → orange   : waiting and past due, or a warning
//   progress → amber    : in progress
//   done     → green    : completed, approved, agrees
//   idle     → grey     : not started, not relevant, information
//   info     → blue     : action / link / neutral highlight
export type Tone = 'critical' | 'late' | 'progress' | 'done' | 'idle' | 'info';
export type IconName =
  | 'block' | 'clock' | 'dots' | 'check' | 'circle' | 'info' | 'alert' | 'arrow' | 'flag' | 'minus' | 'return';

export interface StatusDef { label: string; tone: Tone; icon: IconName }

export type StatusDomain =
  | 'policy' | 'coordination' | 'drafting' | 'gate' | 'task' | 'cr_status' | 'cr_role'
  | 'conclusion' | 'diagnosis' | 'severity' | 'legal' | 'confirm' | 'quality' | 'dstage' | 'complexity' | 'sla' | 'ascore' | 'gauge' | 'acard';

export const STATUS: Record<StatusDomain, Record<string, StatusDef>> = {
  policy: {
    draft: { label: 'טיוטה', tone: 'idle', icon: 'circle' },
    approved: { label: 'מאושרת', tone: 'done', icon: 'check' },
    changed: { label: 'שונתה', tone: 'progress', icon: 'dots' },
    dropped: { label: 'ירדה', tone: 'idle', icon: 'minus' },
  },
  coordination: {
    not_started: { label: 'טרם החל', tone: 'idle', icon: 'circle' },
    in_progress: { label: 'בתיאום', tone: 'progress', icon: 'dots' },
    dispute: { label: 'במחלוקת', tone: 'critical', icon: 'block' },
    agreed: { label: 'מתואם', tone: 'done', icon: 'check' },
  },
  drafting: {
    not_assigned: { label: 'לא שויך', tone: 'idle', icon: 'circle' },
    assigned: { label: 'שויך, טרם החל', tone: 'idle', icon: 'flag' },
    drafting: { label: 'בהבניה', tone: 'progress', icon: 'dots' },
    review: { label: 'בבקרה', tone: 'info', icon: 'dots' },
    done: { label: 'הבניה הושלמה', tone: 'done', icon: 'check' },
  },
  gate: {
    not_started: { label: 'טרם מולא', tone: 'idle', icon: 'circle' },
    submitted: { label: 'ממתין לאישור', tone: 'progress', icon: 'clock' },
    returned: { label: 'הוחזר לתיקון', tone: 'late', icon: 'return' },
    approved: { label: 'אושר', tone: 'done', icon: 'check' },
  },
  task: {
    open: { label: 'פתוחה', tone: 'progress', icon: 'dots' },
    blocked: { label: 'חסומה', tone: 'critical', icon: 'block' },
    overdue: { label: 'באיחור', tone: 'late', icon: 'clock' },
    done: { label: 'בוצעה', tone: 'done', icon: 'check' },
  },
  cr_status: {
    objects: { label: 'מתנגד', tone: 'critical', icon: 'block' },
    no_response: { label: 'לא הגיב', tone: 'late', icon: 'clock' },
    pending: { label: 'ממתין לתשובה', tone: 'progress', icon: 'dots' },
    agreed: { label: 'מסכים', tone: 'done', icon: 'check' },
  },
  cr_role: {
    approver: { label: 'מאשר', tone: 'info', icon: 'flag' },
    consulted: { label: 'מתייעץ', tone: 'idle', icon: 'info' },
    informed: { label: 'מקבל עדכון', tone: 'idle', icon: 'info' },
  },
  conclusion: {
    achieved: { label: 'הושג', tone: 'done', icon: 'check' },
    partial: { label: 'הושג חלקית', tone: 'progress', icon: 'dots' },
    not_achieved: { label: 'לא הושג', tone: 'critical', icon: 'block' },
    undetermined: { label: 'לא ניתן לקבוע', tone: 'idle', icon: 'minus' },
  },
  diagnosis: {
    works: { label: 'החוק עובד כמתוכנן', tone: 'done', icon: 'check' },
    logic_problem: { label: 'בעיה בלוגיקת ההתערבות', tone: 'critical', icon: 'block' },
    implementation_problem: { label: 'בעיה ביישום', tone: 'late', icon: 'alert' },
    other_cause: { label: 'השיפור נובע כנראה מגורם אחר', tone: 'info', icon: 'info' },
    insufficient_data: { label: 'אין די נתונים', tone: 'idle', icon: 'minus' },
  },
  severity: {
    critical: { label: 'קריטי', tone: 'critical', icon: 'block' },
    warning: { label: 'אזהרה', tone: 'late', icon: 'alert' },
    info: { label: 'מידע', tone: 'idle', icon: 'info' },
    none: { label: 'תקין', tone: 'done', icon: 'check' },
  },
  legal: {
    decision: { label: 'החלטה', tone: 'idle', icon: 'circle' },
    coordination: { label: 'תיאום', tone: 'progress', icon: 'dots' },
    drafting: { label: 'הבניה', tone: 'progress', icon: 'dots' },
    knesset: { label: 'כנסת', tone: 'info', icon: 'flag' },
    in_force: { label: 'בתוקף', tone: 'done', icon: 'check' },
  },
  confirm: {
    today: { label: 'אושרר היום', tone: 'done', icon: 'check' },
    stale: { label: 'לא אושרר היום', tone: 'idle', icon: 'clock' },
  },
  dstage: {
    received: { label: 'התקבל מהאוצר', tone: 'idle', icon: 'flag' },
    distributed: { label: 'הופץ לרפרנט בייעוץ וחקיקה', tone: 'progress', icon: 'dots' },
    awaiting_treasury: { label: 'ממתינים לתשובות מהאוצר', tone: 'info', icon: 'clock' },
    done: { label: 'סיום טיפול', tone: 'done', icon: 'check' },
  },
  complexity: {
    policy: { label: 'מדיניות', tone: 'idle', icon: 'circle' },
    medium: { label: 'בינונית', tone: 'progress', icon: 'dots' },
    high: { label: 'גבוהה', tone: 'late', icon: 'alert' },
  },
  /** Anchor score after the guards (four anchors with guards). "na" = not measured, never zero. */
  ascore: {
    '4': { label: '4 · היעד הושג', tone: 'done', icon: 'check' },
    '3': { label: '3 · במסלול', tone: 'done', icon: 'check' },
    '2': { label: '2 · התקדמות חלקית', tone: 'progress', icon: 'dots' },
    '1': { label: '1 · פער מהותי', tone: 'critical', icon: 'alert' },
    '0': { label: '0 · הרעה או כשל', tone: 'critical', icon: 'block' },
    na: { label: 'ט״נ · טרם נמדד', tone: 'idle', icon: 'minus' },
  },
  gauge: {
    green: { label: 'מד איזון: תקין', tone: 'done', icon: 'check' },
    yellow: { label: 'מד איזון: לתשומת לב', tone: 'progress', icon: 'dots' },
    red: { label: 'מד איזון: אדום', tone: 'critical', icon: 'alert' },
    unknown: { label: 'מד איזון: לא נמדד', tone: 'idle', icon: 'minus' },
  },
  acard: {
    complete: { label: 'כרטיס שלם', tone: 'done', icon: 'check' },
    partial: { label: 'כרטיס חלקי', tone: 'progress', icon: 'dots' },
    none: { label: 'אין כרטיס עוגנים', tone: 'idle', icon: 'minus' },
  },
  sla: {
    on_time: { label: 'נענה בזמן', tone: 'done', icon: 'check' },
    late: { label: 'נענה באיחור', tone: 'late', icon: 'clock' },
    open: { label: 'בטיפול, בזמן', tone: 'progress', icon: 'dots' },
    due_soon: { label: 'המועד מתקרב', tone: 'late', icon: 'alert' },
    overdue: { label: 'עבר המועד', tone: 'critical', icon: 'block' },
  },
  quality: {
    high: { label: 'גבוהה', tone: 'done', icon: 'check' },
    medium: { label: 'בינונית', tone: 'progress', icon: 'dots' },
    low: { label: 'נמוכה', tone: 'late', icon: 'alert' },
  },
};

export function statusDef(domain: StatusDomain, key: string | undefined): StatusDef {
  return STATUS[domain][key ?? ''] ?? { label: key || '—', tone: 'idle', icon: 'minus' };
}
