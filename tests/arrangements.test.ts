import { describe, expect, it } from 'vitest';
import knesset from '../src/archive/knesset.json';
import curated from '../src/archive/curated.json';
import research from '../src/archive/arrangements.json';
import { Engine, hlRegex } from '../src/core/searchEngine';
import { amendedRanking, billBucket, buildCorpus, crossCheck, cycles, didYouKnow, idLookup, quoteSentences, type Curated, type Knesset, type Research } from '../src/core/arrangements';

const K = knesset as unknown as Knesset, C = curated as unknown as Curated, R = research as unknown as Research;
const corpus = buildCorpus(K, C, R);
const eng = new Engine(corpus);
const titles = (q: string, opt = {}) => [...eng.run(q, opt).scores.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => corpus[d]);

describe('Knesset layer', () => {
  it('has the Arrangements Laws from 1985 to 2026 with official ids', () => {
    const core = K.laws.filter((l) => l.core);
    expect(core.length).toBeGreaterThanOrEqual(45);
    expect(core.some((l) => l.pub?.startsWith('1985'))).toBe(true);
    expect(core.some((l) => l.id === 2242332 && l.pub === '2026-03-31')).toBe(true);
  });
  it('every law the research brief names for 2011–2026 is found in the Knesset data', () => {
    const missing = crossCheck(K, C).filter((x) => !x.found);
    expect(missing).toEqual([]);
  });
  it('keeps no personal data fields', () => {
    const keys = new Set(K.bills.flatMap((b) => Object.keys(b)));
    for (const k of ['initiators', 'person', 'email', 'Email']) expect(keys.has(k)).toBe(false);
  });
});

describe('search engine (portal port)', () => {
  it('finds Hebrew forms with prefixes and plural endings', () => {
    expect(titles('נמל').length).toBeGreaterThan(0);
    expect(titles('הנמלים').length).toBeGreaterThan(0);
  });
  it('supports phrases, OR, exclusion and title-only', () => {
    const all = titles('ביטוח לאומי').length;
    const phrase = titles('"ביטוח לאומי"').length;
    expect(phrase).toBeGreaterThan(0);
    expect(phrase).toBeLessThanOrEqual(all);
    expect(titles('רכבת או מטרו').length).toBeGreaterThanOrEqual(titles('רכבת').length);
    const ex = titles('בנקאות -ערבויות');
    expect(ex.every((d) => !/ערבוי/.test(`${d.title} ${d.head} ${d.body}`))).toBe(true);
    expect(titles('כותרת:חשמל').every((d) => /חשמל/.test(d.title))).toBe(true);
  });
  it('suggests a correction for a typo and marks matches', () => {
    expect(eng.didYouMean('ארנונע')).toBe('ארנונה');
    const re = hlRegex(eng.run('ארנונה').hl)!;
    expect('הנחה בארנונה'.replace(re, '[$1]')).toContain('[בארנונה]');
  });
});

describe('insights', () => {
  it('ranks amended laws and builds cycles with curated data attached', () => {
    const r = amendedRanking(K);
    expect(r[0].bills).toBeGreaterThan(5);
    const cy = cycles(K, C);
    expect(cy.find((c) => c.label === '2017–2018')?.curated?.pages?.proposal).toBe(407);
    expect(cy.some((c) => c.label.startsWith('2027'))).toBe(true);
  });
  it('groups statuses and computes did-you-know lines from the data', () => {
    expect(billBucket({ status: 'התקבלה בקריאה שלישית', parent: null })).toBe('enacted');
    expect(billBucket({ status: 'מוזגה עם הצעת חוק אחרת', parent: null })).toBe('merged');
    const lines = didYouKnow(K, C);
    expect(lines.length).toBeGreaterThanOrEqual(5);
    expect(lines.join(' ')).not.toMatch(/undefined|NaN/);
  });
});

describe('portal answer layer', () => {
  it('quotes sentences word for word from the results, with the result index', () => {
    const r = eng.run('חברה מתחילה');
    const list = [...r.scores.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => corpus[d]);
    const q = quoteSentences(list, hlRegex(r.hl));
    expect(q.length).toBeGreaterThan(0);
    for (const { s, i } of q) expect(list[i].body.includes(s)).toBe(true);
  });
  it('looks up a Knesset id, and ignores words', () => {
    expect(idLookup(corpus, K, '2242332').some((d) => d.kind === 'law')).toBe(true);
    expect(idLookup(corpus, K, 'נמלים')).toEqual([]);
  });
});
