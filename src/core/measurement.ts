// Measurement-card logic (pure): proportionality, monitoring plan, ROI, completeness and exports.
import type { Indicator, IndicatorTarget, MeasurementCard } from './types';
import { axisOf, INDICATOR_ORDER, isMissing } from './types';
import { addMonths } from './rules';
import { indicatorProblems } from './validation';
import { CDO_SIGNATURE, COUNTERFACTUAL } from '../config/measurement';
import { MEASUREMENT_SCHEDULE } from '../config/settings';

export type Level = 'light' | 'medium' | 'deep';

/** 3+ criteria at "deep" → deep (Swiss model). Otherwise 3+ at medium-or-deep → medium (TODO: לאשר), else light. */
export function proportionality(levels: Record<string, Level>): Level {
  const v = Object.values(levels);
  if (v.filter((l) => l === 'deep').length >= 3) return 'deep';
  if (v.filter((l) => l !== 'light').length >= 3) return 'medium';
  return 'light';
}

/** Suggest a counterfactual method from three yes/no facts about the intervention. */
export function suggestCounterfactual(f: { comparisonGroup: boolean; longSeries: boolean; individualData: boolean; fewUnits: boolean }): keyof typeof COUNTERFACTUAL {
  if (f.comparisonGroup) return 'DiD';
  if (f.individualData) return 'Matching';
  if (f.fewUnits) return 'SCM';
  return 'ITS';
}

/** Monitoring & evaluation timeline (part E). Baseline is mandatory before commencement. */
export function monitoringPlan(commencement?: string, expiry?: string) {
  if (!commencement) return [{ when: 'לפני התחילה', what: 'מדידת ערך בסיס לכל מדד (חובה)' }];
  const plan = [
    { when: `עד ${commencement.split('-').reverse().join('.')}`, what: 'מדידת ערך בסיס לכל מדד (חובה לפני התחילה)' },
    { when: addMonths(commencement, 12).split('-').reverse().join('.'), what: 'תצפית שנתית ראשונה' },
    { when: addMonths(commencement, MEASUREMENT_SCHEDULE.interimMonths).split('-').reverse().join('.'), what: 'ביקורת ביניים (דגם "מדידה מחדש")' },
    { when: `${addMonths(commencement, 36).split('-').reverse().join('.')}–${addMonths(commencement, 60).split('-').reverse().join('.')}`, what: 'הערכה בדיעבד מלאה בידי גוף עצמאי מגורם היישום' },
  ];
  if (expiry) {
    const pre = addMonths(expiry, -MEASUREMENT_SCHEDULE.temporaryLeadMonths);
    plan.push({ when: pre.split('-').reverse().join('.'), what: 'הוראת שעה: הערכה מחייבת 6 חודשים לפני הפקיעה, לפני כל החלטת הארכה' });
  }
  return plan;
}

export function roi(card: Pick<MeasurementCard, 'roi'>) {
  const cost = card.roi.costs.reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const attributed = (card.roi.annual_benefit || 0) * (card.roi.attribution ?? 1);
  const benefit5 = attributed * 5;
  return {
    cost,
    benefit5,
    roiPct: cost ? Math.round(((benefit5 - cost) / cost) * 100) : 0,
    sroi: cost ? Math.round(((card.roi.social_value_5y || 0) * (card.roi.attribution ?? 1) / cost) * 10) / 10 : 0,
    breakEvenMonths: attributed ? Math.round((cost / attributed) * 12) : undefined,
  };
}

/** Completeness checklist for a card (parts A–G + indicators). */
export function cardChecklist(card: MeasurementCard, inds: Indicator[]) {
  // Defensive: one malformed stored card must not break the page for everyone (SEC F4).
  const tx = (v: unknown) => (typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v)).trim();
  const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const core = inds.filter((i) => i.core), supp = inds.filter((i) => !i.core);
  const axes = new Set(inds.map((i) => axisOf(i.type)));
  const levels = new Set(inds.map((i) => i.type));
  return [
    { ok: !!tx(obj(card.identification).title) && !!tx(obj(card.identification).ministry), label: 'חלק א: זיהוי הפעילות (כותרת ומשרד אחראי לפחות)' },
    { ok: arr(card.problem_numbers).filter((n) => tx(n)).length >= 3, label: 'חלק ב: הצהרת בעיה עם 3 נתונים מספריים לפחות' },
    { ok: arr(card.goals).filter((g) => tx(g)).length >= 1, label: 'חלק ב: מטרה אחת לפחות' },
    { ok: Object.values(obj(card.chain)).every((v) => tx(v)), label: 'חלק ב: שרשרת האפקט מלאה (תשומות → השפעה)' },
    { ok: arr(card.assumptions).filter((a) => tx(a)).length >= 3 && arr(card.assumptions).length <= 5, label: 'חלק ב: 3–5 הנחות סיבתיות ("אם… אז… ←…")' },
    { ok: arr(card.assumptions).some((a) => /אם .*לא|ייתכן|עלול|שלילי/.test(tx(a))), label: 'חלק ב: הנחה שלילית אחת לפחות' },
    { ok: axes.has('tool') && axes.has('goal'), label: 'חלק ג: גם מדידת כלי וגם מדידת יעד' },
    { ok: INDICATOR_ORDER.slice(0, 5).filter((t) => levels.has(t)).length >= 3, label: 'חלק ג: כיסוי רחב של שרשרת האפקט (3 רמות לפחות)' },
    { ok: inds.length > 0 && inds.length <= 10 && core.length <= 5 && supp.length <= 5, label: 'חלק ג: עד 10 מדדים — עד 5 ליבה ועד 5 משלימים' },
    { ok: inds.length > 0 && inds.every((i) => indicatorProblems(i).length === 0), label: 'חלק ג: כרטיס 20 שדות מלא לכל מדד (כולל מגבלות)' },
    { ok: core.every((i) => tx(i.balancing_indicator)), label: 'חלק ו: מדד מאזן (Goodhart) לכל מדד ליבה' },
    { ok: Object.keys(obj(card.proportionality)).length >= 6, label: 'חלק ד: סיווג מידתיות בששת הקריטריונים' },
    { ok: !!tx(obj(card.monitoring).evaluator) && !!obj(card.monitoring).counterfactual, label: 'חלק ה: גוף מעריך ושיטת השוואה (counterfactual)' },
    { ok: arr(obj(card.roi).costs).length > 0, label: 'חלק ז: רכיבי עלות לניתוח ROI (הנחה; יש לאמת)' },
  ];
}

