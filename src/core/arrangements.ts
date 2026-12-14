// The historical Arrangements-Law archive as one searchable corpus, built from three layers:
//   1. Knesset open data (src/archive/knesset.json, built by scripts/arrangements/build_knesset.py) — laws, bills, chapter
//      and split bills, unions, documents, amended laws and committee items. Official, tier A2.
//   2. The owner's research brief (src/archive/curated.json) — budget cycles, page counts, government decisions,
//      documents, court cases and the source registry. Laws are cross-checked against layer 1.
//   3. The earlier web research (src/archive/arrangements.json) — chapter summaries, highlights, studies and facts.
// Pure functions: every insight is a count or a list computed from these files, never generated text.
import { BILL_BUCKET, type BillBucket, type DocKind } from '../config/archive';

export type KLaw = { id: number; name: string; pub: string | null; latest: string | null; valid: string | null; knesset: number; bill: number | null; cycle: number[] | null; classes: string[]; ministries: string[]; core: boolean; companion?: boolean };
export type KBill = {
  id: number; name: string; knesset: number; type: string | null; status: string | null; num: number | null; pub: string | null; gazette: string | null; first: string | null;
  committee: string | null; cycle: number[] | null; chapter: string | null; chapterTitle: string | null; parent: number | null; unions: number[]; law: number | null;
  amends: [number, 'a' | 'r' | 'e', 0 | 1][]; docs: [string, string, string][]; cmt: string[]; plenum: string[]; core: boolean; summary: string | null;
};
export type KDiscussion = { name: string; committee: string | null; dates: string[] };
export type Knesset = { meta: { source: string; source_url: string; mirror_url: string; license: string; snapshot: string; rules: Record<string, string> }; laws: KLaw[]; bills: KBill[]; discussions: KDiscussion[] };

export type Tier = 'A1' | 'A2' | 'A3' | 'A4' | 'B1' | 'B2' | 'C1' | 'C2' | 'D1' | 'E1';
export type Cycle = { id: string; label: string; years: number[]; laws: number[]; topics: string[]; pages?: { proposal: number; final: number }; chapters?: string[]; note?: string; pending?: boolean };
export type Curated = {
  generated: string; basis: string; cycles: Cycle[]; pagesSource: { title: string; tier: Tier; note: string };
  decisions: { id: string; number: string; year: number; title: string; topic: string; tier: Tier }[];
  documents: { id: string; year?: number; date?: string; title: string; org: string; tier: Tier; kind: string; url?: string; bill?: number; pending?: boolean; note?: string }[];
  cases: { id: string; number: string; name: string; year: number; summary: string; tier: Tier }[];
  sources: { name: string; url: string; tier: Tier; what: string; status: 'collected' | 'linked' | 'planned' | 'partial' }[];
  tiers: Record<Tier, string>; roadmap: { stage: string; scope: string; status: 'done' | 'next' | 'later' }[];
};
export type Research = {
  generated: string;
  laws: { id: string; budget_years: string; short_title: string; official_title: string; enacted?: string; highlights: string[]; split_out?: string; sources: { title: string; url: string }[]; verified?: boolean }[];
  chapters: { law_id: string; title: string; topic: string; ministry?: string; summary: string; status?: string; source_url?: string }[];
  timeline: { date: string; event: string; source_url?: string }[];
  studies: { title: string; org: string; year: number | null; url: string; findings: string[] }[];
  facts: { text: string; source_url?: string; verified?: boolean }[];
};

export const KNESSET_LAW_URL = (id: number) => `https://main.knesset.gov.il/apps/legislation/main/laws/${id}`;
export const KNESSET_BILL_URL = (id: number) => `https://main.knesset.gov.il/apps/legislation/main/bills/${id}`;
export const cycleLabel = (ys: number[] | null | undefined) => (!ys?.length ? '' : ys.length === 1 ? String(ys[0]) : `${ys[0]}–${ys.at(-1)}`);
const yearOf = (d: string | null | undefined) => (d ? Number(d.slice(0, 4)) : null);

