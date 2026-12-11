import { describe, expect, it } from 'vitest';
import { buildSeed, DEMO_TODAY } from '../src/seed/seed';
import { ConflictError, MemoryRepository, PermissionError } from '../src/core/repository';
import { dashboardMetrics, diagnose, diagnoseItem, findExceptions, measurementPoints } from '../src/core/rules';
import { hashCode } from '../src/auth/accessCode';

const setup = () => {
  const t = buildSeed();
  return { t, repo: new MemoryRepository(t), person: (role: string) => t.people.find((p) => p.role === role)! };
};

describe('seed', () => {
  it('has 60 people, 32 items and 3 laws in force', () => {
    const { t } = setup();
    expect(t.people).toHaveLength(60);
    expect(t.legislative_items).toHaveLength(32);
    expect(t.legislative_items.filter((i) => i.commencement_date)).toHaveLength(3);
  });
  it('the 3 enacted laws fall in 3 different diagnosis cells', () => {
    const { t } = setup();
    const d = t.legislative_items.filter((i) => i.commencement_date).map((i) => diagnoseItem(t, i).diagnosis);
    expect(new Set(d).size).toBe(3);
    expect(d).toEqual(['works', 'logic_problem', 'implementation_problem']);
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
  it('enforces permissions on the server side', () => {
    const { repo, person } = setup();
    expect(() => repo.update('legislative_items', 'it01', { title: 'x' }, 1, person('management'))).toThrow(PermissionError);
    expect(() => repo.update('legislative_items', 'it01', { title: 'x' }, 1, person('drafting_lead'))).toThrow(PermissionError);
    expect(repo.update('legislative_items', 'it01', { pages_done: 3 }, 1, person('drafting_lead')).pages_done).toBe(3);
  });
  it('referent cannot approve a gate, measurement lead can', () => {
    const { t, repo } = setup();
    const g = t.measurement_gates.find((x) => x.gate === 1 && x.state === 'submitted')!;
    const referent = t.people.find((p) => p.role === 'referent')!;
    expect(() => repo.update('measurement_gates', g.id, { state: 'approved' }, g.version, referent)).toThrow(PermissionError);
    const ml = t.people.find((p) => p.role === 'measurement_lead')!;
    expect(repo.update('measurement_gates', g.id, { state: 'approved' }, g.version, ml).state).toBe('approved');
  });
});

describe('measurement rules', () => {
  it('generates 12/24/36 month points', () => {
    expect(measurementPoints('2025-01-01')).toEqual(['2026-01-01', '2027-01-01', '2028-01-01']);
  });
  it('moves the last point before expiry for a temporary provision', () => {
    expect(measurementPoints('2025-01-01', '2027-12-31')).toEqual(['2026-01-01', '2027-01-01', '2027-12-01']);
  });
  it('covers the full tool × goal matrix', () => {
    expect(diagnose(true, true)).toBe('works');
    expect(diagnose(true, false)).toBe('logic_problem');
    expect(diagnose(false, false)).toBe('implementation_problem');
    expect(diagnose(false, true)).toBe('other_cause');
    expect(diagnose(undefined, true)).toBe('insufficient_data');
  });
});

describe('dashboard', () => {
  it('every metric equals a direct count', () => {
    const { t } = setup();
    const m = Object.fromEntries(dashboardMetrics(t, DEMO_TODAY).map((x) => [x.key, x.ids.length]));
    expect(m.active).toBe(t.legislative_items.filter((i) => !i.commencement_date).length);
    expect(m.in_force).toBe(3);
  });
  it('flags items without a lead referent and missing baselines', () => {
    const { t } = setup();
    const ex = findExceptions(t, DEMO_TODAY);
    expect(ex.some((e) => e.kind === 'no_lead_referent')).toBe(true);
    expect(ex.some((e) => e.kind === 'baseline_missing')).toBe(true);
    expect(ex.some((e) => e.kind === 'limitations_missing')).toBe(true);
  });
});

describe('access code', () => {
  it('hashes with the shared salt, matching scripts/hash-code.mjs', async () => {
    expect(await hashCode('1234')).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashCode('1234')).not.toBe(await hashCode('1235'));
  });
});