/** Export in the data model used by the Meddadin demo (MeasurementCard / Indicator). TODO: לאשר מול ממשק מדדין בפועל. */
export function toMeddadin(card: MeasurementCard, inds: Indicator[], targets: IndicatorTarget[]) {
  const typeMap: Record<string, string> = { input: 'INPUT', process: 'OUTPUT', output: 'OUTPUT', outcome: 'OUTCOME', impact: 'IMPACT', efficiency: 'OUTCOME' };
  const r = roi(card);
  return {
    format: 'meddadin-measurement-card',
    format_version: '0.1-draft',
    generated_by: 'Legislation 360',
    signature: CDO_SIGNATURE,
    id: card.id,
    version: card.version,
    partA: { lawName: card.identification.title ?? card.title, lawNumber: card.identification.identifier ?? '', enactmentDate: card.identification.adopted ?? '', responsibleMinistry: card.identification.ministry ?? '', purpose: card.goals[0] ?? '', affectedPopulations: card.identification.population ?? '', budgetEstimate: String(r.cost), cofogCategory: card.identification.cofog ?? '' },
    partB: { problemStatement: [card.problem, ...card.problem_numbers].filter(Boolean).join(' · '), objectives: card.goals, theoryOfChange: [card.chain.inputs, card.chain.activities, card.chain.outputs, card.chain.outcomes, card.chain.impact], assumptions: card.assumptions },
    partD: { track: ({ light: 'basic', medium: 'standard', deep: 'comprehensive' } as const)[proportionality(card.proportionality as Record<string, Level>)], criteria: Object.entries(card.proportionality).map(([name, l]) => ({ name, level: l === 'deep' ? 'high' : 'low' })) },
    partE: { monitoringPlan: `${card.monitoring.evaluator} · ${card.monitoring.counterfactual}`, reportingFrequency: 'שנתי', reviewDate: '' },
    indicators: inds.map((i) => {
      const tg = targets.filter((x) => x.indicator_id === i.id).sort((a, b) => a.year - b.year);
      // A missing baseline stays missing (null + "יש למדוד") — never exported as 0.
      const base = isMissing(i.baseline) ? null : (i.baseline as number);
      return {
        id: i.code, name: i.name, type: typeMap[i.type], axis: axisOf(i.type) === 'tool' ? 'TOOL' : 'TARGET', isCore: i.core,
        definition: i.definition, formula: i.formula, unit: i.unit, dataSource: i.data_source, collectionMethod: i.collection_method,
        dataQuality: (i.data_quality_level ?? 'medium').toUpperCase(),
        baseline: { value: base, date: base === null ? '' : i.baseline_date ?? '', source: isMissing(i.baseline) ? 'יש למדוד' : i.baseline_source ?? i.data_source },
        targets: { y1: i.targets[0], y3: i.targets[2], y5: i.targets[3] },
        // Unset thresholds (no measured baseline yet) are exported empty, never as 0.
        thresholds: { green: thrText(i.thresholds?.green), yellow: thrText(i.thresholds?.yellow), red: thrText(i.thresholds?.red) },
        reportingFrequency: i.frequency, segmentations: i.breakdowns, responsibleBody: i.owner, limitations: i.limitations,
        relatedIndicators: [], legalBasis: i.legal_basis, counterMetric: { name: i.balancing_indicator, risk: i.goodhart_risk ?? '', value: '' },
        scenarioData: [...(base === null ? [] : [{ year: 0, success: base, failure: base, target: base }]), ...tg.map((x) => ({ year: x.year, success: x.success, failure: x.failure, target: x.target }))],
      };
    }),
    roi: { npv: r.benefit5 - r.cost, irr: 0, paybackYears: r.breakEvenMonths ? Math.round((r.breakEvenMonths / 12) * 10) / 10 : 0, bcRatio: r.cost ? Math.round((r.benefit5 / r.cost) * 100) / 100 : 0, sroi: r.sroi },
  };
}

/** Default success / failure trajectories from baseline and targets (editable in the card). */
/** Without a measured baseline the trajectories are anchored on the year-1 target and the chart shows "Baseline: יש למדוד" — no baseline value is stored or displayed. */
export function defaultScenarios(baseline: number | undefined, targets: number[]) {
  const b = baseline ?? targets[0] ?? 0;
  return targets.map((tg, i) => ({ year: i + 1, target: tg, success: Math.round((b + (tg - b) * 1.15) * 10) / 10, failure: Math.round((b + (tg - b) * 0.25) * 10) / 10 }));
}

/** A threshold is set only when it is a finite number (persisted NaN becomes null). */
export const thrSet = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const thrText = (v: unknown) => (thrSet(v) ? String(v) : '');