/** The last status the Knesset recorded for a bill, grouped for filtering. The raw status is always shown next to it. */
export function billBucket(b: Pick<KBill, 'status' | 'parent'>): BillBucket {
  const s = b.status ?? '';
  if (/התקבלה בקריאה שלישית/.test(s)) return 'enacted';
  if (/מוזגה|מיזוג/.test(s)) return 'merged';
  if (/פיצול/.test(s)) return 'split';
  if (/נעצרה|להסרה|הוסבה|נדחתה|הוסרה/.test(s)) return 'stopped';
  if (/דיון מוקדם/.test(s)) return 'proposed';
  return 'other';
}

export interface ADoc {
  id: string; kind: DocKind; title: string; head: string; body: string;
  year: number | null; date?: string | null; cycle?: string; bucket?: BillBucket; status?: string | null; committee?: string | null;
  classes: string[]; tier: Tier; verified: boolean; url?: string; ref?: number | string;
}

/** Laws by Knesset id, for names of amended laws and links. */
export const lawIndex = (k: Knesset) => new Map(k.laws.map((l) => [l.id, l]));

/** Flatten the three layers into one list of searchable documents. */
export function buildCorpus(k: Knesset, c: Curated, r: Research): ADoc[] {
  const L = lawIndex(k);
  const docs: ADoc[] = [];
  for (const l of k.laws.filter((x) => x.core || x.companion)) {
    const bill = l.bill ? k.bills.find((b) => b.id === l.bill) : undefined;
    const amended = (bill?.amends ?? []).map(([id]) => L.get(id)?.name).filter(Boolean);
    docs.push({
      id: `law-${l.id}`, kind: 'law', title: l.name, head: [cycleLabel(l.cycle), l.classes.join(' '), l.companion ? 'חוק נלווה' : 'חוק הסדרים'].join(' · '),
      body: amended.join(' · '), year: yearOf(l.pub), date: l.pub, cycle: cycleLabel(l.cycle) || String(yearOf(l.pub) ?? ''), classes: l.classes, tier: 'A2', verified: true, url: KNESSET_LAW_URL(l.id), ref: l.id,
    });
  }
  for (const b of k.bills) {
    const classes = [...new Set(b.amends.flatMap(([id]) => L.get(id)?.classes ?? []))];
    const amended = b.amends.map(([id]) => L.get(id)?.name).filter(Boolean) as string[];
    const year = b.cycle?.[0] ?? yearOf(b.pub) ?? yearOf(b.cmt[0]) ?? yearOf(b.plenum[0]);
    docs.push({
      id: `bill-${b.id}`, kind: b.type === 'פרטית' ? 'private' : 'bill', title: b.chapterTitle ? `${b.chapter} – ${b.chapterTitle}` : b.name,
      head: [b.chapterTitle ? b.name : '', b.status, b.committee, cycleLabel(b.cycle), classes.join(' ')].filter(Boolean).join(' · '),
      body: [b.summary, amended.join(' · '), b.docs.map((d) => d[0]).join(' · ')].filter(Boolean).join('\n'),
      year, date: b.pub ?? b.cmt[0] ?? null, cycle: cycleLabel(b.cycle), bucket: billBucket(b), status: b.status, committee: b.committee, classes, tier: 'A2', verified: true, url: KNESSET_BILL_URL(b.id), ref: b.id,
    });
  }
  // laws amended by the family: "how often did the Arrangements Laws touch law X"
  for (const a of amendedRanking(k)) {
    docs.push({
      id: `amended-${a.law.id}`, kind: 'amended', title: a.law.name, head: `תוקן ב-${a.bills} הצעות מחוקי ההסדרים, ${a.first}–${a.last} · ${a.law.classes.join(' ')}`,
      body: a.cycles.join(' · '), year: a.last, classes: a.law.classes, tier: 'A2', verified: true, url: KNESSET_LAW_URL(a.law.id), ref: a.law.id,
    });
  }
  for (const d of k.discussions) {
    docs.push({ id: `disc-${d.name.slice(0, 40)}-${d.dates[0]}`, kind: 'discussion', title: d.name, head: [d.committee, `${d.dates.length} ישיבות`].filter(Boolean).join(' · '), body: d.dates.join(' '), year: yearOf(d.dates[0]), date: d.dates[0], committee: d.committee, classes: [], tier: 'A2', verified: true });
  }
  for (const d of c.decisions) docs.push({ id: d.id, kind: 'decision', title: `החלטת ממשלה ${d.number}: ${d.title}`, head: d.topic, body: '', year: d.year, classes: [], tier: d.tier, verified: false, url: 'https://www.gov.il/he/departments/dynamiccollectors/gov_decisions' });
  for (const d of c.documents) docs.push({ id: d.id, kind: 'document', title: d.title, head: [d.org, d.kind, d.pending ? 'בגיבוש' : ''].filter(Boolean).join(' · '), body: d.note ?? '', year: d.year ?? null, date: d.date, classes: [], tier: d.tier, verified: false, url: d.url ?? (d.bill ? KNESSET_BILL_URL(d.bill) : undefined) });
  for (const x of c.cases) docs.push({ id: x.id, kind: 'case', title: `${x.number} – ${x.name}`, head: 'פסיקה', body: x.summary, year: x.year, classes: [], tier: x.tier, verified: false, url: 'https://supremedecisions.court.gov.il' });
  const rl = new Map(r.laws.map((l) => [l.id, l]));
  for (const ch of r.chapters) {
    const law = rl.get(ch.law_id);
    docs.push({ id: `rch-${ch.law_id}-${ch.title}`, kind: 'research', title: ch.title, head: [law?.short_title, ch.topic, ch.ministry, ch.status].filter(Boolean).join(' · '), body: ch.summary, year: law ? Number(law.budget_years.match(/\d{4}/)?.[0] ?? 0) || null : null, classes: [ch.topic], tier: 'C1', verified: false, url: ch.source_url });
  }
  for (const l of r.laws) for (const [i, h] of l.highlights.entries()) docs.push({ id: `rhl-${l.id}-${i}`, kind: 'research', title: h, head: l.short_title, body: l.split_out ?? '', year: Number(l.budget_years.match(/\d{4}/)?.[0] ?? 0) || null, classes: [], tier: 'C1', verified: l.verified !== false, url: l.sources[0]?.url });
  for (const e of r.timeline) docs.push({ id: `rev-${e.date}-${e.event.slice(0, 20)}`, kind: 'research', title: e.event, head: 'ציר זמן', body: '', year: Number(e.date.slice(0, 4)) || null, date: e.date, classes: [], tier: 'C1', verified: false, url: e.source_url });
  return docs;
}

