// The CDO measurement concept (יחידת ה-CDO, משרד המשפטים, 2026 · כרטיס מדידה v5.1) as configuration.
import type { IndicatorType, LegislationType } from '../core/types';

export const ACTIVITY_TYPES: Record<LegislationType, { label: string; note: string }> = {
  primary: { label: 'חוק ראשי', note: 'מטרות רחבות, אופק ארוך, קשה לייחוס' },
  amendment: { label: 'תיקון חקיקה', note: 'שינוי ממוקד, ערך בסיס ברור יותר' },
  temporary: { label: 'הוראת שעה', note: 'ציר הזמן הקריטי הוא מועד הפקיעה' },
  regulations: { label: 'תקנות', note: 'מדידת ציות מובנית, אכיפה ישירה' },
  gov_decision: { label: 'החלטת ממשלה', note: 'תקציב מוגדר, מטרות כמותיות' },
  national_program: { label: 'תוכנית לאומית', note: 'חוצה-משרדים, מרובת מנגנונים' },
};

export const INDICATOR_TYPES: Record<IndicatorType, { label: string; en: string; axis: 'tool' | 'goal' | 'efficiency'; question: string }> = {
  input: { label: 'תשומה', en: 'Input', axis: 'tool', question: 'האם הוקצו המשאבים?' },
  process: { label: 'תהליך', en: 'Process', axis: 'tool', question: 'האם הפעילות מתבצעת כמתוכנן?' },
  output: { label: 'תפוקה', en: 'Output', axis: 'tool', question: 'מה הופק בפועל?' },
  outcome: { label: 'תוצאה', en: 'Outcome', axis: 'goal', question: 'האם השתנה המצב או ההתנהגות?' },
  impact: { label: 'השפעה', en: 'Impact', axis: 'goal', question: 'האם תרם למטרה החברתית הרחבה?' },
  efficiency: { label: 'יעילות', en: 'Efficiency', axis: 'efficiency', question: 'מה העלות לתוצאה?' },
};

/** Part A — identification fields (13). */
export const IDENTIFICATION_FIELDS: { key: string; label: string; hint?: string }[] = [
  { key: 'title', label: 'כותרת', hint: 'שם מלא של החוק, התקנה או ההחלטה' },
  { key: 'identifier', label: 'מזהה', hint: 'ספר החוקים / קובץ תקנות / מספר החלטה' },
  { key: 'merged', label: 'הצעות שמוזגו' },
  { key: 'ministry', label: 'משרד אחראי' },
  { key: 'partners', label: 'משרדים משתתפים' },
  { key: 'adopted', label: 'תאריך אימוץ' },
  { key: 'gazette', label: 'פרסום ברשומות' },
  { key: 'commencement', label: 'תחילה', hint: 'ייתכן עיכוב מכוון' },
  { key: 'temporary', label: 'הוראת שעה', hint: 'משך, אפשרויות הארכה, מי מאריך ובאילו תנאים' },
  { key: 'committee', label: 'ועדה מטפלת' },
  { key: 'cofog', label: 'סיווג COFOG' },
  { key: 'related', label: 'חוקים שתוקנו או קשורים' },
  { key: 'population', label: 'אוכלוסיית יעד', hint: 'מי מושפע ישירות ועקיפות, גודל ומאפיינים' },
];

/** Part D — proportionality classification (six criteria; 3+ "deep" = deep, after the Swiss model). */
export const PROPORTIONALITY: { key: string; label: string; light: string; medium: string; deep: string }[] = [
  { key: 'scale', label: 'גודל השפעה', light: 'מקומי, פחות מ-50 מ׳ ₪', medium: 'ארצי, 50–500 מ׳ ₪', deep: 'ארצי, מעל 500 מ׳ ₪' },
  { key: 'population', label: 'אוכלוסיות', light: 'כלליות', medium: 'מוגדרות', deep: 'פגיעות או מוגנות' },
  { key: 'temporary', label: 'הוראת שעה', light: 'לא', medium: 'לא', deep: 'כן — מחייבת הערכה' },
  { key: 'ministries', label: 'חוצה-משרדים', light: 'משרד אחד', medium: '2–3 משרדים', deep: '4 משרדים ומעלה' },
  { key: 'novelty', label: 'חדשנות', light: 'מנגנון קיים', medium: 'שינוי בקיים', deep: 'מנגנון חדש' },
  { key: 'risk', label: 'רמת סיכון', light: 'נמוכה', medium: 'בינונית', deep: 'גבוהה' },
];
export const PROPORTIONALITY_LABEL = { light: 'קל', medium: 'בינוני', deep: 'מעמיק' } as const;

/** Counterfactual strategies (part E). */
export const COUNTERFACTUAL: Record<string, { label: string; when: string }> = {
  ITS: { label: 'סדרת זמן קטועה (ITS)', when: 'יש סדרת נתונים ארוכה לפני ואחרי, והחוק חל על כולם בבת אחת' },
  DiD: { label: 'הפרש בהפרשים (DiD)', when: 'יש קבוצה דומה שהחוק לא חל עליה (אזור, מגזר או מועד תחילה מדורג)' },
  SCM: { label: 'בקרה סינתטית (SCM)', when: 'מעט יחידות מושפעות (רשויות, מחוזות) ואין קבוצת השוואה טבעית' },
  Matching: { label: 'התאמה (Matching)', when: 'יש נתונים ברמת הפרט ובחירה עצמית בהשתתפות' },
};

