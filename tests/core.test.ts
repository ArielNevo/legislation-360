import { describe, expect, it } from 'vitest';
import { buildSeed } from '../src/seed/seed';
import { DEMO_TODAY, THRESHOLDS } from '../src/config/settings';
import { ConflictError, MemoryRepository, PermissionError, ValidationError } from '../src/core/repository';
import {
  activeUnits, addMonths, diagnose, diagnoseItem, findExceptions, measurementPoints, measurementSchedule, severityDistribution, workUnits,
} from '../src/core/rules';
import { computeAll, METRICS } from '../src/config/metrics';
import { gateReadiness, indicatorProblems } from '../src/core/validation';
import { cardChecklist, monitoringPlan, proportionality, roi, suggestCounterfactual, toMeddadin } from '../src/core/measurement';
import { hashCode } from '../src/auth/accessCode';
import type { Person } from '../src/core/types';

const setup = () => {
  const t = buildSeed();
  const repo = new MemoryRepository(t, { today: DEMO_TODAY, now: () => '2026-12-11T09:00:00.000Z' });
  return { t, repo, person: (role: string) => t.people.find((p) => p.role === role)! };
};

describe('seed', () => {
  it('has 62 people (2 from the Treasury), 32 items and 3 laws in force', () => {
    const { t } = setup();
    expect(t.people).toHaveLength(62);
    expect(t.legislative_items).toHaveLength(32);
    expect(t.legislative_items.filter((i) => i.commencement_date)).toHaveLength(3);
  });
  it('the 3 enacted laws fall in 3 different diagnosis cells', () => {
    const { t } = setup();
    const d = t.legislative_items.filter((i) => i.commencement_date).map((i) => diagnoseItem(t, i).diagnosis);
    expect(d).toEqual(['works', 'logic_problem', 'implementation_problem']);
  });
  it('contains no real-looking email addresses', () => {
    expect(JSON.stringify(buildSeed())).not.toMatch(/@[a-z0-9-]+\.(gov|co|com|org)\.?/i);
  });
});

describe('repository', () => {
  it('versions every write and logs each changed field', () => {
    const { repo, person } = setup();
    const lead = person('arrangements_lead');
    const it0 = repo.get('legislative_items', 'it01')!;
    const next = repo.update('legislative_items', 'it01', { title: 'חדש', pages_done: 5 }, it0.version, lead);
    expect(next.version).toBe(it0.version + 1);
    expect(repo.audit().filter((a) => a.row_id === 'it01').map((a) => a.field).sort()).toEqual(['pages_done', 'title']);
  });
  it('rejects a stale write with a conflict', () => {
    const { repo, person } = setup();
    const lead = person('arrangements_lead');
    repo.update('legislative_items', 'it01', { title: 'א' }, 1, lead);
    expect(() => repo.update('legislative_items', 'it01', { title: 'ב' }, 1, lead)).toThrow(ConflictError);
  });
  it('soft-deletes only', () => {
    const { t, repo, person } = setup();
    repo.softDelete('tasks', t.tasks[0].id, 1, person('admin'));
    expect(repo.get('tasks', t.tasks[0].id)).toBeUndefined();
    expect(t.tasks[0].deleted_at).toBeDefined();
  });
  it('undo restores the previous values as a new audited change', () => {
    const { repo, person } = setup();
    const lead = person('arrangements_lead');
    const before = repo.get('legislative_items', 'it02')!.title;
    repo.update('legislative_items', 'it02', { title: 'שינוי' }, 1, lead);
    repo.undo(repo.lastAuditIds(), lead);
    expect(repo.get('legislative_items', 'it02')!.title).toBe(before);
    expect(repo.audit().some((a) => a.via === 'undo')).toBe(true);
  });
});