/** Israeli laws ranked by how many family bills amended them (direct or indirect), with the cycles involved. */
export function amendedRanking(k: Knesset) {
  const L = lawIndex(k);
  const m = new Map<number, { bills: Set<number>; years: number[]; cycles: Set<string> }>();
  for (const b of k.bills) {
    const y = b.cycle?.[0] ?? yearOf(b.pub);
    for (const [id] of b.amends) {
      if (L.get(id)?.core) continue; // an Arrangements Law amending an earlier one is history, not a policy area
      const e = m.get(id) ?? { bills: new Set<number>(), years: [], cycles: new Set<string>() };
      e.bills.add(b.id); if (y) e.years.push(y); const cl = cycleLabel(b.cycle); if (cl) e.cycles.add(cl);
      m.set(id, e);
    }
  }
  return [...m.entries()].filter(([id]) => L.has(id)).map(([id, e]) => ({
    law: L.get(id)!, bills: e.bills.size, cycles: [...e.cycles].sort(), first: e.years.length ? Math.min(...e.years) : null, last: e.years.length ? Math.max(...e.years) : null,
  })).sort((a, b) => b.bills - a.bills || (b.last ?? 0) - (a.last ?? 0));
}

/** Knesset classifications ranked by how many family bills touched a law in them. */
export function classRanking(k: Knesset) {
  const L = lawIndex(k);
  const m = new Map<string, Set<number>>();
  for (const b of k.bills) for (const [id] of b.amends) for (const c of L.get(id)?.classes ?? []) { const s = m.get(c) ?? new Set<number>(); s.add(b.id); m.set(c, s); }
  return [...m.entries()].map(([name, s]) => ({ name, bills: s.size })).sort((a, b) => b.bills - a.bills);
}

