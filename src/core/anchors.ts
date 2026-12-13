// "Four anchors with guards": the effectiveness card of a booklet decision (CDO unit).
// Pure functions: the guards turn raw scores into effective scores, and the rules say what is missing.
import { ANCHORS, CERTAINTY, GUARDS, MECHANISMS } from '../config/anchors';
import type { AnchorCard, AnchorEntry, AnchorKey, Certainty, Mechanism } from './types';

export type Score = 0 | 1 | 2 | 3 | 4;
export const isScore = (v: unknown): v is Score => v === 0 || v === 1 || v === 2 || v === 3 || v === 4;
export const ANCHOR_KEYS: AnchorKey[] = ANCHORS.map((a) => a.key);

export function emptyAnchors(): Record<AnchorKey, AnchorEntry> {
  return Object.fromEntries(ANCHOR_KEYS.map((k) => [k, { indicator: '' }])) as Record<AnchorKey, AnchorEntry>;
}

/** Share of statutory milestones done (indicator י-1). undefined when no milestones are set. */
export const gateShare = (c: Pick<AnchorCard, 'gate_done' | 'gate_total'>) =>
  c.gate_total > 0 ? Math.min(1, Math.max(0, c.gate_done / c.gate_total)) : undefined;

/**
 * The gate is closed while fewer than 70% of the milestones are done. With no milestones set, implementation is
 * unknown, so the gate counts as closed too: an outcome cannot be attributed to a tool we cannot show was built.
 */
export const gateOpen = (c: Pick<AnchorCard, 'gate_done' | 'gate_total'>) => {
  const s = gateShare(c);
  return s !== undefined && s >= GUARDS.gateThreshold;
};

export interface Effective {
  key: AnchorKey;
  raw?: Score;
  score?: Score; // after guards; undefined = not measured
  capped: ('gate' | 'balancing' | 'certainty')[];
  needsExplain: boolean;
  explained: boolean;
  certainty?: Certainty;
}

/** Applies the guards to one anchor. */
export function effective(c: AnchorCard, key: AnchorKey): Effective {
  const a = c.anchors?.[key] ?? { indicator: '' };
  const raw = isScore(a.score) ? a.score : undefined;
  const capped: Effective['capped'] = [];
  let score = raw;
  if (score !== undefined) {
    if ((key === 'impact' || key === 'policy') && !gateOpen(c) && score > GUARDS.gateCap) { score = GUARDS.gateCap as Score; capped.push('gate'); }
    if (a.balancing_status === 'red' && score > GUARDS.balancingRedCap) { score = GUARDS.balancingRedCap as Score; capped.push('balancing'); }
    // Rule: no 4 or 0 on certainty D (estimate) — it is shown as 3 / 1 until verified.
    if (a.certainty === 'D' && (score === 4 || score === 0)) { score = (score === 4 ? 3 : 1) as Score; capped.push('certainty'); }
  }
  const needsExplain = score === 0 || score === 1;
  const explained = !!(a.explain_axis?.trim() && a.explain_finding?.trim() && a.explain_decision?.trim());
  return { key, raw, score, capped, needsExplain, explained, certainty: a.certainty };
}

export const effectiveAll = (c: AnchorCard) => ANCHOR_KEYS.map((k) => effective(c, k));

/**
 * Weighted aggregate (0–4), only when every anchor is measured and the average certainty is B or better.
 * Weights depend on the mechanism type and are a proposal [הצעה]; compare only within the same mechanism.
 */
export function aggregate(c: AnchorCard): { value?: number; reason?: string } {
  const eff = effectiveAll(c);
  if (eff.some((e) => e.score === undefined)) return { reason: 'לא כל העוגנים נמדדו' };
  if (eff.some((e) => e.needsExplain && !e.explained)) return { reason: 'חסר כרטיס הסבר לציון אדום — אין ציון מצרפי' };
  if (gateShare(c) === undefined) return { reason: 'לא הוגדרו אבני דרך לשער היישום — אין ציון מצרפי' };
  const ranks = eff.map((e) => (e.certainty ? CERTAINTY[e.certainty].rank : 0));
  const avg = ranks.reduce((a, b) => a + b, 0) / ranks.length;
  if (avg < GUARDS.aggregateMinCertainty) return { reason: 'רמת הוודאות הממוצעת נמוכה מ-B — אין ציון מצרפי' };
  const w = MECHANISMS[c.mechanism]?.weights;
  if (!w) return { reason: 'לא נבחר סוג מנגנון' };
  const total = ANCHOR_KEYS.reduce((a, k) => a + w[k], 0);
  const value = eff.reduce((a, e) => a + (e.score as number) * w[e.key], 0) / total;
  return { value: Math.round(value * 10) / 10 };
}

/** Status of the card for lists: none / partial / complete, and how many anchors are red (0–1). */
export function cardStatus(c?: AnchorCard) {
  if (!c) return { state: 'none' as const, measured: 0, defined: 0, red: 0, open: [] as string[] };
  const eff = effectiveAll(c);
  const defined = ANCHOR_KEYS.filter((k) => c.anchors?.[k]?.indicator?.trim()).length;
  const measured = eff.filter((e) => e.score !== undefined).length;
  const red = eff.filter((e) => e.needsExplain).length;
  const open = cardProblems(c, { soft: true });
  const state = defined === 4 && open.length === 0 ? ('complete' as const) : defined === 0 ? ('none' as const) : ('partial' as const);
  return { state, measured, defined, red, open };
}

