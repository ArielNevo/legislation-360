import { describe, expect, it } from 'vitest';
import { buildSeed } from '../src/seed/seed';
import { DEMO_TODAY } from '../src/config/settings';
import { MemoryRepository } from '../src/core/repository';
import { analysis, businessDaysBetween, canMove, currentStage, daysInStage, distributionSla, pagesEffect, rounds, spans, totalsByStage } from '../src/core/decisions';
import { aggregate, cardProblems, cardStatus, effective, gateOpen, newCard } from '../src/core/anchors';
import { handle, type Store } from '../src/core/server';
import { addDays } from '../src/core/rules';
import type { AnchorCard, AuditEntry, Decision, Person, Tables } from '../src/core/types';

const T = DEMO_TODAY; // 2026-12-11
const at = (d: number) => addDays(T, d);
const setup = () => {
  const t = buildSeed();
  const repo = new MemoryRepository(t, { today: T, now: () => '2026-12-11T09:00:00.000Z' });
  const by = (role: string) => t.people.find((p) => p.role === role)!;
  return { t, repo, by };
};
const dec = (log: [Decision['stage'], number][], x: Partial<Decision> = {}): Decision => ({
  id: 'd', version: 1, created_at: '', updated_at: '', cycle_id: 'cy2027', number: '1', title: 't', page: 1, kind: 'program', group: 'fiscal', budget_linked: false,
  stage_log: log.map(([stage, d]) => ({ stage: stage!, date: at(d) })), stage: log.at(-1)?.[0], ...x,
});

describe('decision process: time in stage and rounds (calendar days)', () => {
  it('computes days per stage and the running current stage', () => {
    const d = dec([['received', -10], ['distributed', -8], ['awaiting_treasury', -3]]);
    expect(spans(d, T).map((s) => s.days)).toEqual([2, 5, 3]);
    expect(daysInStage(d, T)).toBe(3);
    expect(currentStage(d)).toBe('awaiting_treasury');
    expect(totalsByStage(d, T)).toMatchObject({ received: 2, distributed: 5, awaiting_treasury: 3 });
  });
  it('round 1 has 4 days, round 2 has 3 days; statuses on time / late / overdue / due soon', () => {
    const d = dec([['received', -20], ['distributed', -18], ['awaiting_treasury', -13], ['distributed', -4]]);
    const r = rounds(d, T);
    expect(r[0]).toMatchObject({ n: 1, allowed: 4, took: 5, status: 'late' });
    expect(r[1]).toMatchObject({ n: 2, allowed: 3, status: 'overdue', daysLeft: -1 });
    expect(rounds(dec([['received', -5], ['distributed', -4]]), T)[0]).toMatchObject({ status: 'due_soon', daysLeft: 0 });
    expect(rounds(dec([['received', -5], ['distributed', -3]]), T)[0].status).toBe('due_soon');
    expect(rounds(dec([['received', -5], ['distributed', -1]]), T)[0].status).toBe('open');
    expect(rounds(dec([['received', -9], ['distributed', -8], ['awaiting_treasury', -4]]), T)[0].status).toBe('on_time');
  });
  it('distribution SLA from the Treasury memo, and page effectiveness', () => {
    // Business days (Sun–Thu). 2026-11-29 is a Sunday; 2026-12-05 a Saturday.
    expect(distributionSla(dec([['received', -11], ['distributed', -6]], { memo_date: at(-12) }))).toMatchObject({ days: 4, ok: false });
    expect(distributionSla(dec([['received', -5], ['distributed', -4]], { memo_date: at(-5) }))).toMatchObject({ days: 1, ok: true });
    // Memo on Thursday, distributed on Sunday: one business day — on time.
    expect(businessDaysBetween('2026-12-03', '2026-12-06')).toBe(1);
    expect(businessDaysBetween('2026-12-03', '2026-12-03')).toBe(0);
    expect(businessDaysBetween('2026-12-03', '2026-12-07')).toBe(2);
    expect(pagesEffect(dec([], { pages_received: 20, pages_submitted: 15 }))).toMatchObject({ delta: -5, pct: -25 });
    expect(pagesEffect(dec([], { pages_received: 20 })).pct).toBeUndefined();
  });
  it('analysis over the seed shows every stage, overdue rounds and anchor coverage', () => {
    const { t } = setup();
    const a = analysis(t.decisions, t.anchor_cards, T);
    expect(a.total).toBe(27);
    for (const s of ['received', 'distributed', 'awaiting_treasury', 'done'] as const) expect(a.byStage[s]).toBeGreaterThan(0);
    expect(a.overdue.length).toBeGreaterThan(0);
    expect(a.dueSoon.length).toBeGreaterThan(0);
    expect(a.round1.closed).toBeGreaterThan(0);
    expect(a.pages.measured).toBeGreaterThan(0);
    expect(a.measurement.complete + a.measurement.partial + a.measurement.none).toBe(27);
  });
});

