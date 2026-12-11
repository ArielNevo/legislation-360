import { describe, expect, it } from 'vitest';
import { buildSeed } from '../src/seed/seed';
import { DEMO_TODAY } from '../src/config/settings';
import { mapColumns, proposeIndicators, tasksFromNotes } from '../src/core/ai';
import { LEGACY_SAMPLE, parseDate, parseDelimited, stage } from '../src/core/importer';
import { clearOwnKeys, writeJSON } from '../src/core/storage';
import { loadDb, saveDb } from '../src/core/persist';

describe('AI gateway (offline rules engine)', () => {
  it('turns meeting notes into task proposals with owner and due date', () => {
    const t = buildSeed();
    const item = t.legislative_items[0];
    const d = tasksFromNotes('- האוצר יעדכנו על הנוסח עד 20.12\n- סתם הערה\n- רשות התחרות תבדוק את ההגדרות מחר', item, t.people, DEMO_TODAY);
    expect(d).toHaveLength(2);
    expect(d[0].payload.due).toBe('2026-12-20');
    expect(d[1].payload.due).toBe('2026-12-12');
    expect(d[0].payload.owner_id).toBe(item.lead_referent_id);
  });
  it('maps Excel headers by synonyms', () => {
    const m = mapColumns(['נושא', 'רפרנט', 'ועד"ש', 'משהו אחר']);
    expect(m.map((x) => x.field)).toEqual(['title', 'lead_referent', 'committee_date', undefined]);
  });
  it('proposes indicators ordered from tool to goal, with domain templates when relevant', () => {
    const d = proposeIndicators({ id: 'x', title: 'פתיחת שוק החלב לתחרות בייבוא' });
    const keys = d.map((x) => x.payload.template);
    expect(keys).toContain('competitors');
    expect(keys.indexOf('staff')).toBeLessThan(keys.indexOf('realization'));
  });
});

describe('importer staging', () => {
  it('parses quoted CSV and TSV', () => {
    expect(parseDelimited('a,"b,c",d\n1,2,3')).toEqual([['a', 'b,c', 'd'], ['1', '2', '3']]);
    expect(parseDelimited('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('parses dates and leaves text dates alone', () => {
    expect(parseDate('15.12.26')).toBe('2026-12-15');
    expect(parseDate('אמצע דצמבר')).toBeUndefined();
  });
  it('flags every planted fault in the legacy sample, keeping originals', () => {
    const t = buildSeed();
    const { rows } = stage(LEGACY_SAMPLE, 'legacy.xlsx', 'b1', { items: t.legislative_items, people: t.people, cycleYears: [2027, 2028] });
    const kinds = rows.flatMap((r) => r.issues.map((i) => i.kind));
    for (const k of ['suspicious_date', 'date_as_text', 'partial_name', 'duplicate', 'formula', 'colour']) expect(kinds).toContain(k);
    expect(rows[0].origin.committee_date.original).toBe('15.12.2025');
    expect(rows[0].origin.committee_date.suspicious).toBeDefined();
    expect(rows[0].match).toBe('it01');
    expect(rows.every((r) => r.action === 'pending')).toBe(true);
  });
});

describe('local storage', () => {
  it('only touches keys with the l360. prefix', () => {
    localStorage.setItem('other-app', 'keep');
    writeJSON('l360.x', 1);
    clearOwnKeys();
    expect(localStorage.getItem('other-app')).toBe('keep');
    expect(localStorage.getItem('l360.x')).toBeNull();
    expect(() => writeJSON('nope', 1)).not.toThrow();
    expect(localStorage.getItem('nope')).toBeNull();
  });
  it('saves and restores the demo database', () => {
    const t = buildSeed();
    t.legislative_items[0].title = 'נשמר';
    saveDb(t, [], 3);
    expect(loadDb(buildSeed, 3).data.legislative_items[0].title).toBe('נשמר');
    expect(loadDb(buildSeed, 4).restored).toBe(false);
    clearOwnKeys();
  });
});
