// Booklet decisions (חוברת ההחלטות) in the Legal Counsel & Legislation process: labels and managerial targets.
// All thresholds live here (CLAUDE.md). Days are CALENDAR days, not business days.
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

/** Managerial targets (SLA). Calendar days. */
export const DECISION_SLA = {
  /** Comment round 1: days the referent has to respond from distribution. */
  round1Days: 4,
  /** Comment round 2 and later. */
  round2Days: 3,
  /** Memo distributed by the Treasury → distributed to the referent. Initial proposal (TODO: לאשר עם מתכלל ההסדרים). */
  distributionDays: 2,
  /** A response due within this many days counts as "due soon". */
  dueSoonDays: 1,
};
