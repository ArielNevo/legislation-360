// AI Gateway — demo engine. Deterministic, offline, rule-based: no model is called and nothing leaves the browser.
// Every output is a *suggestion* (ai_suggestions table) that a person approves or rejects; nothing is written directly.
// In the pilot/production runtimes the same interface can front a real model, behind the same approval queue.
import type { AISuggestion, Indicator, LegislativeItem, Person, Tables } from './types';
import { UNIVERSAL_INDICATORS, type IndicatorTemplate } from '../config/measurement';
import { addDays } from './rules';
import { readJSON, writeJSON } from './storage';
import { AI_DEFAULT_ENABLED } from '../config/settings';

export const ENGINE = 'rules-v1 (offline, deterministic)';
const KILL_KEY = 'l360.ai.enabled';
export const aiEnabled = () => readJSON<boolean>(KILL_KEY, AI_DEFAULT_ENABLED);
export const setAiEnabled = (on: boolean) => writeJSON(KILL_KEY, on);

export type Draft = Pick<AISuggestion, 'kind' | 'item_id' | 'payload' | 'rationale' | 'engine'>;

const HEB_DAYS: Record<string, number> = { 'מחר': 1, 'מחרתיים': 2, 'השבוע': 5, 'שבוע הבא': 7, 'בשבוע הבא': 7, 'עד סוף החודש': 20 };
const DATE_RE = /(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/;

/** Meeting notes → task proposals. One line = one candidate; lines with an action verb become tasks. */
export function tasksFromNotes(text: string, item: LegislativeItem, people: Person[], today: string): Draft[] {
  const verbs = /(יעדכנו|יעדכן|תעדכן|יבדוק|תבדוק|יבדקו|ישלח|תשלח|ישלחו|יכין|תכין|יכינו|להשלים|לבדוק|לשלוח|להכין|לתאם|יתאם|תתאם)/;
  const out: Draft[] = [];
  for (const raw of text.split(/\n|•|;/)) {
    const line = raw.trim().replace(/^[-*\d.)\s]+/, '');
    if (line.length < 6 || !verbs.test(line)) continue;
    let due = addDays(today, 7);
    const m = line.match(DATE_RE);
    if (m) {
      const y = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : today.slice(0, 4);
      due = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    } else for (const [k, d] of Object.entries(HEB_DAYS)) if (line.includes(k)) due = addDays(today, d);
    const owner = people.find((p) => line.includes(p.name.split(' ')[0]) && line.includes(p.name.split(' ')[1] ?? ''))
      ?? people.find((p) => p.id === item.lead_referent_id);
    out.push({
      kind: 'task_from_note', item_id: item.id, engine: ENGINE,
      payload: { title: line.slice(0, 120), owner_id: owner?.id, due },
      rationale: `שורה עם פועל פעולה ("${line.match(verbs)![0]}")${m ? ', תאריך מפורש' : ', מועד ברירת מחדל: שבוע'}; אחראי: ${owner ? owner.name : 'לא זוהה — יש לבחור'}.`,
    });
  }
  return out;
}

/** Column synonyms for imports (Excel headers → fields). */
export const COLUMN_SYNONYMS: Record<string, string[]> = {
  title: ['נושא', 'כותרת', 'שם הפרק', 'שם הנושא', 'פרק'],
  decision_number: ['מס החלטה', 'מספר החלטה', 'החלטה', "מס' החלטה"],
  lead_referent: ['רפרנט', 'רפרנט מוביל', 'אחראי', 'גורם מטפל'],
  drafter: ['מבנה', 'מבנה/ת', 'הבניה'],
  coordination_status: ['סטטוס תיאום', 'תיאום', 'מצב תיאום'],
  pages_total: ['עמודים', 'היקף', 'מס עמודים', 'סה"כ עמודים'],
  pages_done: ['עמודים שהובנו', 'הובנו', 'הושלמו'],
  committee_date: ['תאריך ועדת שרים', 'ועדת שרים', 'ועד"ש', 'מועד ועד"ש'],
  amended_laws: ['חוק מתוקן', 'חוקים מתוקנים', 'החוק'],
  notes: ['הערות', 'הערה', 'סטטוס'],
};
const norm = (s: string) => s.replace(/["'׳״]/g, '').replace(/\s+/g, ' ').trim();

export function mapColumns(headers: string[]): { header: string; field?: string; confidence: 'high' | 'low' | 'none' }[] {
  return headers.map((h) => {
    const n = norm(h);
    for (const [field, syns] of Object.entries(COLUMN_SYNONYMS)) {
      if (syns.some((s) => norm(s) === n)) return { header: h, field, confidence: 'high' as const };
    }
    for (const [field, syns] of Object.entries(COLUMN_SYNONYMS)) {
      if (syns.some((s) => n.includes(norm(s)) || norm(s).includes(n))) return { header: h, field, confidence: 'low' as const };
    }
    return { header: h, confidence: 'none' as const };
  });
}

const DOMAIN_WORDS: Record<string, string[]> = {
  'תחרות': ['תחרות', 'ייבוא', 'יבוא', 'שוק', 'מחיר', 'ריכוזיות'],
  'צרכנות': ['צרכן', 'מחיר', 'יוקר'],
  'אכיפה': ['אכיפה', 'קנס', 'עבירה', 'פלילי'],
  'פלילי': ['פלילי', 'עבירה', 'כתב אישום'],
};

/** Indicator proposals for an item: universal set, plus domain templates that match its title. Ordered tool → goal. */
export function proposeIndicators(item: Pick<LegislativeItem, 'title' | 'id'>, existing: Pick<Indicator, 'name'>[] = []): Draft[] {
  const hits = Object.entries(DOMAIN_WORDS).filter(([, ws]) => ws.some((w) => String(item.title ?? '').includes(w))).map(([d]) => d);
  const pick = (tpl: IndicatorTemplate) => !tpl.domains || tpl.domains.some((d) => hits.includes(d));
  const order = ['input', 'process', 'output', 'outcome', 'impact', 'efficiency'];
  return UNIVERSAL_INDICATORS.filter(pick)
    .filter((tpl) => !existing.some((e) => e.name === tpl.name))
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type))
    .map((tpl) => ({
      kind: 'indicator_proposal' as const, item_id: item.id, engine: ENGINE, payload: { template: tpl.key },
      rationale: tpl.domains ? `תבנית תחום (${tpl.domains.join(', ')}) — הכותרת מכילה מילת מפתח מהתחום.` : 'מדד אוניברסלי — רלוונטי לרוב החוקים.',
    }));
}

/** Persist drafts as pending suggestions through the repository (audited, permission-checked). */
export function queue(repo: { create: (t: 'ai_suggestions', d: Omit<AISuggestion, 'id' | 'version' | 'created_at' | 'updated_at'>, a: Person) => unknown }, drafts: Draft[], actor: Person) {
  if (!aiEnabled()) return 0;
  drafts.forEach((d) => repo.create('ai_suggestions', { ...d, status: 'pending' }, actor));
  return drafts.length;
}

export const pendingSuggestions = (t: Pick<Tables, 'ai_suggestions'>) => t.ai_suggestions.filter((s) => !s.deleted_at && s.status === 'pending');