describe('permissions (enforced in the repository)', () => {
  it('management is read-only; drafting lead edits drafting fields only', () => {
    const { repo, person } = setup();
    expect(() => repo.update('legislative_items', 'it01', { title: 'x' }, 1, person('management'))).toThrow(PermissionError);
    expect(() => repo.update('legislative_items', 'it01', { title: 'x' }, 1, person('drafting_lead'))).toThrow(PermissionError);
    expect(repo.update('legislative_items', 'it01', { pages_done: 3 }, 1, person('drafting_lead')).pages_done).toBe(3);
  });
  it('a referent may edit only items they lead', () => {
    const { t, repo } = setup();
    const item = t.legislative_items.find((i) => i.lead_referent_id && !i.commencement_date)!;
    const owner = t.people.find((p) => p.id === item.lead_referent_id)!;
    const other = t.people.find((p) => p.role === 'referent' && !t.legislative_items.some((i) => i.lead_referent_id === p.id || i.drafter_id === p.id))!;
    const v = item.version;
    expect(() => repo.update('legislative_items', item.id, { coordination_status: 'dispute' }, v, other)).toThrow(PermissionError);
    expect(repo.update('legislative_items', item.id, { coordination_status: 'agreed' }, v, owner).coordination_status).toBe('agreed');
  });
  it('referent and arrangements lead cannot approve a gate; measurement lead can', () => {
    const { t, repo, person } = setup();
    const g = t.measurement_gates.find((x) => x.gate === 1 && x.state === 'submitted' && x.goal)!;
    const item = t.legislative_items.find((i) => i.id === g.item_id)!;
    const referent = t.people.find((p) => p.id === item.lead_referent_id) ?? person('referent');
    expect(() => repo.update('measurement_gates', g.id, { state: 'approved' }, g.version, referent)).toThrow(PermissionError);
    expect(() => repo.update('measurement_gates', g.id, { state: 'approved' }, g.version, person('arrangements_lead'))).toThrow(PermissionError);
    const ml = person('measurement_lead');
    expect(repo.update('measurement_gates', g.id, { state: 'approved', approver_id: ml.id, date: DEMO_TODAY }, g.version, ml).state).toBe('approved');
  });
  it('a closed cycle is locked except for measurement', () => {
    const { t, repo, person } = setup();
    const law = t.legislative_items.find((i) => i.id === 'law1')!;
    expect(() => repo.update('legislative_items', 'law1', { title: 'x' }, law.version, person('arrangements_lead'))).toThrow(PermissionError);
    const ml = person('measurement_lead');
    const obs = repo.create('observations', { indicator_id: 'i1a', date: '2026-12-01', value: 18, source: 'דמה', entered_by: ml.id }, ml);
    expect(obs.version).toBe(1);
  });
});

describe('validation', () => {
  it('rejects pages_done above pages_total and actual dates in the future', () => {
    const { t, repo, person } = setup();
    const lead = person('arrangements_lead');
    const it0 = t.legislative_items[0];
    expect(() => repo.update('legislative_items', it0.id, { pages_done: it0.pages_total + 1 }, 1, lead)).toThrow(ValidationError);
    const ms = t.milestones[0];
    expect(() => repo.update('milestones', ms.id, { actual: '2027-01-01' }, ms.version, lead)).toThrow(ValidationError);
  });
  it('enforces gate transitions: approved cannot go back to submitted', () => {
    const { t, repo, person } = setup();
    const g = t.measurement_gates.find((x) => x.state === 'approved' && x.gate === 1 && !t.legislative_items.find((i) => i.id === x.item_id)?.commencement_date)!;
    expect(() => repo.update('measurement_gates', g.id, { state: 'submitted' }, g.version, person('admin'))).toThrow(ValidationError);
  });
  it('a gate cannot be returned without a reason', () => {
    const { t, repo, person } = setup();
    const g = t.measurement_gates.find((x) => x.state === 'submitted')!;
    expect(() => repo.update('measurement_gates', g.id, { state: 'returned', reason: '' }, g.version, person('measurement_lead'))).toThrow(ValidationError);
  });
  it('gate 2 readiness requires a tool and a goal indicator with full cards', () => {
    const { t } = setup();
    const g2 = t.measurement_gates.find((g) => g.item_id === 'it05' && g.gate === 2)!;
    const problems = gateReadiness(g2, t);
    expect(problems.length).toBeGreaterThan(0);
    const missingLimits = t.indicators.find((i) => i.id === 'ia4')!;
    expect(indicatorProblems(missingLimits).join(' ')).toMatch(/מגבלות/);
  });
});

