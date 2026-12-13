import { describe, expect, it } from 'vitest';
import { decisionsOnTopic, forms, hasWord, norm, searchChapters, summarize, topicInsight, topicRanking, type Archive } from '../src/core/archive';
import data from '../src/archive/arrangements.json';

const mini: Archive = {
  generated: '2026-12-13',
  laws: [
    { id: 'a', budget_years: '2009–2010', official_title: 'א', short_title: 'חוק א', highlights: [], sources: [] },
    { id: 'b', budget_years: '2021–2022', official_title: 'ב', short_title: 'חוק ב', highlights: [], sources: [] },
  ],
  chapters: [
    { law_id: 'a', title: 'רפורמה בנמלים', topic: 'תחבורה', summary: 'פתיחת הנמלים לתחרות', status: 'נחקק' },
    { law_id: 'b', title: 'הגברת התחרות בסלולר', topic: 'תקשורת', summary: 'הוזלת השירות לציבור', status: 'פוצל', ministry: 'משרד התקשורת' },
    { law_id: 'b', title: 'תוכנית דיור', topic: 'דיור ומקרקעין', summary: 'הגדלת היצע הדירות והקרקעות', status: 'נחקק' },
  ],
  timeline: [], studies: [{ title: 'מחקר על דיור', org: 'מכון', year: 2020, url: 'https://example.org', findings: ['ממצא על דירות'] }],
  facts: [{ text: 'עובדה על הסלולר והתקשורת' }],
};

describe('archive search forgives Hebrew prefixes and endings', () => {
  it('normalises and strips prefixes', () => {
    expect(norm('מַע"מ')).toBe('מעמ');
    expect(norm('נמלים.')).toBe('נמלימ');
    expect(forms('והנמלים')).toContain('נמלים');
    expect(hasWord(norm('רפורמה בנמלים'), 'נמל')).toBe(true);
    expect(hasWord(norm('רפורמה בנמלים'), 'הנמלים')).toBe(true);
    expect(hasWord(norm('רפורמה בנמלים'), 'דיור')).toBe(false);
  });
  it('all words must match; phrases must match as is; filters by topic and years', () => {
    expect(searchChapters(mini, 'נמלים').map((h) => h.chapter.law_id)).toEqual(['a']);
    expect(searchChapters(mini, 'תחרות')).toHaveLength(2);
    expect(searchChapters(mini, 'תחרות סלולר')).toHaveLength(1);
    expect(searchChapters(mini, '"התחרות בסלולר"')).toHaveLength(1);
    expect(searchChapters(mini, '"סלולר התחרות"')).toHaveLength(0);
    expect(searchChapters(mini, 'תחרות', { from: 2015 })).toHaveLength(1);
    expect(searchChapters(mini, '', { topic: 'דיור ומקרקעין' })).toHaveLength(1);
  });
  it('summary and topic insight are counts from the data, nothing generated', () => {
    const s = summarize(searchChapters(mini, 'תחרות'));
    expect(s).toMatchObject({ chapters: 2, laws: 2, first: 2009, last: 2021 });
    const ins = topicInsight(mini, 'תקשורת');
    expect(ins).toMatchObject({ lawsWith: 1, lawsAll: 2, split: 1 });
    expect(ins.facts).toHaveLength(1);
    expect(topicInsight(mini, 'דיור ומקרקעין').studies).toHaveLength(1);
    expect(topicRanking(mini)[0].laws).toBe(1);
    expect(decisionsOnTopic([{ title: 'הרחבת היצע הדירות' }, { title: 'מכסות יבוא' }], 'דיור ומקרקעין')).toHaveLength(1);
  });
});

describe('the archive file', () => {
  const a = data as unknown as Archive;
  it('every chapter points to a law, every law has a source, topics are from the list', async () => {
    const { ARCHIVE_TOPICS } = await import('../src/config/archive');
    const ids = new Set(a.laws.map((l) => l.id));
    for (const c of a.chapters) { expect(ids.has(c.law_id)).toBe(true); expect(ARCHIVE_TOPICS).toContain(c.topic); }
    for (const l of a.laws) expect(l.sources.length).toBeGreaterThan(0);
    for (const s of [...a.chapters.map((c) => c.source_url), ...a.laws.flatMap((l) => l.sources.map((x) => x.url))]) if (s) expect(s).toMatch(/^https:\/\//);
  });
});

describe('archive search: plurals and law highlights', () => {
  it('"נמלים" finds "נמל"; laws are searched by their highlights', async () => {
    const { searchChapters, searchLaws } = await import('../src/core/archive');
    const a: Archive = { generated: '', timeline: [], studies: [], facts: [],
      laws: [{ id: 'x', budget_years: '2013–2014', official_title: 't', short_title: 'חוק 2013', highlights: ['רפורמה בנמל אשדוד'], sources: [{ title: 's', url: 'https://example.org' }] }],
      chapters: [{ law_id: 'x', title: 'פתיחת נמל פרטי', topic: 'תחבורה', summary: '' }] };
    expect(searchChapters(a, 'נמלים')).toHaveLength(1);
    expect(searchLaws(a, 'נמלים').map((l) => l.id)).toEqual(['x']);
    expect(searchLaws(a, 'חשמל')).toHaveLength(0);
  });
});