describe('who may move a decision', () => {
  const p = (role: Person['role'], id = 'x'): Person => ({ id, version: 1, created_at: '', updated_at: '', name: 'n', role, unit: 'u' });
  it('lead distributes; the assigned referent answers; the Treasury only answers back', () => {
    expect(canMove(p('arrangements_lead'), { stage: 'received' }, 'distributed')).toBe(true);
    expect(canMove(p('referent', 'r1'), { stage: 'received', referent_id: 'r1' }, 'distributed')).toBe(false);
    expect(canMove(p('referent', 'r1'), { stage: 'distributed', referent_id: 'r1' }, 'awaiting_treasury')).toBe(true);
    expect(canMove(p('referent', 'r2'), { stage: 'distributed', referent_id: 'r1' }, 'awaiting_treasury')).toBe(false);
    expect(canMove(p('treasury'), { stage: 'awaiting_treasury' }, 'distributed')).toBe(true);
    expect(canMove(p('treasury'), { stage: 'awaiting_treasury' }, 'done')).toBe(false);
    // The assigned referent may close the decision from either open stage; another referent may not.
    expect(canMove(p('referent', 'r1'), { stage: 'distributed', referent_id: 'r1' }, 'done')).toBe(true);
    expect(canMove(p('referent', 'r1'), { stage: 'awaiting_treasury', referent_id: 'r1' }, 'done')).toBe(true);
    expect(canMove(p('referent', 'r2'), { stage: 'awaiting_treasury', referent_id: 'r1' }, 'done')).toBe(false);
    expect(canMove(p('referent', 'r1'), { stage: 'done', referent_id: 'r1' }, 'distributed')).toBe(false);
    expect(canMove(p('treasury'), { stage: 'distributed' }, 'awaiting_treasury')).toBe(false);
    expect(canMove(p('arrangements_lead'), { stage: 'received' }, 'done')).toBe(false); // not an allowed move
  });
});

describe('decision writes through the Repository (server-enforced)', () => {
  it('the Treasury creates a decision that starts as "received", and cannot touch other tables', () => {
    const { repo, by } = setup();
    const tr = by('treasury');
    const d = repo.create('decisions', { cycle_id: 'cy2027', number: '99', title: 'החלטה חדשה (דמה)', page: 40, booklet: 'חוברת א׳', kind: 'efficiency', group: 'fiscal', budget_linked: true, memo_date: at(-1), stage: 'received', stage_log: [{ stage: 'received', date: T, by: tr.id }] } as never, tr);
    expect(d.stage).toBe('received');
    expect(() => repo.create('decisions', { cycle_id: 'cy2027', number: '98', title: 'x', page: 1, kind: 'program', group: 'fiscal', budget_linked: false, stage: 'distributed', stage_log: [{ stage: 'received', date: at(-1) }, { stage: 'distributed', date: T }] } as never, tr)).toThrow();
    const it = repo.tables().legislative_items[0];
    expect(() => repo.update('legislative_items', it.id, { title: 'x' }, it.version, tr)).toThrow(/הרשאה/);
    expect(() => repo.create('anchor_cards', newCard('dec1', tr.id) as never, tr)).toThrow(/הרשאה/);
  });
  it('the Treasury cannot edit basic fields after distribution, but can answer a round', () => {
    const { repo, t, by } = setup();
    const tr = by('treasury');
    const dist = t.decisions.find((d) => d.stage === 'distributed')!;
    expect(() => repo.update('decisions', dist.id, { title: 'שונה' }, dist.version, tr)).toThrow(/הרשאה/);
    const wait = t.decisions.find((d) => d.stage === 'awaiting_treasury')!;
    const r = repo.update('decisions', wait.id, { stage: 'distributed', stage_log: [...wait.stage_log!, { stage: 'distributed', date: T, by: tr.id }], treasury_note: 'תשובות האוצר צורפו' }, wait.version, tr);
    expect(r.stage).toBe('distributed');
    expect(() => repo.update('decisions', r.id, { stage: 'done', stage_log: [...r.stage_log!, { stage: 'done', date: T }] }, r.version, tr)).toThrow();
  });
  it('the assigned referent sends comments; another referent cannot; history is append-only', () => {
    const { repo, t, by } = setup();
    const d = t.decisions.find((x) => x.stage === 'distributed' && x.referent_id)!;
    const me = t.people.find((p) => p.id === d.referent_id)!;
    const other = t.people.find((p) => p.role === 'referent' && p.id !== me.id)!;
    const next = { stage: 'awaiting_treasury' as const, stage_log: [...d.stage_log!, { stage: 'awaiting_treasury' as const, date: T, by: me.id }] };
    expect(() => repo.update('decisions', d.id, next, d.version, other)).toThrow(/הרשאה/);
    expect(() => repo.update('decisions', d.id, { complexity: 'high' }, d.version, me)).toThrow(/הרשאה/);
    const forged = { stage: 'awaiting_treasury' as const, stage_log: [{ ...d.stage_log![0], date: at(-1) }, ...d.stage_log!.slice(1), { stage: 'awaiting_treasury' as const, date: T }] };
    expect(() => repo.update('decisions', d.id, forged, d.version, me)).toThrow(/היסטוריית/);
    expect(() => repo.update('decisions', d.id, { stage: 'awaiting_treasury', stage_log: [...d.stage_log!, { stage: 'awaiting_treasury', date: at(3) }] }, d.version, me)).toThrow(/עתידי/);
    expect(repo.update('decisions', d.id, next, d.version, me).stage).toBe('awaiting_treasury');
  });
  it('distribution requires a referent; page counts are validated', () => {
    const { repo, t, by } = setup();
    const lead = by('arrangements_lead');
    const d = t.decisions.find((x) => x.stage === 'received' && !x.referent_id)!;
    expect(() => repo.update('decisions', d.id, { stage: 'distributed', stage_log: [...d.stage_log!, { stage: 'distributed', date: T, by: lead.id }] }, d.version, lead)).toThrow(/רפרנט/);
    expect(() => repo.update('decisions', d.id, { pages_received: -3 }, d.version, lead)).toThrow(/עמודים/);
  });
});

