// Import into a staging area. Nothing reaches the tables until a person approves each row.
// Rule 5: every imported value keeps its original text and source; suspicious values are flagged, never "fixed".
import type { LegislativeItem, Origin, Person } from './types';
import { mapColumns } from './ai';

export interface StagedRow {
  row: number;
  values: Record<string, string>;
  parsed: Partial<Record<string, unknown>>;
  origin: Record<string, Origin>;
  issues: { field: string; kind: 'suspicious_date' | 'date_as_text' | 'partial_name' | 'duplicate' | 'unmapped' | 'formula' | 'colour'; note: string }[];
  match?: string; // existing item id
  action: 'pending' | 'approved' | 'rejected';
}

/** Parse CSV or TSV (Excel paste). Handles quoted fields. */
export function parseDelimited(text: string): string[][] {
  const delim = text.includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let cur: string[] = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c;
    } else if (c === '"' && f === '') q = true;
    else if (c === delim) { cur.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; cur.push(f); rows.push(cur); cur = []; f = ''; }
    else f += c;
  }
  if (f || cur.length) { cur.push(f); rows.push(cur); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** Parse a date written as dd.mm.yyyy / dd/mm/yy / yyyy-mm-dd. Returns ISO or undefined. */
export function parseDate(s: string): string | undefined {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return realDate(t);
  m = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/);
  if (!m) return undefined;
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  const iso = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return realDate(iso);
}
/** Impossible dates (31.02) are not "fixed" into another day: they are rejected and the row is flagged. */
const realDate = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : undefined; };

export function stage(text: string, fileName: string, batch: string, ctx: { items: LegislativeItem[]; people: Person[]; cycleYears: number[] }): { mapping: ReturnType<typeof mapColumns>; rows: StagedRow[] } {
  const [header, ...body] = parseDelimited(text);
  const mapping = mapColumns(header);
  const seen = new Map<string, number>();
  const rows = body.map((cells, i): StagedRow => {
    const values: Record<string, string> = {};
    const parsed: Record<string, unknown> = {};
    const origin: Record<string, Origin> = {};
    const issues: StagedRow['issues'] = [];
    mapping.forEach((m, c) => {
      const raw = (cells[c] ?? '').trim();
      if (!m.field) { if (raw) issues.push({ field: m.header, kind: 'unmapped', note: `העמודה "${m.header}" לא מופתה` }); return; }
      values[m.field] = raw;
      origin[m.field] = { original: raw, source: `${fileName}, שורה ${i + 2}, עמודה "${m.header}"`, batch };
      if (raw.startsWith('=')) issues.push({ field: m.field, kind: 'formula', note: `נוסחה במקום ערך (${raw.slice(0, 30)}) — טווח קבוע עלול להחמיץ שורות חדשות` });
      if (/^(אדום|צהוב|ירוק)$/.test(raw)) issues.push({ field: m.field, kind: 'colour', note: 'צבע ללא מקרא — יש לפרש סטטוס במילים' });
      if (m.field === 'committee_date' && raw) {
        const iso = parseDate(raw);
        if (!iso) issues.push({ field: m.field, kind: 'date_as_text', note: `תאריך כטקסט ("${raw}") — נשמר כמקור, לא הומר` });
        else {
          parsed[m.field] = iso;
          const y = Number(iso.slice(0, 4));
          if (!ctx.cycleYears.includes(y) && !ctx.cycleYears.includes(y + 1)) {
            issues.push({ field: m.field, kind: 'suspicious_date', note: `שנה ${y} אינה תואמת את המחזור — סומן כחשוד, לא תוקן` });
            origin[m.field].suspicious = `שנה ${y}`;
          }
        }
      } else if ((m.field === 'pages_total' || m.field === 'pages_done') && raw) {
        const n = Number(raw.replace(/[^\d.]/g, ''));
        if (Number.isFinite(n) && raw.replace(/[^\d.]/g, '')) parsed[m.field] = n;
      } else if ((m.field === 'lead_referent' || m.field === 'drafter') && raw) {
        const exact = ctx.people.find((p) => p.name === raw);
        if (exact) parsed[m.field] = exact.id;
        else {
          const cands = ctx.people.filter((p) => p.name.split(' ').some((w) => w === raw) || p.name.includes(raw));
          issues.push({ field: m.field, kind: 'partial_name', note: cands.length ? `שם חלקי "${raw}" — ${cands.length} מועמדים: ${cands.slice(0, 3).map((p) => p.name).join(', ')}` : `שם "${raw}" לא נמצא ברשימת האנשים` });
        }
      } else if (raw) parsed[m.field] = raw;
    });
    const key = (values.title ?? '').replace(/\s+/g, ' ');
    if (key) {
      if (seen.has(key)) issues.push({ field: 'title', kind: 'duplicate', note: `כפילות של שורה ${seen.get(key)! + 2} בקובץ` });
      else seen.set(key, i);
    }
    const match = ctx.items.find((it) => it.title === key)?.id;
    return { row: i + 2, values, parsed, origin, issues, match, action: 'pending' };
  });
  return { mapping, rows };
}

/** A built-in legacy spreadsheet sample (fictional) with typical faults planted on purpose. */
export const LEGACY_SAMPLE = [
  ['נושא', "מס' החלטה", 'רפרנט', 'ועד"ש', 'עמודים', 'סטטוס', 'הערות'].join('\t'),
  ['רפורמה בייבוא מוצרי חלב', '1', 'נועה אלמוג', '15.12.2025', '24', 'ירוק', 'ממתינים לאוצר'].join('\t'),
  ['קיצור הליכי רישוי עסקים', '4', 'יואב', '15.12.26', '18', 'צהוב', ''].join('\t'),
  ['תחרות בשוק התחבורה הציבורית', '5', 'מאיה', 'אמצע דצמבר', '=SUM(E2:E4)', 'אדום', 'מחלוקת עם משרד התחבורה'].join('\t'),
  ['קיצור הליכי רישוי עסקים', '4', 'יואב', '15.12.26', '18', 'צהוב', 'שורה כפולה'].join('\t'),
  ['נושא חדש: הסדרת קורקינטים (דמה)', '', 'רוני', '29/12/2026', '9', '', ''].join('\t'),
].join('\n');