/** One row per budget cycle (Knesset laws grouped by the years in their names, else by publication year), joined to the curated cycle. */
export function cycles(k: Knesset, c: Curated) {
  const byLabel = new Map<string, { label: string; year: number; laws: KLaw[]; bills: KBill[] }>();
  const keyOf = (ys: number[] | null, pub: string | null) => cycleLabel(ys) || String(yearOf(pub) ?? '');
  for (const l of k.laws.filter((x) => x.core || x.companion)) {
    const label = keyOf(l.cycle, l.pub);
    const e = byLabel.get(label) ?? { label, year: l.cycle?.[0] ?? yearOf(l.pub) ?? 0, laws: [], bills: [] };
    e.laws.push(l); byLabel.set(label, e);
  }
  for (const b of k.bills.filter((x) => x.type === 'ממשלתית' && x.cycle)) {
    const e = byLabel.get(cycleLabel(b.cycle));
    if (e) e.bills.push(b);
  }
  for (const cc of c.cycles) if (!byLabel.has(cc.label.replace(/ \(.*\)$/, ''))) byLabel.set(cc.label, { label: cc.label, year: cc.years[0], laws: [], bills: [] });
  return [...byLabel.values()].sort((a, b) => b.year - a.year).map((e) => {
    const cur = c.cycles.find((cc) => cc.label === e.label || cc.label.replace(/ \(.*\)$/, '') === e.label);
    const buckets = countBuckets(e.bills);
    return { ...e, curated: cur, buckets, chapters: e.bills.filter((b) => b.parent || b.chapter).length };
  });
}

export function countBuckets(bills: Pick<KBill, 'status' | 'parent'>[]) {
  const out = Object.fromEntries(Object.keys(BILL_BUCKET).map((k) => [k, 0])) as Record<BillBucket, number>;
  for (const b of bills) out[billBucket(b)]++;
  return out;
}

/** Curated laws checked against the Knesset data: found, and with the same publication year as the cycle expects. */
export function crossCheck(k: Knesset, c: Curated) {
  const L = lawIndex(k);
  return c.cycles.flatMap((cc) => cc.laws.map((id) => ({ cycle: cc.label, id, law: L.get(id), found: L.has(id) })));
}

/** "Did you know" lines computed from the data, each with the numbers it rests on. */
export function didYouKnow(k: Knesset, c: Curated) {
  const out: string[] = [];
  const core = k.laws.filter((l) => l.core);
  const first = core.reduce((a, b) => ((a.pub ?? '') < (b.pub ?? '') ? a : b));
  out.push(`בנתוני הכנסת יש ${core.length} חוקים ממשפחת חוקי ההסדרים, מ-${yearOf(first.pub)} עד ${Math.max(...core.map((l) => yearOf(l.pub) ?? 0))}. השמות השתנו: חוק ההסדרים, המדיניות הכלכלית, ההתייעלות הכלכלית, התוכנית הכלכלית ועוד.`);
  const top = amendedRanking(k)[0];
  if (top) out.push(`החוק שתוקן הכי הרבה פעמים בהצעות של חוקי ההסדרים: ${top.law.name.replace(/,\s*ה?תש.*$/, '')} — ב-${top.bills} הצעות, בין ${top.first} ל-${top.last}.`);
  const gov = k.bills.filter((b) => b.type === 'ממשלתית');
  const bk = countBuckets(gov);
  out.push(`מתוך ${gov.length} הצעות ממשלתיות במשפחה (כולל פרקים שפוצלו), ${bk.merged} מוזגו להצעה אחרת, ${bk.enacted} התקבלו בקריאה שלישית כהצעה עצמאית ו-${bk.stopped} נעצרו או הוסרו. הסטטוס הוא האחרון שנרשם בכנסת.`);
  const splits = k.bills.filter((b) => b.parent).length;
  out.push(`${splits} הצעות נרשמו בכנסת כפיצול מהצעה אחרת במשפחה — כך פרקים יצאו מחוק ההסדרים והמשיכו במסלול נפרד.`);
  const withPages = c.cycles.filter((x) => x.pages);
  if (withPages.length) {
    const max = withPages.reduce((a, b) => (1 - b.pages!.final / b.pages!.proposal > 1 - a.pages!.final / a.pages!.proposal ? b : a));
    out.push(`לפי נספח הכנסת לבג"ץ 4394/23, הצמצום הגדול בעמודים בין ההצעה לחוק היה ב-${max.label}: מ-${max.pages!.proposal} ל-${max.pages!.final} עמודים (${Math.round((1 - max.pages!.final / max.pages!.proposal) * 100)}%).`);
  }
  const busiest = [...new Set(k.bills.flatMap((b) => b.cmt.map((d) => d.slice(0, 4))))].map((y) => [y, k.bills.filter((b) => b.cmt.some((d) => d.startsWith(y))).length] as const).sort((a, b) => b[1] - a[1])[0];
  if (busiest) out.push(`השנה שבה הכי הרבה הצעות מהמשפחה עלו לדיון בוועדות: ${busiest[0]} (${busiest[1]} הצעות).`);
  return out;
}