describe('measurement rules', () => {
  it('generates 12/24/36 month points', () => {
    expect(measurementPoints('2025-01-01')).toEqual(['2026-01-01', '2027-01-01', '2028-01-01']);
    expect(measurementSchedule('2025-01-01').map((p) => p.kind)).toEqual(['annual', 'interim', 'expost']);
  });
  it('a temporary provision is evaluated 6 months before expiry', () => {
    expect(measurementPoints('2025-01-01', '2027-12-31')).toEqual(['2026-01-01', '2027-01-01', '2027-06-30']);
  });
  it('addMonths clamps to the end of the month', () => {
    expect(addMonths('2027-12-31', -6)).toBe('2027-06-30');
    expect(addMonths('2025-01-31', 1)).toBe('2025-02-28');
  });
  it('covers the full tool × goal matrix', () => {
    expect(diagnose(true, true)).toBe('works');
    expect(diagnose(true, false)).toBe('logic_problem');
    expect(diagnose(false, false)).toBe('implementation_problem');
    expect(diagnose(false, true)).toBe('other_cause');
    expect(diagnose(undefined, true)).toBe('insufficient_data');
  });
  it('proportionality: 3 or more deep criteria means deep', () => {
    expect(proportionality({ a: 'deep', b: 'deep', c: 'deep', d: 'light' })).toBe('deep');
    expect(proportionality({ a: 'deep', b: 'deep', c: 'light', d: 'light' })).not.toBe('deep');
  });
  it('suggests a counterfactual method and a monitoring plan', () => {
    expect(suggestCounterfactual({ comparisonGroup: true, longSeries: false, individualData: false, fewUnits: false })).toBe('DiD');
    const plan = monitoringPlan('2027-07-01', '2029-12-31');
    expect(JSON.stringify(plan)).toContain('30.06.2029');
  });
  it('ROI applies partial attribution and is marked as an assumption', () => {
    const r = roi({ roi: { costs: [{ label: 'x', amount: 100, kind: 'budget' }], annual_benefit: 50, social_value_5y: 300, attribution: 0.5 } });
    expect(r.breakEvenMonths).toBe(48);
    expect(r.sroi).toBeCloseTo(1.5);
  });
  it('the example card passes most checks and exports to Meddadin JSON', () => {
    const { t } = setup();
    const card = t.measurement_cards[0];
    const inds = t.indicators.filter((i) => i.card_id === card.id);
    const checks = cardChecklist(card, inds);
    expect(checks.filter((c) => c.ok).length).toBeGreaterThanOrEqual(10);
    const json = toMeddadin(card, inds, t.indicator_targets);
    expect(json.indicators).toHaveLength(3);
  });
});

describe('dashboard metrics', () => {
  it('signs replace their parent chapter in work-unit counts', () => {
    const { t } = setup();
    const units = workUnits(t.legislative_items);
    expect(units.some((u) => u.id === 'it03')).toBe(false);
    expect(units.some((u) => u.id === 'it30')).toBe(true);
  });
  it('every metric equals a direct count', () => {
    const { t } = setup();
    const m = computeAll(t, DEMO_TODAY);
    expect(m.active.value).toBe(activeUnits(t).length);
    expect(m.in_force.value).toBe(3);
    expect(m.with_lead.ids.length).toBe(activeUnits(t).filter((i) => i.lead_referent_id).length);
    expect(m.disputes.value).toBe(activeUnits(t).filter((i) => i.coordination_status === 'dispute').length);
    for (const def of METRICS) expect(Number.isFinite(m[def.id].value)).toBe(true);
  });
  it('flags items without a lead referent and missing baselines with severities', () => {
    const { t } = setup();
    const ex = findExceptions(t, DEMO_TODAY);
    expect(ex.find((e) => e.kind === 'no_lead_referent')?.severity).toBe('critical');
    expect(ex.find((e) => e.kind === 'baseline_missing')?.severity).toBe('info');
    expect(ex.some((e) => e.kind === 'limitations_missing')).toBe(true);
  });
  it('reports the critical share (calibration check, not a hard rule)', () => {
    const { t } = setup();
    const d = severityDistribution(t, DEMO_TODAY);
    const total = d.critical + d.warning + d.info + d.none;
    expect(total).toBe(activeUnits(t).length);
    // Recorded in qa/ for calibration with the user; thresholds are not tuned here.
    expect(d.critical / total).toBeLessThan(1);
    expect(THRESHOLDS.criticalShareAlarm).toBe(0.3);
  });
});