/**
 * Rules of the framework. `soft` = what is still missing for a complete card (shown as a checklist);
 * hard problems (bad values) block the write in the validation layer.
 */
export function cardProblems(c: AnchorCard, opts: { soft?: boolean } = {}): string[] {
  const out: string[] = [];
  if (!opts.soft) {
    if (!c.decision_id) out.push('כרטיס העוגנים חייב להיות משויך להחלטה');
    if (!(c.mechanism in MECHANISMS)) out.push('סוג המנגנון אינו חוקי');
    if (!Number.isInteger(c.gate_total) || c.gate_total < 0 || c.gate_total > 500) out.push('מספר אבני הדרך חייב להיות מספר שלם בין 0 ל-500');
    if (!Number.isInteger(c.gate_done) || c.gate_done < 0 || c.gate_done > (c.gate_total ?? 0)) out.push('אבני דרך שהושלמו: מספר שלם שאינו עולה על סך אבני הדרך');
    if ((c.public_indicators?.length ?? 0) > GUARDS.publicMax) out.push(`לכל היותר ${GUARDS.publicMax} מדדים ציבוריים`);
    for (const k of Object.keys(c.anchors ?? {})) if (!ANCHOR_KEYS.includes(k as AnchorKey)) out.push('עוגן לא מוכר בכרטיס');
    for (const k of ANCHOR_KEYS) {
      const a = c.anchors?.[k];
      if (!a) { out.push('חסר עוגן בכרטיס — ארבעת העוגנים מוצגים תמיד'); break; }
      if (a.score !== undefined && a.score !== null && !isScore(a.score)) out.push('ציון עוגן הוא מספר שלם בין 0 ל-4, או ריק (טרם נמדד)');
      if (a.certainty !== undefined && !(a.certainty in CERTAINTY)) out.push('רמת ודאות היא A, B, C או D');
      if (a.balancing_status !== undefined && !['green', 'yellow', 'red', 'unknown'].includes(a.balancing_status)) out.push('מצב מד האיזון אינו חוקי');
      if (isScore(a.score) && !a.certainty) out.push('ציון בלי רמת ודאות — סמנו A–D');
      if (isScore(a.score) && !a.indicator?.trim()) out.push('ציון בלי הגדרת מדד העוגן');
    }
    return out;
  }
  const label = (k: AnchorKey) => ANCHORS.find((a) => a.key === k)!.label;
  for (const k of ANCHOR_KEYS) {
    const a = c.anchors?.[k] ?? { indicator: '' };
    if (!a.indicator?.trim()) { out.push(`עוגן ${label(k)}: חסר מדד`); continue; }
    if (!a.source?.trim()) out.push(`עוגן ${label(k)}: חסר מקור אמת יחיד`);
    if (!a.balancing?.trim()) out.push(`עוגן ${label(k)}: חסר מד איזון`);
    const e = effective(c, k);
    if (e.needsExplain && !e.explained) out.push(`עוגן ${label(k)}: ציון ${e.score} מחייב כרטיס הסבר`);
  }
  if (c.gate_total <= 0) out.push('שער יישום: לא הוגדרו אבני דרך סטטוטוריות');
  if (MECHANISMS[c.mechanism]?.survey && !(c.public_indicators ?? []).some((p) => p.survey === true)) out.push('פריזמה ציבורית: במנגנון נורמטיבי נדרש מדד סקר חוזר');
  if (!(c.public_indicators ?? []).length) out.push('חסרים מדדים ציבוריים (3–4, בשפה פשוטה)');
  return out;
}

/** The ten-indicator tree: leading + balancing per anchor, and two gate indicators. */
export function tree(c: AnchorCard) {
  const rows: { id: string; anchor: string; role: string; text?: string }[] = [];
  for (const a of ANCHORS) {
    const e = c.anchors?.[a.key];
    rows.push({ id: `${a.code}-1`, anchor: a.label, role: 'מדד מוביל', text: e?.leading });
    rows.push({ id: `${a.code}-2`, anchor: a.label, role: 'מד איזון', text: e?.balancing });
  }
  rows.push({ id: 'י-1', anchor: 'שער יישום', role: 'אבני דרך סטטוטוריות', text: c.gate_total > 0 ? `${c.gate_done} מתוך ${c.gate_total}` : undefined });
  rows.push({ id: 'י-2', anchor: 'שער יישום', role: 'מדד יישום שני', text: c.gate_second });
  return rows;
}

export function newCard(decisionId: string, authorId: string, mechanism: Mechanism = 'procedure'): Omit<AnchorCard, 'id' | 'version' | 'created_at' | 'updated_at'> {
  return { decision_id: decisionId, mechanism, anchors: emptyAnchors(), gate_done: 0, gate_total: 0, public_indicators: [], author_id: authorId };
}