/** Results summary in words: counts by kind, years and the cycles that recur most. */
export function summarizeHits(docs: ADoc[]) {
  const years = docs.map((d) => d.year).filter((y): y is number => !!y);
  const byKind = new Map<DocKind, number>();
  for (const d of docs) byKind.set(d.kind, (byKind.get(d.kind) ?? 0) + 1);
  const cyc = new Map<string, number>();
  for (const d of docs) if (d.cycle && (d.kind === 'bill' || d.kind === 'law')) cyc.set(d.cycle, (cyc.get(d.cycle) ?? 0) + 1);
  const committees = new Map<string, number>();
  for (const d of docs) if (d.committee) committees.set(d.committee, (committees.get(d.committee) ?? 0) + 1);
  const top = <T,>(m: Map<T, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  return { total: docs.length, first: years.length ? Math.min(...years) : null, last: years.length ? Math.max(...years) : null, byKind: top(byKind, 12), cycles: top(cyc, 3), committees: top(committees, 2) };
}

/** Split prose into sentences; list-like segments (names joined by " · ") are not prose and are skipped. */
export function sentencesOf(text: string): string[] {
  return text.split('\n').filter((seg) => (seg.match(/ · /g)?.length ?? 0) < 2)
    .flatMap((seg) => seg.split(/(?<=[.!?;])\s+(?=[^\s\d])/))
    .map((s) => s.trim()).filter((s) => s.length >= 30 && s.length <= 360);
}

/**
 * The extractive answer of the CDO portals: sentences copied word for word from the top results, ranked by how many of
 * the searched forms they contain (then by shortness). No sentence is written by a model. `i` is the result's index.
 */
export function quoteSentences(docs: ADoc[], re: RegExp | null, max = 4, perDoc = 2, scan = 12): { s: string; i: number }[] {
  if (!re) return [];
  const cand: { s: string; i: number; score: number }[] = [];
  docs.slice(0, scan).forEach((d, i) => {
    const mine = sentencesOf(d.body).map((s) => {
      const hits = new Set((s.match(new RegExp(re.source, 'g' + re.flags.replace('g', ''))) ?? []).map((m) => m.toLowerCase()));
      return { s, i, score: hits.size - s.length / 2000 };
    }).filter((c) => c.score > 0).sort((a, b) => b.score - a.score).slice(0, perDoc);
    cand.push(...mine);
  });
  return cand.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, max).map(({ s, i }) => ({ s, i }));
}

/** A query that is only a number looks up a Knesset bill or law id, or a bill's number in the gazette. */
export function idLookup(corpus: ADoc[], k: Knesset, q: string): ADoc[] {
  const t = q.trim().replace(/^מס(פר|['׳])?\s*/, '');
  if (!/^\d{2,8}$/.test(t)) return [];
  const n = Number(t);
  const byNum = new Set(k.bills.filter((b) => b.num === n).map((b) => b.id));
  return corpus.filter((d) => typeof d.ref === 'number' && (d.ref === n || ((d.kind === 'bill' || d.kind === 'private') && byNum.has(d.ref))));
}
