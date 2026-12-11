// Morning brief — computed from the data with fixed rules (no AI). Same text feeds the e-mail preview.
import { computeAll } from '../config/metrics';
import { activeUnits, EXCEPTION_LABELS, findExceptions } from '../core/rules';
import type { Person, Tables } from '../core/types';
import { loadSnapshots, yesterdayOf } from '../core/snapshots';

export function morningBrief(t: Tables, today: string, me: Person) {
  const m = computeAll(t, today);
  const hits = findExceptions(t, today);
  const snaps = loadSnapshots(t, today);
  const y = yesterdayOf(snaps, today);
  const units = activeUnits(t);
  const lines: string[] = [];
  lines.push(`${m.days_to_tabling.value} ימים להנחה על שולחן הכנסת. ${units.length} יחידות עבודה פעילות.`);
  const dc = y ? m.critical_items.value - y.values.critical_items : 0;
  lines.push(`${m.critical_items.value} פריטים בחסימה קריטית${y ? (dc === 0 ? ' (ללא שינוי מאתמול)' : dc > 0 ? ` (${dc} יותר מאתמול)` : ` (${-dc} פחות מאתמול)`) : ''}.`);
  const overdue = t.decisions_needed.filter((d) => !d.resolution && d.due < today);
  if (overdue.length) lines.push(`${overdue.length} הכרעות במחלוקת עבר מועדן — הוותיקה: "${overdue.sort((a, b) => a.due.localeCompare(b.due))[0].issue}".`);
  if (m.approver_blocks.value) lines.push(`${m.approver_blocks.value} פריטים מחכים לגורם מאשר שמתנגד או לא הגיב.`);
  const mine = hits.filter((h) => h.owner_id === me.id);
  if (mine.length) {
    const top = mine[0];
    const it = t.legislative_items.find((i) => i.id === top.item_id);
    lines.push(`אצלך: ${mine.length} חריגים. הדחוף: ${EXCEPTION_LABELS[top.kind]} ב"${it?.title}".`);
  }
  lines.push(`שער מדידה 1 אושר ב-${m.gate1_rate.value}% מהפריטים; שער 2 ב-${m.gate2_rate.value}%.`);
  return { lines, subject: `Legislation 360 · תדריך בוקר · ${today.split('-').reverse().join('.')}` };
}