/** Universal indicators — relevant to most laws (section 11 of the card). */
export interface IndicatorTemplate {
  key: string; name: string; type: IndicatorType; definition: string; unit: string; formula: string;
  data_source: string; collection: string; higher_is_better: boolean; limitations: string; balancing: string; goodhart: string;
  domains?: string[];
}
export const UNIVERSAL_INDICATORS: IndicatorTemplate[] = [
  { key: 'staff', name: 'גיוס והכשרת כוח אדם ליישום', type: 'input', definition: 'מספר התקנים שאוישו והוכשרו ליישום החוק מתוך התקנים שאושרו', unit: '%', formula: 'תקנים מאוישים ומוכשרים ÷ תקנים מאושרים', data_source: 'מערכת משאבי אנוש של המשרד המוביל', collection: 'מנהלי', higher_is_better: true, limitations: 'אינו מעיד על איכות ההכשרה או על שימור כוח האדם', balancing: 'שיעור עזיבה בשנה הראשונה', goodhart: 'איוש מהיר בכוח אדם לא מתאים' },
  { key: 'procedures', name: 'גיבוש נהלים ותיאום בין-משרדי', type: 'process', definition: 'שיעור הנהלים, התקנות ונוהלי התיאום שנדרשו לפי החוק ופורסמו במועד', unit: '%', formula: 'נהלים שפורסמו במועד ÷ נהלים נדרשים', data_source: 'רשומות / אתר המשרד המוביל', collection: 'מנהלי', higher_is_better: true, limitations: 'מודד פרסום, לא יישום בשטח', balancing: 'מספר פניות הבהרה מהשטח', goodhart: 'פרסום נהלים כלליים מדי כדי לעמוד במועד' },
  { key: 'awareness', name: 'שיעור יידוע', type: 'output', definition: 'שיעור אוכלוסיית היעד שקיבלה הודעה ישירה על הזכות או החובה', unit: '%', formula: 'נמענים שקיבלו הודעה ÷ אוכלוסיית היעד', data_source: 'מערכת הדיוור / מערכת הפניות של הגוף המיישם', collection: 'אוטומטי', higher_is_better: true, limitations: 'קבלת הודעה אינה הבנה; אינו כולל מי שאינו רשום', balancing: 'שיעור פניות חוזרות בשל אי-הבנה', goodhart: 'דיוור המוני שאינו מגיע לאוכלוסיות הפגיעות' },
  { key: 'uptake', name: 'שיעור מימוש זכאות או פניות', type: 'output', definition: 'שיעור הזכאים שפנו או השתמשו בשירות מתוך אוכלוסיית היעד', unit: '%', formula: 'פונים ÷ זכאים', data_source: 'מערכת הפניות של הגוף המיישם', collection: 'אוטומטי', higher_is_better: true, limitations: 'אוכלוסיית הזכאים מוערכת; חסם ידיעה מול חסם בחירה', balancing: 'פערי מימוש בין קבוצות אוכלוסייה', goodhart: 'הרחבת הגדרת "פנייה" כדי להגדיל את המונה' },
  { key: 'time_to_service', name: 'זמן למתן שירות (חציון)', type: 'process', definition: 'חציון הימים מפנייה ועד מתן השירות או ההחלטה', unit: 'ימים', formula: 'מדיאנה(תאריך שירות − תאריך פנייה)', data_source: 'מערכת ניהול התיקים של הגוף המיישם', collection: 'אוטומטי', higher_is_better: false, limitations: 'חציון מסתיר זנב ארוך של תיקים מורכבים', balancing: 'אחוזון 90 של זמן הטיפול; שיעור ערעורים', goodhart: 'סגירת תיקים מהירה ללא טיפול מהותי' },
  { key: 'realization', name: 'שיעור מימוש זכויות בפועל', type: 'outcome', definition: 'שיעור הפונים שהפעולה המצופה אכן בוצעה עבורם (זכות מומשה, חובה קוימה)', unit: '%', formula: 'פונים שמימשו ÷ פונים', data_source: 'מערכת ניהול התיקים + נתוני תשלום/ביצוע', collection: 'משולב', higher_is_better: true, limitations: 'אינו מודד את איכות התוצאה עבור הפרט', balancing: 'שביעות רצון / תלונות', goodhart: 'מימוש חלקי שנרשם כמלא' },
  { key: 'compliance', name: 'שיעור ציות', type: 'outcome', definition: 'שיעור הגופים המפוקחים שנמצאו עומדים בדרישות החוק בביקורת', unit: '%', formula: 'גופים עומדים בדרישות ÷ גופים שנבדקו', data_source: 'מערכת הפיקוח והאכיפה', collection: 'מנהלי', higher_is_better: true, limitations: 'מדגם הביקורות אינו אקראי בהכרח', balancing: 'מספר ביקורות לשנה (כיסוי)', goodhart: 'ביקורות מכוונות לגופים שידוע שהם עומדים בדרישות' },
  { key: 'gaps', name: 'פערי נגישות בין קבוצות', type: 'impact', definition: 'הפער בשיעור המימוש בין הקבוצה המוחלשת לממוצע הארצי', unit: 'נק׳ אחוז', formula: 'שיעור ממוצע − שיעור בקבוצה המוחלשת', data_source: 'מערכת הפניות + למ"ס (פילוח)', collection: 'משולב', higher_is_better: false, limitations: 'תלוי באיכות הפילוח והשיוך לקבוצה', balancing: 'שיעור המימוש הכולל', goodhart: 'צמצום פער על ידי ירידה בממוצע' },
  { key: 'dropout', name: 'שיעור נשירה או אי-ציות', type: 'impact', definition: 'השוואת שיעור התופעה בין מקבלי השירות ללא-מקבלים', unit: '%', formula: 'שיעור בקבוצת הטיפול − שיעור בקבוצת ההשוואה', data_source: 'שילוב מאגרים מנהליים (בכפוף לאישור)', collection: 'משולב', higher_is_better: false, limitations: 'בחירה עצמית — דורש שיטת השוואה (DiD / Matching)', balancing: 'גודל קבוצת ההשוואה', goodhart: 'בחירת קבוצת השוואה נוחה' },
  { key: 'cost_per_case', name: 'עלות לתיק או למקרה', type: 'efficiency', definition: 'עלות היישום הכוללת לחלק במספר התיקים שטופלו', unit: '₪', formula: 'עלות כוללת ÷ תיקים שטופלו', data_source: 'מערכת התקציב (מרכבה) + מערכת התיקים', collection: 'מנהלי', higher_is_better: false, limitations: 'אינו משקף מורכבות תיק או איכות טיפול', balancing: 'שיעור מימוש זכויות בפועל', goodhart: 'העדפת תיקים פשוטים' },
  { key: 'price_index', name: 'מדד מחירים בענף', type: 'outcome', definition: 'מדד המחירים לצרכן של סל המוצרים או השירותים שהחוק מכוון אליו', unit: 'נקודות מדד', formula: 'מדד הסל ביחס לבסיס = 100', data_source: 'הלשכה המרכזית לסטטיסטיקה — מדד המחירים לצרכן', collection: 'אוטומטי', higher_is_better: false, limitations: 'מושפע מגורמי מאקרו (שער חליפין, חומרי גלם)', balancing: 'איכות ומגוון המוצרים', goodhart: 'הורדת מחיר על חשבון איכות', domains: ['תחרות', 'צרכנות'] },
  { key: 'competitors', name: 'מספר מתחרים פעילים', type: 'output', definition: 'מספר הספקים או היבואנים הפעילים בשוק הרלוונטי', unit: 'גופים', formula: 'ספירת גופים עם פעילות בשנה', data_source: 'רשות המסים (מכס) / רשות התחרות', collection: 'מנהלי', higher_is_better: true, limitations: 'אינו מודד נתח שוק; גופים קטנים עשויים להיות לא משמעותיים', balancing: 'מדד ריכוזיות (HHI)', goodhart: 'רישום גופים קש', domains: ['תחרות'] },
  { key: 'enforcement', name: 'היקף אכיפה', type: 'output', definition: 'מספר הליכי אכיפה (קנסות, כתבי אישום, התראות) שננקטו לפי החוק', unit: 'הליכים', formula: 'ספירת הליכים בשנה', data_source: 'מערכת האכיפה / פרקליטות', collection: 'מנהלי', higher_is_better: true, limitations: 'עלייה עשויה לשקף יותר עבירות ולא יותר אכיפה', balancing: 'שיעור הישנות עבירה', goodhart: 'הליכים קלים כדי להגדיל ספירה', domains: ['פלילי', 'אכיפה'] },
];

/** Proxy values for social value (part G). Marked as assumptions. */
export const PROXY_VALUES = [
  { label: 'מניעת יום מעצר שלא לצורך', value: '₪600 ליום' },
  { label: 'ייצוג משפטי שנחסך', value: '₪3,500–8,000 לתיק' },
  { label: 'מניעת אירוע אלימות', value: '₪15,000–40,000 לאירוע' },
  { label: 'שעת ניווט בירוקרטי שנחסכה', value: '₪55 לשעה' },
  { label: 'מניעת יום אשפוז', value: '₪4,500 ליום' },
];

export const CDO_SIGNATURE = {
  unit: 'יחידת ה-CDO — מדידה, אנליזה מתקדמת, ניהול מבוסס נתונים ובינה מלאכותית',
  author: 'ד״ר אריאל נבו | מנהל הנתונים הראשי (CDO) | משרד המשפטים',
  concept: 'תפיסת מדידה למדידת אפקטיביות פעילות ממשלתית (יחידת ה-CDO, 2026) · כרטיס מדידה v5.1',
};

/** "Golden number": at most 10 indicators per item/topic, of which at most 5 are core. Enforced in validation. */
export const INDICATOR_LIMITS = { total: 10, core: 5 } as const;