describe('access code', () => {
  it('hashes with the shared salt, matching scripts/hash-code.mjs', async () => {
    expect(await hashCode('1234')).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashCode('1234')).not.toBe(await hashCode('1235'));
  });
});

export type { Person };

describe('review fixes H1–H3, M4', () => {
  it('H1: an origin-only patch is rejected', () => {
    const { repo, person } = setup();
    const lead = person('arrangements_lead');
    const it0 = repo.get('legislative_items', 'it01')!;
    expect(() => repo.update('legislative_items', 'it01', { origin: { title: { source: 'x' } } } as never, it0.version, lead)).toThrow(PermissionError);
  });
  it('H2: arrangements_lead cannot create an approved gate; referent cannot create items or foreign tasks', () => {
    const { t, repo, person } = setup();
    const lead = person('arrangements_lead');
    expect(() => repo.create('measurement_gates', { item_id: 'it01', gate: 2, state: 'approved' } as never, lead)).toThrow(PermissionError);
    const referent = person('referent');
    expect(() => repo.create('legislative_items', { title: 'x' } as never, referent)).toThrow(PermissionError);
    const mine = new Set(t.assignments.filter((a) => a.person_id === referent.id).map((a) => a.item_id));
    const foreign = t.legislative_items.find((i) => !mine.has(i.id) && i.lead_referent_id !== referent.id)!;
    expect(() => repo.create('tasks', { item_id: foreign.id, title: 'x', owner_id: referent.id, due: '2027-01-01', status: 'open' } as never, referent)).toThrow(PermissionError);
  });
  it('H3: a well-formed unused client id is kept', () => {
    const { repo, person } = setup();
    const lead = person('arrangements_lead');
    const row = repo.create('tasks', { id: 'tsk_client01', item_id: 'it01', title: 'x', owner_id: lead.id, due: '2027-01-01', status: 'open' } as never, lead);
    expect(row.id).toBe('tsk_client01');
  });
  it('M4: the 10-indicator cap is enforced in the repository', () => {
    const { t, repo, person } = setup();
    const admin = person('admin');
    const tmpl = t.indicators.find((i) => i.item_id && !i.deleted_at)!;
    const count = () => t.indicators.filter((i) => i.item_id === tmpl.item_id && !i.deleted_at).length;
    const { id: _id, version: _v, created_at: _c, updated_at: _u, ...base } = tmpl;
    let n = 0;
    expect(() => {
      while (count() < 11 && n++ < 12) repo.create('indicators', { ...base, code: `X-${n}`, core: false } as never, admin);
    }).toThrow(ValidationError);
    expect(repo.list('indicators').filter((i) => i.item_id === tmpl.item_id).length).toBe(10);
  });
});

