// Lexical search engine for Hebrew, ported from the CDO portals ("שאלו את הנציבות", "שאלו את הטאבו"):
// an inverted index with BM25 over three fields (title / head / body), Hebrew morphology without a dictionary
// (prefix clusters ו/ה/ב/ל/מ/ש/כ, inflection suffixes, derived forms), exact phrases "…", OR / או, exclusion -word,
// =word for one exact form, word* for a prefix, כותרת:word for the title only, typo tolerance and "did you mean".
// Pure and unit-tested; nothing here writes text, it only ranks and marks what is already in the documents.

export interface SearchDoc { title: string; head: string; body: string }
export interface Highlight { tokens: Set<string>; phrases: RegExp[]; missing: string[] }
export interface RunResult { scores: Map<number, number>; hl: Highlight; empty: boolean; terms: string[] }
export interface RunOptions { prefix?: boolean; fuzzy?: boolean; field?: 'all' | 'title' }

export const PREFIXES = ['וכש', 'וש', 'וה', 'וב', 'ול', 'ומ', 'וכ', 'שה', 'שב', 'של', 'שמ', 'מה', 'בה', 'לה', 'כש', 'כה', 'ו', 'ה', 'ב', 'ל', 'מ', 'ש', 'כ'];
const STOP = new Set('של על את עם אל אם כי לא גם או אך רק זה זו זאת הוא היא הם הן כל כמו בין לפי אשר היה היתה יש אין כך כן עוד מה מי איך האם למה חוק הצעת'.split(' '));
const TOKEN_RE = /[א-תa-z0-9]+(?:["'][א-ת]+)?/g;
const LETTER = '[\\u05D0-\\u05EAa-zA-Z0-9]';
const FIELD_W = [3.0, 1.6, 1.0];
const FINAL: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
const fold = (s: string) => s.replace(/[ךםןףץ]/g, (c) => FINAL[c]);
const SUFFIXES = ['', 'ה', 'ת', 'ים', 'ות', 'ית', 'יות', 'יים', 'י', 'ו', 'יו', 'יה', 'יהם', 'יהן', 'ני', 'נו', 'ך', 'כם', 'כן', 'הם', 'הן', 'תו', 'תה', 'תי', 'תם', 'תן', 'ותיו', 'ותיה', 'ותיהם'].map(fold);

export const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const normalize = (s: string) => String(s ?? '').replace(/[֑-ׇ]/g, '').replace(/״/g, '"').replace(/׳/g, "'").replace(/[־–—]/g, ' ').toLowerCase();
export const tokenize = (s: string) => (normalize(s).match(TOKEN_RE) ?? []).map((t) => t.replace(/["']/g, ''));

type Atom = { type: 'term'; v: string; field: 0 | 1 | null; eq: boolean } | { type: 'phrase'; v: string[]; field: 0 | 1 | null };

export class Engine<D extends SearchDoc> {
  private post = new Map<string, Map<number, [number, number, number]>>();
  private len: [number, number, number][] = [];
  private avg: [number, number, number] = [1, 1, 1];
  private bases = new Map<string, Set<string>>();
  private fbases = new Map<string, Set<string>>();
  private texts: string[] = [];

  constructor(readonly docs: D[]) {
    const add = (tok: string, d: number, f: 0 | 1 | 2) => {
      let m = this.post.get(tok); if (!m) this.post.set(tok, (m = new Map()));
      let a = m.get(d); if (!a) m.set(d, (a = [0, 0, 0]));
      a[f]++;
    };
    docs.forEach((doc, d) => {
      const l: [number, number, number] = [0, 0, 0];
      [doc.title, doc.head, doc.body].forEach((txt, fi) => { const ts = tokenize(txt); l[fi] = ts.length; ts.forEach((t) => add(t, d, fi as 0 | 1 | 2)); });
      this.len.push(l);
    });
    this.avg = [0, 1, 2].map((i) => this.len.reduce((s, l) => s + l[i], 0) / Math.max(1, this.len.length) || 1) as [number, number, number];
    const addBase = (b: string, t: string) => { let s = this.bases.get(b); if (!s) this.bases.set(b, (s = new Set())); s.add(t); };
    for (const t of this.post.keys()) {
      addBase(t, t);
      if (/^[א-ת]/.test(t)) for (const p of PREFIXES) if (t.length - p.length >= 2 && t.startsWith(p)) addBase(t.slice(p.length), t);
    }
    for (const [b, ts] of this.bases) { const k = fold(b); let s = this.fbases.get(k); if (!s) this.fbases.set(k, (s = new Set())); ts.forEach((t) => s!.add(t)); }
  }

  /** The tokens in the index that a query term stands for (its prefixed, inflected and derived forms). */
  expand(term: string, opt: RunOptions & { exactForm?: boolean } = {}): Set<string> {
    const out = new Set<string>();
    const prefix = opt.prefix !== false;
    if (opt.exactForm) { if (this.post.has(term)) out.add(term); return out; }
    if (term.endsWith('*')) {
      const p = term.slice(0, -1);
      if (p.length < 2) return out;
      for (const [b, ts] of this.bases) if (b.startsWith(p)) ts.forEach((t) => out.add(t));
      return out;
    }
    if (this.post.has(term)) out.add(term);
    if (prefix && this.bases.has(term)) this.bases.get(term)!.forEach((t) => out.add(t));
    if (/^[א-ת]{2,}$/.test(term)) {
      const f = fold(term);
      for (const suf of SUFFIXES) { const ts = this.fbases.get(f + suf); if (ts) ts.forEach((t) => (prefix || t.startsWith(term[0])) && out.add(t)); }
      // a word that ends in ה/ת also matches its construct and plural forms (תקנה → תקנות, רשות → רשויות)
      if (f.length >= 4 && /[הת]$/.test(f)) for (const suf of ['ות', 'ויות', 'ת']) { const ts = this.fbases.get(f.slice(0, -1) + suf); if (ts) ts.forEach((t) => out.add(t)); }
    }
    if (/^[א-ת]{5,}$/.test(term)) {
      const f = fold(term);
      for (const [b, ts] of this.fbases) if (b.length > f.length && b.length - f.length <= 5 && b.startsWith(f)) ts.forEach((t) => (prefix || t.startsWith(term[0])) && out.add(t));
    }
    if (opt.fuzzy && term.length >= 4) {
      const max = term.length >= 8 ? 2 : 1;
      for (const [b, ts] of this.bases) if (Math.abs(b.length - term.length) <= max && lev(term, b, max) <= max) ts.forEach((t) => out.add(t));
    }
    return out;
  }

  /** The closest frequent word in the corpus, for "did you mean". */
  suggest(term: string): string | null {
    if (term.length < 3) return null;
    let best: string | null = null, bd = 3, bn = 0;
    for (const [b, ts] of this.bases) {
      if (Math.abs(b.length - term.length) > 2) continue;
      const d = lev(term, b, 2);
      if (d === 0 || d > 2) continue;
      let n = 0; ts.forEach((t) => (n += this.post.get(t)?.size ?? 0));
      if (d < bd || (d === bd && n > bn)) { best = b; bd = d; bn = n; }
    }
    return best;
  }

  parse(q: string): { groups: Atom[][]; neg: Atom[] } {
    const groups: Atom[][] = [], neg: Atom[] = [];
    const re = /(-|NOT\s+)?(?:(כותרת|title|תקציר|head):)?(=)?("([^"]+)"|\S+)/gi;
    let m: RegExpExecArray | null, pendingOr = false;
    while ((m = re.exec(q))) {
      const raw = m[4], eq = !!m[3];
      if (/^(OR|\||או)$/i.test(raw) && !m[1] && !eq) { pendingOr = true; continue; }
      const field = m[2] ? (/^(כותרת|title)$/i.test(m[2]) ? 0 : 1) : null;
      let atom: Atom;
      if (m[5] !== undefined) {
        const toks = tokenize(m[5]); if (!toks.length) continue;
        atom = toks.length === 1 ? { type: 'term', v: toks[0], field, eq } : { type: 'phrase', v: toks, field };
      } else {
        const star = raw.endsWith('*'), toks = tokenize(raw);
        if (!toks.length) continue;
        atom = toks.length > 1 ? { type: 'phrase', v: toks, field } : { type: 'term', v: toks[0] + (star ? '*' : ''), field, eq };
      }
      if (m[1]) { neg.push(atom); pendingOr = false; continue; }
      if (pendingOr && groups.length) groups[groups.length - 1].push(atom); else groups.push([atom]);
      pendingOr = false;
    }
    const kept = groups.filter((g) => !(g.length === 1 && g[0].type === 'term' && STOP.has(g[0].v)));
    return { groups: kept.length ? kept : groups, neg };
  }

  private fieldsFor(atom: Atom, glob?: string): number[] {
    if (atom.field === 0 || glob === 'title') return [0];
    if (atom.field === 1) return [0, 1];
    return [0, 1, 2];
  }

  private scoreTokens(tokens: Set<string>, fields: number[]) {
    const per = new Map<number, [number, number, number]>();
    for (const t of tokens) {
      const m = this.post.get(t); if (!m) continue;
      for (const [d, a] of m) { let s = per.get(d); if (!s) per.set(d, (s = [0, 0, 0])); s[0] += a[0]; s[1] += a[1]; s[2] += a[2]; }
    }
    const N = this.docs.length; let df = 0;
    for (const [, s] of per) if (fields.some((f) => s[f] > 0)) df++;
    const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5)), out = new Map<number, number>();
    for (const [d, s] of per) {
      let sc = 0;
      for (const f of fields) {
        if (!s[f]) continue;
        const k1 = 1.2, b = 0.75, L = this.len[d][f] / this.avg[f];
        sc += FIELD_W[f] * idf * s[f] * (k1 + 1) / (s[f] + k1 * (1 - b + b * L));
      }
      if (sc > 0) out.set(d, sc);
    }
    return out;
  }

  private docText(d: number, fields: number[]) {
    const doc = this.docs[d];
    return normalize([fields.includes(0) ? doc.title : '', fields.includes(1) ? doc.head : '', fields.includes(2) ? doc.body : ''].join('\n')).replace(/["']/g, '');
  }

  phraseRe(toks: string[]) {
    return new RegExp(`(?<!${LETTER})(?:${PREFIXES.map(reEsc).join('|')})?${toks.map(reEsc).join('[\\s\\p{P}]+')}(?!${LETTER})`, 'gu');
  }

  private evalAtom(atom: Atom, opt: RunOptions, hl: Highlight): Map<number, number> {
    const fields = this.fieldsFor(atom, opt.field);
    if (atom.type === 'term') {
      const toks = this.expand(atom.v, atom.eq ? { ...opt, exactForm: true } : opt);
      toks.forEach((t) => hl.tokens.add(t));
      if (!toks.size) hl.missing.push(atom.v);
      return this.scoreTokens(toks, fields);
    }
    let cand: Set<number> | null = null;
    atom.v.forEach((w, i) => {
      const toks = i === 0 ? this.expand(w, opt) : new Set([w]);
      const s = new Set<number>();
      toks.forEach((t) => { const m = this.post.get(t); if (m) m.forEach((_, d) => s.add(d)); });
      cand = cand ? new Set([...cand].filter((d) => s.has(d))) : s;
    });
    const re = this.phraseRe(atom.v);
    hl.phrases.push(re);
    const out = new Map<number, number>();
    for (const d of (cand ?? new Set<number>()) as Set<number>) {
      const n = (this.docText(d, fields).match(re) ?? []).length;
      if (n) out.set(d, (2 + Math.log(1 + n)) * (fields.length === 1 ? 2 : 1));
    }
    return out;
  }

  /** Every group must match (AND); atoms inside a group are alternatives (OR); excluded atoms remove documents. */
  run(q: string, opt: RunOptions = {}): RunResult {
    const hl: Highlight = { tokens: new Set(), phrases: [], missing: [] };
    const { groups, neg } = this.parse(q);
    let scores: Map<number, number> | null = null;
    if (!groups.length) scores = new Map(this.docs.map((_, d) => [d, 0]));
    else for (const g of groups) {
      const gs = new Map<number, number>();
      for (const atom of g) for (const [d, s] of this.evalAtom(atom, opt, hl)) gs.set(d, (gs.get(d) ?? 0) + s);
      if (scores === null) scores = gs;
      else { const nx = new Map<number, number>(); for (const [d, s] of scores) if (gs.has(d)) nx.set(d, s + gs.get(d)!); scores = nx; }
    }
    for (const atom of neg) for (const d of this.evalAtom(atom, opt, { tokens: new Set(), phrases: [], missing: [] }).keys()) scores!.delete(d);
    return { scores: scores!, hl, empty: !groups.length, terms: groups.flat().filter((a) => a.type === 'term').map((a) => a.v as string) };
  }

  /** The query with each unknown word replaced by its closest corpus word, or null when nothing changes. */
  didYouMean(q: string): string | null {
    let changed = false;
    const fixed = q.replace(/[א-ת]{3,}/g, (w) => {
      const t = tokenize(w)[0];
      if (!t || this.expand(t).size) return w;
      const s = this.suggest(t);
      if (s) { changed = true; return s; }
      return w;
    });
    return changed ? fixed : null;
  }

  /** Normalised text of a document, for snippets. */
  text(d: number) { return (this.texts[d] ??= normalize(`${this.docs[d].title}\n${this.docs[d].head}\n${this.docs[d].body}`)); }
}

export function lev(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** One regex that marks every matched token and phrase in a text (for <mark>). */
export function hlRegex(hl: Highlight | null): RegExp | null {
  if (!hl) return null;
  const parts = [...hl.tokens].sort((a, b) => b.length - a.length).slice(0, 400).map(reEsc);
  hl.phrases.forEach((re) => parts.unshift(re.source.replace(/^\(\?<!.*?\)/, '').replace(/\(\?!.*?\)$/, '')));
  if (!parts.length) return null;
  return new RegExp(`((?<!${LETTER})(?:${PREFIXES.map(reEsc).join('|')})?(?:${parts.join('|')})(?!${LETTER}))`, 'giu');
}