describe('review fixes: signed, dated stage entries; memo date; new decisions', () => {
  it('a referent cannot backdate or sign as someone else; the lead may backdate', () => {
    const { repo, t, by } = setup();
    const d = t.decisions.find((x) => x.stage === 'distributed' && x.referent_id)!;
    const me = t.people.find((p) => p.id === d.referent_id)!;
    const add = (e: { date: string; by: string }) => ({ stage: 'awaiting_treasury' as const, stage_log: [...d.stage_log!, { stage: 'awaiting_treasury' as const, ...e }] });
    expect(() => repo.update('decisions', d.id, add({ date: d.stage_log!.at(-1)!.date, by: me.id }), d.version, me)).toThrow(/של היום/);
    expect(() => repo.update('decisions', d.id, add({ date: T, by: 'p01' }), d.version, me)).toThrow(/נחתמת/);
    const lead = by('arrangements_lead');
    expect(repo.update('decisions', d.id, add({ date: d.stage_log!.at(-1)!.date, by: lead.id }), d.version, lead).stage).toBe('awaiting_treasury');
  });
  it('the Treasury cannot backdate its answer, a memo date after receipt is rejected, and a new decision needs a stage', () => {
    const { repo, t, by } = setup();
    const tr = by('treasury');
    const w = t.decisions.find((x) => x.stage === 'awaiting_treasury')!;
    expect(() => repo.update('decisions', w.id, { stage: 'distributed', stage_log: [...w.stage_log!, { stage: 'distributed', date: w.stage_log!.at(-1)!.date, by: tr.id }] }, w.version, tr)).toThrow(/של היום/);
    const base = { cycle_id: 'cy2027', number: '90', title: 'x', page: 2, kind: 'program', group: 'fiscal', budget_linked: false };
    expect(() => repo.create('decisions', base as never, tr)).toThrow(/נפתחת/);
    expect(() => repo.create('decisions', { ...base, memo_date: T, stage: 'received', stage_log: [{ stage: 'received', date: at(-3), by: tr.id }] } as never, tr)).toThrow();
    const r = t.decisions.find((x) => x.stage === 'received')!;
    expect(() => repo.update('decisions', r.id, { memo_date: T }, r.version, tr)).toThrow(/אחרי קבלת/);
  });
});