describe('review fixes M5, M7', () => {
  it('M7: time-to-close matches an open and a close on the same exception', async () => {
    const { usageSummary } = await import('../src/core/telemetry');
    const s = usageSummary([
      { t: '2026-12-11T09:00:00.000Z', role: 'referent', screen: 'mine', event: 'exception_open', detail: 'task_overdue:it04' },
      { t: '2026-12-11T09:30:00.000Z', role: 'referent', screen: 'mine', event: 'exception_closed', detail: 'task_overdue:it04' },
    ]);
    expect(s.medianMinutesToClose).toBe(30);
  });
  it('M5: the approver-blocks metric uses the coordination screen definition', async () => {
    const { approverBlockedIds } = await import('../src/core/rules');
    const { t } = setup();
    expect(computeAll(t, DEMO_TODAY).approver_blocks.value).toBe(approverBlockedIds(t).length);
  });
});

describe('review fixes L1, L4, L6', () => {
  it('L1: impossible dates are rejected, not shifted', async () => {
    const { parseDate } = await import('../src/core/importer');
    expect(parseDate('31.02.2026')).toBeUndefined();
    expect(parseDate('2026-02-31')).toBeUndefined();
    expect(parseDate('28.02.2026')).toBe('2026-02-28');
  });
  it('L4: CSV export neutralises formulas', async () => {
    const { toCSV } = await import('../src/ui/kit');
    expect(toCSV([['=1+1', '@x', 'ok', 5]])).toBe("'=1+1,'@x,ok,5");
  });
  it('L6: an unauthorised stale write gets a permission error, not a conflict', () => {
    const { repo, person } = setup();
    expect(() => repo.update('legislative_items', 'it01', { title: 'x' }, 999, person('management'))).toThrow(PermissionError);
  });
});

describe('verifier findings N1–N4, H2 gates, M4 groups, M3 seed', () => {
  it('N2: id and created_at cannot be patched', () => {
    const { repo, person } = setup();
    const lead = person('arrangements_lead');
    const it0 = repo.get('legislative_items', 'it01')!;
    expect(() => repo.update('legislative_items', 'it01', { id: 'it_hijack' } as never, it0.version, lead)).toThrow(PermissionError);
    expect(() => repo.update('legislative_items', 'it01', { created_at: '2020-01-01' } as never, it0.version, lead)).toThrow(PermissionError);
  });
  it('N3: provenance cannot be attached to a direct create', () => {
    const { repo, person } = setup();
    const lead = person('arrangements_lead');
    expect(() => repo.create('tasks', { item_id: 'it01', title: 'x', owner_id: lead.id, due: '2027-01-01', status: 'open', origin: { title: { original: 'F', source: 'x' } } } as never, lead)).toThrow(PermissionError);
  });
  it('N4: undo does not overwrite a later change by someone else', () => {
    const { repo, person } = setup();
    const lead = person('arrangements_lead'), admin = person('admin');
    const a = repo.get('legislative_items', 'it01')!;
    repo.update('legislative_items', 'it01', { pages_done: 1 }, a.version, lead);
    const ids = repo.lastAuditIds();
    const b = repo.get('legislative_items', 'it01')!;
    repo.update('legislative_items', 'it01', { pages_done: 2 }, b.version, admin);
    expect(() => repo.undo(ids, lead)).toThrow(ConflictError);
    expect(repo.get('legislative_items', 'it01')!.pages_done).toBe(2);
  });
  it('H2: gates are born not_started and unique per item', () => {
    const { repo, person } = setup();
    const ml = person('measurement_lead');
    expect(() => repo.create('measurement_gates', { item_id: 'it01', gate: 1, state: 'approved' } as never, ml)).toThrow();
    expect(() => repo.create('measurement_gates', { item_id: 'it01', gate: 1, state: 'not_started' } as never, ml)).toThrow(ValidationError);
  });
  it('M4: item and attached-card indicators share one cap; unassigned indicators are rejected', () => {
    const { t, repo, person } = setup();
    const admin = person('admin');
    const tmpl = t.indicators.find((i) => i.card_id === 'mc1')!;
    const { id: _i, version: _v, created_at: _c, updated_at: _u, item_id: _it, ...base } = tmpl;
    expect(() => repo.create('indicators', { ...base, card_id: undefined, core: false } as never, admin)).toThrow(ValidationError);
    expect(() => { for (let n = 0; n < 12; n++) repo.create('indicators', { ...base, code: `Y-${n}`, core: false } as never, admin); }).toThrow(ValidationError);
    const grp = t.indicators.filter((i) => !i.deleted_at && (i.item_id === 'it01' || i.card_id === 'mc1'));
    expect(grp.length).toBeLessThanOrEqual(10);
  });
  it('M3: the missing-baseline seed indicator exports no thresholds and no baseline date', () => {
    const { t } = setup();
    const ia4 = t.indicators.find((i) => i.id === 'ia4')!;
    expect(Number.isFinite(ia4.thresholds.red)).toBe(false);
    expect(ia4.baseline_date).toBeUndefined();
  });
});

