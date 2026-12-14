// Archive of past Arrangements Laws: topic list, keywords used to link a topic to the current booklet, and labels.
// The archive itself (src/archive/arrangements.json) holds public information with a source for every line.

export const ARCHIVE_TOPICS = [
  'דיור ומקרקעין', 'תקשורת', 'אנרגיה ותשתיות', 'תחבורה', 'בריאות', 'חינוך', 'רווחה וביטוח לאומי', 'תעסוקה ושכר',
  'מיסוי', 'פיננסים ובנקאות', 'חקלאות ומזון', 'שלטון מקומי', 'רגולציה ועסקים', 'משפט וממשל', 'סביבה', 'ביטחון', 'תקציב ומשק',
] as const;
export type ArchiveTopic = (typeof ARCHIVE_TOPICS)[number];

/** Words that tie a topic to a decision title in the current booklet (demo data). Prefix match after normalisation. */
export const TOPIC_KEYWORDS: Record<ArchiveTopic, string[]> = {
  'דיור ומקרקעין': ['דיור', 'דירה', 'דירות', 'מקרקעין', 'קרקע', 'תכנון', 'בנייה', 'רשות מקרקעי', 'התחדשות'],
  'תקשורת': ['תקשורת', 'סלולר', 'שידור', 'דואר', 'אינטרנט', 'סיבים'],
  'אנרגיה ותשתיות': ['חשמל', 'אנרגיה', 'גז', 'מים', 'תשתית', 'דלק'],
  'תחבורה': ['תחבורה', 'רכבת', 'כביש', 'נמל', 'תעופה', 'רכב', 'אוטובוס'],
  'בריאות': ['בריאות', 'קופות', 'חולים', 'רפואה', 'תרופות', 'אשפוז'],
  'חינוך': ['חינוך', 'השכלה', 'גנים', 'בתי ספר', 'אוניברסיט', 'מכללות'],
  'רווחה וביטוח לאומי': ['רווחה', 'ביטוח לאומי', 'קצבה', 'קצבאות', 'גמלה', 'נכות', 'אבטלה'],
  'תעסוקה ושכר': ['תעסוקה', 'שכר', 'עובדים', 'עבודה', 'פנסיה', 'גמלאות'],
  'מיסוי': ['מס', 'מיסוי', 'מע"מ', 'מכס', 'בלו', 'ארנונה', 'היטל'],
  'פיננסים ובנקאות': ['בנק', 'אשראי', 'ביטוח', 'שוק ההון', 'פיננס', 'תשלומים'],
  'חקלאות ומזון': ['חקלאות', 'מזון', 'יבוא', 'חלב', 'ביצים', 'מכסות'],
  'שלטון מקומי': ['רשויות מקומיות', 'רשות מקומית', 'עירייה', 'מועצה', 'שלטון מקומי'],
  'רגולציה ועסקים': ['רגולציה', 'רישוי', 'עסקים', 'תחרות', 'הגבלים', 'צרכנות', 'רישיון'],
  'משפט וממשל': ['משפט', 'בתי משפט', 'אכיפה', 'ממשל', 'שירות המדינה', 'דיגיטל'],
  'סביבה': ['סביבה', 'פסולת', 'מחזור', 'זיהום', 'אקלים'],
  'ביטחון': ['ביטחון', 'צבא', 'מילואים', 'משטרה'],
  'תקציב ומשק': ['תקציב', 'גירעון', 'הוצאה', 'התייעלות', 'קיצוץ'],
};

export const CHAPTER_STATUS_TEXT: Record<string, string> = {
  'נחקק': 'נחקק במסגרת החוק',
  'פוצל': 'פוצל להצעת חוק נפרדת',
  'הוסר': 'הוסר מהחוק',
  'לא ידוע': 'הסטטוס לא אומת',
};

// ---- Historical archive (Knesset open data + research brief): kinds of documents and bill status groups ----

export type DocKind = 'law' | 'bill' | 'private' | 'amended' | 'discussion' | 'decision' | 'document' | 'case' | 'research';
export const DOC_KIND: Record<DocKind, { label: string; plural: string }> = {
  law: { label: 'חוק הסדרים', plural: 'חוקי הסדרים' },
  bill: { label: 'הצעה ממשלתית או פרק', plural: 'הצעות ממשלתיות ופרקים' },
  private: { label: 'הצעה פרטית', plural: 'הצעות פרטיות' },
  amended: { label: 'חוק שתוקן', plural: 'חוקים שתוקנו' },
  discussion: { label: 'דיון בוועדה', plural: 'דיונים בוועדות' },
  decision: { label: 'החלטת ממשלה', plural: 'החלטות ממשלה' },
  document: { label: 'מסמך', plural: 'מסמכים' },
  case: { label: 'פסיקה', plural: 'פסיקה' },
  research: { label: 'תקציר מחקר', plural: 'תקצירי מחקר' },
};

export type BillBucket = 'enacted' | 'merged' | 'split' | 'stopped' | 'proposed' | 'other';
/** Groups of the last status the Knesset recorded for a bill. The raw status is always shown next to the group. */
export const BILL_BUCKET: Record<BillBucket, string> = {
  enacted: 'התקבלה בקריאה שלישית',
  merged: 'מוזגה להצעה אחרת',
  split: 'בפיצול',
  stopped: 'נעצרה או הוסרה',
  proposed: 'הונחה לדיון מוקדם',
  other: 'סטטוס אחר',
};

export const TIER_TONE: Record<string, string> = { A1: 'tone-done', A2: 'tone-done', A3: 'tone-done', A4: 'tone-done', B1: 'tone-info', B2: 'tone-info', C1: 'tone-idle', C2: 'tone-idle', D1: 'tone-late', E1: 'tone-late' };
export const SOURCE_STATUS: Record<string, string> = { collected: 'נאסף למאגר', linked: 'מקושר מכל פריט', partial: 'נאסף חלקית', planned: 'לאיסוף בהמשך' };

export const ARCHIVE_EXAMPLES = ['נמלים', 'ארנונה', 'ביטוח לאומי', '"רשות מקרקעי ישראל"', 'בנק* -ערבות', 'כותרת:חשמל', 'רכבת או מטרו'];
