// Archive of past Arrangements Laws: Hebrew-tolerant search and topic insights. Pure functions, unit-tested.
// Nothing here writes new text: insights are counts and lists computed from the sourced archive.
import { TOPIC_KEYWORDS, type ArchiveTopic } from '../config/archive';

export interface ArchiveSource { title: string; url: string }
export interface ArchiveLaw {
  id: string; budget_years: string; official_title: string; short_title: string; enacted?: string; government?: string;
  size?: { sections?: number | null; pages?: number | null; chapters?: number | null; note?: string };
  highlights: string[]; split_out?: string; sources: ArchiveSource[]; verified?: boolean; note?: string;
}
export interface ArchiveChapter { law_id: string; title: string; topic: ArchiveTopic; ministry?: string; summary: string; status?: string; source_url?: string }
export interface ArchiveEvent { date: string; event: string; source_url?: string }
export interface ArchiveStudy { title: string; org: string; year: number | null; year_note?: string; url: string; findings: string[] }
export interface ArchiveFact { text: string; source_url?: string; verified?: boolean }
export interface Archive { generated: string; laws: ArchiveLaw[]; chapters: ArchiveChapter[]; timeline: ArchiveEvent[]; studies: ArchiveStudy[]; facts: ArchiveFact[] }

/** First year of a law's budget years, for ordering ("2021–2022" → 2021). */
export const lawYear = (l: Pick<ArchiveLaw, 'budget_years' | 'enacted'>) => Number((l.budget_years.match(/\d{4}/) ?? l.enacted?.match(/\d{4}/) ?? ['0'])[0]);
export const byYear = (laws: ArchiveLaw[]) => [...laws].sort((a, b) => lawYear(a) - lawYear(b));