describe('verification round 2 remainders', () => {
  it('N3: origin is refused with via ai_suggestion', () => {
    const { repo, person } = setup();
    const lead = person('arrangements_lead');
    expect(() => repo.create('tasks', { item_id: 'it01', title: 'x', owner_id: lead.id, due: '2027-01-01', status: 'open', origin: { title: { original: 'F', source: 'x' } } } as never, lead, 'ai_suggestion')).toThrow(PermissionError);
  });
  it('N4: undoing a create that someone else edited since is refused', () => {
    const { repo, person } = setup();
    const lead = person('arrangements_lead'), admin = person('admin');
    const k = repo.create('tasks', { item_id: 'it01', title: 'x', owner_id: lead.id, due: '2027-01-01', status: 'open' } as never, lead);
    const ids = repo.lastAuditIds();
    repo.update('tasks', k.id, { title: 'y' }, k.version, admin);
    expect(() => repo.undo(ids, lead)).toThrow(ConflictError);
    expect(repo.get('tasks', k.id)?.title).toBe('y');
  });
  it('H2: a gate cannot move to another item or change number', () => {
    const { t, repo, person } = setup();
    const admin = person('admin');
    const g = t.measurement_gates.find((x) => x.gate === 1 && !x.deleted_at)!;
    expect(() => repo.update('measurement_gates', g.id, { gate: 2 } as never, g.version, admin)).toThrow(ValidationError);
    expect(() => repo.update('measurement_gates', g.id, { item_id: 'it02' } as never, g.version, admin)).toThrow(ValidationError);
  });
  it('M4: indicators on a non-existent card or item are rejected', () => {
    const { t, repo, person } = setup();
    const admin = person('admin');
    const { id: _i, version: _v, created_at: _c, updated_at: _u, item_id: _it, ...base } = t.indicators.find((i) => i.card_id === 'mc1')!;
    expect(() => repo.create('indicators', { ...base, card_id: 'mc_bogus01' } as never, admin)).toThrow(ValidationError);
    expect(() => repo.create('indicators', { ...base, card_id: undefined, item_id: 'it_nope01' } as never, admin)).toThrow(ValidationError);
  });
});

describe('M4 card move', () => {
  it('attaching a card cannot push an item over the cap', () => {
    const { t, repo, person } = setup();
    const admin = person('admin');
    const { id: _ci, version: _cv, created_at: _cc, updated_at: _cu, item_id: _cit, ...card } = t.measurement_cards[0];
    const c = repo.create('measurement_cards', { ...card, item_id: undefined } as never, admin);
    const { id: _i, version: _v, created_at: _c, updated_at: _u, item_id: _it, card_id: _cd, ...base } = t.indicators.find((i) => i.card_id === 'mc1')!;
    repo.create('indicators', { ...base, card_id: c.id, code: 'Z-0', core: false } as never, admin);
    const grp = () => t.indicators.filter((i) => !i.deleted_at && (i.item_id === 'it01' || i.card_id === 'mc1')).length;
    for (let n = 1; grp() < 10; n++) repo.create('indicators', { ...base, item_id: 'it01', code: `Z-${n}`, core: false } as never, admin);
    const cur = repo.get('measurement_cards', c.id)!;
    expect(() => repo.update('measurement_cards', c.id, { item_id: 'it01' } as never, cur.version, admin)).toThrow(ValidationError);
  });
});