describe('four anchors with guards', () => {
  const { t } = setup();
  const card = (id: string) => t.anchor_cards.find((c) => c.id === id)!;
  it('the implementation gate caps impact and policy at 2 below 70% of milestones', () => {
    const c = card('ac3');
    expect(gateOpen(c)).toBe(false);
    expect(effective(c, 'impact')).toMatchObject({ raw: 3, score: 2, capped: ['gate'] });
    expect(effective(c, 'service').capped).toEqual([]);
    expect(effective(c, 'economic').score).toBeUndefined(); // not measured is not zero
  });
  it('a red balancing gauge blocks a 4; certainty D blocks 4 and 0; scores 0/1 need an explanation card', () => {
    const base = card('ac1');
    const c: AnchorCard = { ...base, anchors: { ...base.anchors, service: { ...base.anchors.service, score: 4, balancing_status: 'red' }, economic: { ...base.anchors.economic, score: 0, certainty: 'D' } } };
    expect(effective(c, 'service')).toMatchObject({ score: 3, capped: ['balancing'] });
    expect(effective(c, 'economic')).toMatchObject({ score: 1, capped: ['certainty'], needsExplain: true, explained: false });
    expect(effective(card('ac2'), 'policy')).toMatchObject({ score: 1, needsExplain: true, explained: true });
  });
  it('aggregate only with every anchor measured and average certainty B or better', () => {
    expect(aggregate(card('ac1')).value).toBeCloseTo(2.8, 1);
    expect(aggregate(card('ac2')).value).toBe(1.8); // deterrence weights 15/30/15/40, average certainty exactly B
    expect(aggregate(card('ac3')).reason).toMatch(/לא כל העוגנים/);
    // a red score without an explanation card withholds the aggregate
    const c1 = card('ac1');
    expect(aggregate({ ...c1, anchors: { ...c1.anchors, policy: { ...c1.anchors.policy, score: 1 } } }).reason).toMatch(/כרטיס הסבר/);
    // no milestones = implementation unknown: gate closed, no aggregate
    const c0 = { ...c1, gate_total: 0, gate_done: 0, anchors: { ...c1.anchors, impact: { ...c1.anchors.impact, score: 4 as const } } };
    expect(effective(c0, 'impact')).toMatchObject({ score: 2, capped: ['gate'] });
    expect(aggregate(c0).value).toBeUndefined();
  });
  it('status and checklist', () => {
    expect(cardStatus(card('ac1')).state).toBe('complete');
    expect(cardStatus(card('ac4')).state).toBe('partial');
    expect(cardStatus(undefined).state).toBe('none');
    expect(cardProblems(card('ac4'), { soft: true }).join(' ')).toMatch(/שער יישום/);
  });
  it('validation blocks bad values and a second card per decision; only the CDO unit writes', () => {
    const { repo, by } = setup();
    const ml = by('measurement_lead');
    expect(() => repo.create('anchor_cards', newCard('dec4', ml.id) as never, ml)).toThrow(/כבר יש/);
    const c = repo.create('anchor_cards', newCard('dec2', ml.id) as never, ml);
    expect(() => repo.update('anchor_cards', c.id, { gate_done: 5 }, c.version, ml)).toThrow(/אבני דרך/);
    expect(() => repo.update('anchor_cards', c.id, { anchors: { ...c.anchors, service: { indicator: 'x', score: 7 as never, certainty: 'B' } } }, c.version, ml)).toThrow(/0 ל-4/);
    expect(() => repo.update('anchor_cards', c.id, { mechanism: 'deterrence' }, c.version, by('arrangements_lead'))).toThrow(/הרשאה/);
    expect(repo.update('anchor_cards', c.id, { mechanism: 'deterrence' }, c.version, ml).mechanism).toBe('deterrence');
  });
});

describe('server: Treasury sees only what it needs', () => {
  it('snapshot holds decisions and anchor cards (read only) but no items, tasks or audit of other tables', () => {
    const data = buildSeed();
    let saved = JSON.stringify({ data, audit: [{ id: 'a1', table: 'legislative_items', row_id: 'it01', field: 'title', old_value: 'a', new_value: 'b', actor_id: 'p01', at: '', via: 'direct' }] as AuditEntry[] });
    const store: Store = { load: () => JSON.parse(saved), save: (d: Tables, a: AuditEntry[]) => { saved = JSON.stringify({ data: d, audit: a }); } };
    const tr = data.people.find((p) => p.role === 'treasury')!;
    const r = handle(store, { kind: 'snapshot' }, 'tr@example.test', { 'tr@example.test': tr.id }, T);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data!.decisions.length).toBe(30);
    expect(r.data!.anchor_cards.length).toBeGreaterThan(0); // approved: the Treasury may view the CDO cards (read only)
    expect(r.data!.people.length).toBeLessThan(data.people.length);
    expect(r.data!.people.every((p) => p.unit === '')).toBe(true);
    expect(r.data!.legislative_items).toHaveLength(0);
    expect(r.data!.tasks).toHaveLength(0);
    expect(r.audit).toHaveLength(0);
  });
});
