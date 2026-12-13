// Booklet decisions (חוברת ההחלטות) in the Legal Counsel & Legislation process: labels and managerial targets.
// All thresholds live here (CLAUDE.md). Comment rounds count CALENDAR days; memo → referent counts BUSINESS days.
import type { DecisionComplexity, DecisionStage } from '../core/types';

export const DECISION_TRACKS: Record<'efficiency' | 'program', { label: string; short: string }> = {
  efficiency: { label: 'התייעלות פיסקלית', short: 'התייעלות' },
  program: { label: 'תוכנית כלכלית', short: 'תוכנית' },
};

/** Ordered: the process moves left to right; "awaiting Treasury" may return to "distributed" for another round. */
export const DECISION_STAGES: DecisionStage[] = ['received', 'distributed', 'awaiting_treasury', 'done'];
export const DECISION_STAGE_TEXT: Record<DecisionStage, { label: string; who: string; next: string }> = {
  received: { label: 'התקבל מהאוצר', who: 'מתכלל חוק ההסדרים', next: 'הפצה לרפרנט בייעוץ וחקיקה' },
  distributed: { label: 'הופץ לרפרנט בייעוץ וחקיקה', who: 'הרפרנט', next: 'שליחת הערות לאוצר' },
  awaiting_treasury: { label: 'ממתינים לתשובות מהאוצר', who: 'משרד האוצר', next: 'תשובות האוצר — סבב הערות נוסף או סיום' },
  done: { label: 'סיום טיפול', who: '—', next: '—' },
};

/** Complexity, from the easiest. */
export const DECISION_COMPLEXITY: Record<DecisionComplexity, { label: string; order: number; note: string }> = {
  policy: { label: 'מדיניות', order: 1, note: 'הקלה ביותר — החלטת מדיניות ללא תיקון חקיקה מורכב' },
  medium: { label: 'בינונית', order: 2, note: 'תיקון חקיקה ממוקד' },
  high: { label: 'גבוהה', order: 3, note: 'הסדר חדש, תיקונים רבים או השלכות רוחב' },
};

/** Managerial targets (SLA). Comment rounds in calendar days; distribution in business days. */
export const DECISION_SLA = {
  /** Comment round 1: days the referent has to respond from distribution. */
  round1Days: 4,
  /** Comment round 2 and later. */
  round2Days: 3,
  /** Memo distributed by the Treasury → distributed to the referent: one BUSINESS day (approved by the owner, Dec 2026). */
  distributionBusinessDays: 1,
  /** A response due within this many days counts as "due soon". */
  dueSoonDays: 1,
};

/** Israeli work week: Friday (5) and Saturday (6) are not business days (Date.getUTCDay numbering). */
export const WEEKEND_DAYS = [5, 6];
/** Non-working dates (holidays, election day). Fill per year from the official calendar; empty in the demo. */
export const NON_WORKING_DATES: string[] = [];
