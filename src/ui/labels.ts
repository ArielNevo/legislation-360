// Fixed Hebrew UI terms (glossary). Status is always shown as a word, never by colour alone.
export const POLICY: Record<string, string> = { draft: 'טיוטה', approved: 'מאושרת', changed: 'שונתה', dropped: 'ירדה' };
export const COORD: Record<string, string> = { not_started: 'טרם החל', in_progress: 'בתיאום', dispute: 'במחלוקת', agreed: 'מתואם' };
export const DRAFT: Record<string, string> = { not_assigned: 'לא שויך', assigned: 'שויך', drafting: 'בהבניה', review: 'בבקרה', done: 'הושלם' };
export const LEG_TYPE: Record<string, string> = { primary: 'חוק ראשי', amendment: 'תיקון', temporary: 'הוראת שעה', regulations: 'תקנות' };
export const CR_STATUS: Record<string, string> = { pending: 'ממתין', agreed: 'מסכים', objects: 'מתנגד', no_response: 'לא הגיב' };
export const CR_ROLE: Record<string, string> = { approver: 'מאשר', consulted: 'מתייעץ', informed: 'מקבל עדכון' };
export const TASK_STATUS: Record<string, string> = { open: 'פתוחה', done: 'בוצעה', blocked: 'חסומה' };
export const IND_TYPE: Record<string, string> = { input: 'תשומה', process: 'תהליך', output: 'תפוקה', outcome: 'תוצאה', impact: 'השפעה', efficiency: 'יעילות' };
export const CONCLUSION: Record<string, string> = { achieved: 'הושג', partial: 'הושג חלקית', not_achieved: 'לא הושג', undetermined: 'לא ניתן לקבוע' };
export const MISSING: Record<string, string> = { unknown: 'לא ידוע', not_relevant: 'לא רלוונטי', not_done: 'טרם בוצע' };

/** tone → css class; always paired with a word */
export const tone = (s: string): 'ok' | 'warn' | 'bad' | 'neutral' =>
  ['approved', 'agreed', 'done', 'achieved', 'works'].includes(s) ? 'ok'
    : ['dispute', 'returned', 'objects', 'blocked', 'not_achieved', 'logic_problem', 'implementation_problem', 'no_response'].includes(s) ? 'bad'
    : ['submitted', 'in_progress', 'drafting', 'review', 'pending', 'partial', 'other_cause'].includes(s) ? 'warn' : 'neutral';

export const fmtDate = (d?: string) => (d ? d.split('-').reverse().join('.') : '—');