const FINALS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
/** Lower-case, no niqqud or punctuation, final letters folded. */
export const norm = (s: string) => s.replace(/[֑-ׇ]/g, '').replace(/[ךםןףץ]/g, (c) => FINALS[c]).replace(/["'״׳]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').toLowerCase().replace(/\s+/g, ' ').trim();

const PREFIXES = ['וה', 'שה', 'בה', 'לה', 'מה', 'כש', 'ו', 'ה', 'ב', 'ל', 'מ', 'ש', 'כ'];
/** Forms of a query word: the word itself and the word without a one- or two-letter Hebrew prefix. */
export function forms(w: string): string[] {
  const out = new Set([w]);
  for (const p of PREFIXES) if (w.startsWith(p) && w.length - p.length >= 3) out.add(w.slice(p.length));
  return [...out];
}

const SUFFIXES = ['ימ', 'ות', 'יות', 'ה', 'ת'];
/** The query word without a common plural or feminine ending, so "נמלים" also finds "נמל". */
const stems = (w: string) => { const out = new Set([w]); for (const x of SUFFIXES) if (w.endsWith(x) && w.length - x.length >= 3) out.add(w.slice(0, -x.length)); return [...out]; };

/** Does the text contain the word, allowing a prefix before it and any ending after it? */
export function hasWord(textNorm: string, word: string): boolean {
  const words = textNorm.split(' ');
  const fs = forms(norm(word)).flatMap(stems);
  return words.some((t) => fs.some((f) => t.startsWith(f) || forms(t).some((tf) => tf.startsWith(f))));
}

export interface Hit { chapter: ArchiveChapter; law?: ArchiveLaw; score: number }

/** All query words must appear (AND). A quoted phrase must appear as is. Title matches weigh more. */
export function searchChapters(a: Archive, query: string, opts: { topic?: string; from?: number; to?: number } = {}): Hit[] {
  const phrases = [...query.matchAll(/"([^"]+)"/g)].map((m) => norm(m[1]));
  const words = norm(query.replace(/"[^"]+"/g, ' ')).split(' ').filter((w) => w.length >= 2);
  const laws = new Map(a.laws.map((l) => [l.id, l]));
  const out: Hit[] = [];
  for (const c of a.chapters) {
    const law = laws.get(c.law_id);
    if (opts.topic && c.topic !== opts.topic) continue;
    const y = law ? lawYear(law) : 0;
    if (opts.from && y < opts.from) continue;
    if (opts.to && y > opts.to) continue;
    const title = norm(c.title), body = norm(`${c.summary} ${c.ministry ?? ''} ${c.topic}`);
    const all = `${title} ${body}`;
    if (!phrases.every((p) => all.includes(p))) continue;
    if (!words.every((w) => hasWord(all, w))) continue;
    const score = words.reduce((s, w) => s + (hasWord(title, w) ? 3 : 1), 0) + phrases.length * 3;
    out.push({ chapter: c, law, score });
  }
  return out.sort((x, y) => y.score - x.score || (y.law ? lawYear(y.law) : 0) - (x.law ? lawYear(x.law) : 0));
}

/** Laws whose title, highlights or split-out note match every query word (the chapter list is not complete). */
export function searchLaws(a: Archive, query: string, opts: { from?: number; to?: number } = {}): ArchiveLaw[] {
  const phrases = [...query.matchAll(/"([^"]+)"/g)].map((m) => norm(m[1]));
  const words = norm(query.replace(/"[^"]+"/g, ' ')).split(' ').filter((w) => w.length >= 2);
  if (!words.length && !phrases.length) return [];
  return byYear(a.laws).reverse().filter((l) => {
    const y = lawYear(l);
    if ((opts.from && y < opts.from) || (opts.to && y > opts.to)) return false;
    const t = norm(`${l.short_title} ${l.official_title} ${l.highlights.join(' ')} ${l.split_out ?? ''}`);
    return phrases.every((p) => t.includes(p)) && words.every((w) => hasWord(t, w));
  });
}

/** A quick, extractive summary of a result set: how many chapters, in how many laws, over which years, which topics lead. */
export function summarize(hits: Hit[]) {
  const years = hits.map((h) => (h.law ? lawYear(h.law) : 0)).filter(Boolean);
  const laws = new Set(hits.map((h) => h.chapter.law_id));
  const topics = countBy(hits.map((h) => h.chapter.topic));
  return { chapters: hits.length, laws: laws.size, first: years.length ? Math.min(...years) : undefined, last: years.length ? Math.max(...years) : undefined, topics };
}

export const countBy = <T extends string>(xs: T[]) => {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

/** Everything the topic view shows: per-law counts in time order, ministries, split-outs, related studies and facts. */
export function topicInsight(a: Archive, topic: ArchiveTopic) {
  const chapters = a.chapters.filter((c) => c.topic === topic);
  const ordered = byYear(a.laws);
  const perLaw = ordered.map((l) => ({ law: l, n: chapters.filter((c) => c.law_id === l.id).length }));
  const present = perLaw.filter((x) => x.n > 0);
  const kw = TOPIC_KEYWORDS[topic].map(norm);
  const mentions = (s: string) => { const t = norm(s); return kw.some((k) => t.includes(k)); };
  const split = chapters.filter((c) => c.status === 'פוצל' || c.status === 'הוסר').length;
  return {
    chapters, perLaw, lawsWith: present.length, lawsAll: a.laws.length,
    first: present[0]?.law, last: present.at(-1)?.law,
    share: a.chapters.length ? Math.round((chapters.length / a.chapters.length) * 100) : 0,
    ministries: countBy(chapters.map((c) => c.ministry).filter(Boolean) as string[]),
    split,
    studies: a.studies.filter((s) => mentions(`${s.title} ${s.findings.join(' ')}`)),
    facts: a.facts.filter((f) => mentions(f.text)),
  };
}

/** Topics ranked by how many laws they appear in, then by chapters. */
export function topicRanking(a: Archive) {
  const m = new Map<string, { chapters: number; laws: Set<string> }>();
  for (const c of a.chapters) {
    const e = m.get(c.topic) ?? { chapters: 0, laws: new Set<string>() };
    e.chapters++; e.laws.add(c.law_id); m.set(c.topic, e);
  }
  return [...m.entries()].map(([topic, e]) => ({ topic: topic as ArchiveTopic, chapters: e.chapters, laws: e.laws.size }))
    .sort((x, y) => y.laws - x.laws || y.chapters - x.chapters);
}

/** Current-booklet decisions whose title mentions the topic (demo data): ties history to today's work. */
export function decisionsOnTopic<T extends { title: string }>(decisions: T[], topic: ArchiveTopic): T[] {
  const kw = TOPIC_KEYWORDS[topic].map(norm);
  return decisions.filter((d) => { const t = norm(d.title); return kw.some((k) => t.includes(k)); });
}
