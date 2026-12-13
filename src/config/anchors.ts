// "Four anchors with guards" — framework for measuring the effectiveness of government policy
// (יחידת ה-CDO, ד״ר אריאל נבו, נובמבר 2026). Values marked [הצעה] are a starting point for discussion, not findings.
import type { AnchorKey, Certainty, Mechanism } from '../core/types';

/** Always shown, always in this order. An anchor without data is "טרם נמדד" — never removed and never zero. */
export const ANCHORS: { key: AnchorKey; label: string; question: string; measures: string; code: string }[] = [
  { key: 'service', label: 'שירות', code: 'ש', question: 'האם המדינה עומדת במה שהחוק מחייב כלפי מקבל השירות?', measures: 'אחוז עמידה במועד או בחובה הסטטוטורית, מקצה לקצה. כשהחובה בחוק — היעד הנורמטיבי 100%.' },
  { key: 'impact', label: 'אימפקט', code: 'א', question: 'האם מקבל השירות מקבל ערך ממשי?', measures: 'שינוי במצבו של מקבל השירות: זמן, עלות או תוצאה בחייו. ברירת מחדל: חציון ואחוזון 90.' },
  { key: 'economic', label: 'כלכלי', code: 'כ', question: 'האם התועלת מצדיקה את העלות?', measures: 'יחס תועלת לעלות מצטבר ל-5 שנים, או עלות ליחידת תוצאה. מודל שמרני כברירת מחדל.' },
  { key: 'policy', label: 'מדיניות', code: 'מ', question: 'האם היעד המוצהר של החוק מתקרב?', measures: 'שינוי בתוצאת הקצה מול מגמת הבסיס (ITS), עם סימון שיטת הייחוס.' },
];

/** Mechanism type decides who the service recipient is, and the aggregation weights [הצעה]. */
export const MECHANISMS: Record<Mechanism, { label: string; recipient: string; service: string; impact: string; weights: Record<AnchorKey, number>; survey: boolean }> = {
  procedure: { label: 'הליך ושירות', recipient: 'האזרח שעובר את ההליך', service: 'עמידה במועד הסטטוטורי', impact: 'זמן, עלות והוגנות עבור האזרח', weights: { service: 35, impact: 30, economic: 15, policy: 20 }, survey: true },
  deterrence: { label: 'הרתעה ונורמה', recipient: 'האוכלוסייה שהחוק נועד להגן עליה', service: 'עמידת המדינה בחובותיה כלפיה: מענה ודיווח', impact: 'שינוי במצב האוכלוסייה המוגנת', weights: { service: 15, impact: 30, economic: 15, policy: 40 }, survey: true },
  allocation: { label: 'הקצאה וזכאות', recipient: 'הזכאי', service: 'מימוש זכאות במועד', impact: 'שיפור במצב הזכאי', weights: { service: 25, impact: 40, economic: 15, policy: 20 }, survey: false },
  regulation: { label: 'רגולציה כלכלית', recipient: 'המפוקח והציבור שהפיקוח מגן עליו', service: 'זמן החלטה ורישוי', impact: 'נטל ציות מול ההגנה שהושגה', weights: { service: 25, impact: 25, economic: 30, policy: 20 }, survey: false },
};

export const SCORES: Record<0 | 1 | 2 | 3 | 4, { label: string; tone: 'done' | 'progress' | 'critical' }> = {
  4: { label: 'היעד הושג או נחצה', tone: 'done' },
  3: { label: 'במסלול ליעד', tone: 'done' },
  2: { label: 'התקדמות חלקית', tone: 'progress' },
  1: { label: 'פער מהותי, נדרשת התערבות הנהלה', tone: 'critical' },
  0: { label: 'הרעה או כשל', tone: 'critical' },
};
export const NOT_MEASURED = { short: 'ט״נ', label: 'טרם נמדד — זה לא אפס' };

export const CERTAINTY: Record<Certainty, { label: string; plain: string; rank: number }> = {
  A: { label: 'נתון רשמי שוטף ושיטת ייחוס עם קבוצת השוואה', plain: 'נתון רשמי', rank: 4 },
  B: { label: 'נתון רשמי חוזר, לפני ואחרי או סדרת זמן', plain: 'נתון רשמי', rank: 3 },
  C: { label: 'נתון חלקי, סקר לא מייצג או מקור משני', plain: 'נתון חלקי', rank: 2 },
  D: { label: 'הסקה או אומדן בלבד', plain: 'אומדן', rank: 1 },
};

/** Guards. */
export const GUARDS = {
  /** Implementation gate: below this share of statutory milestones, impact and policy are capped [הצעה]. */
  gateThreshold: 0.7,
  gateCap: 2,
  /** No anchor scores 4 while its balancing gauge is red. */
  balancingRedCap: 3,
  /** An aggregate score is shown only when the average certainty is B or better. */
  aggregateMinCertainty: 3,
  /** Max public indicators. */
  publicMax: 4,
};

export const GUARD_TEXT = [
  { key: 'gate', label: 'שער יישום', rule: 'כל עוד פחות מ-70% מאבני הדרך הסטטוטוריות הושלמו, או שלא הוגדרו אבני דרך כלל, עוגני האימפקט והמדיניות מקבלים לכל היותר ציון 2. אי אפשר לייחס תוצאה לכלי שלא הוקם.' },
  { key: 'balancing', label: 'מד איזון לכל עוגן', rule: 'לכל עוגן מד שתופס עיוות (Goodhart), השפעות לוואי, זליגה ופערי הוגנות. עוגן לא מקבל ציון 4 כשמד האיזון שלו באדום.' },
  { key: 'public', label: 'פריזמה ציבורית', rule: 'ברירת המחדל: מקורות תפעוליים. מדד סקר הוא חובה כשהמנגנון נורמטיבי או הרתעתי, כשתוצאת הליבה סמויה, או כשהכלי יוצר הליך מול אזרח — ורק כסדרה חוזרת בוודאות B ומעלה.' },
  { key: 'explain', label: 'כרטיס הסבר', rule: 'כל ציון 0 או 1 מחייב כרטיס של עמוד אחד: ציר ההסבר, שיטת הניתוח, הממצא וההחלטה שנדרשת מההנהלה.' },
];

/** Explanation axes for a red score. */
export const EXPLAIN_AXES = ['גיאוגרפיה', 'תת-אוכלוסייה', 'עוצמת אכיפה', 'תזמון', 'יכולת מוסדית', 'איכות נתונים', 'זליגה', 'זעזוע חיצוני'];
/** Attribution methods. */
export const ATTRIBUTION = ['ITS — סדרת זמן מקוטעת', 'DiD — הפרש בהפרשים', 'Synthetic control', 'RDD', 'Event study ומינון', 'Process tracing / Contribution analysis', 'Capture-recapture'];

export const ANCHOR_SOURCE = 'מסגרת למדידת אפקטיביות של מדיניות ממשלתית: ארבעה עוגנים עם שומרים · יחידת ה-CDO, נובמבר 2026';
