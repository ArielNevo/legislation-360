import { useMemo, useState } from 'react';
import { canApproveGate, canSeeWorkload, canWrite } from '../core/permissions';
import {
  dashboardMetrics, diagnose, diagnoseItem, DIAGNOSIS_LABELS, EXCEPTION_LABELS, findExceptions, gateLabel, measurementPoints, suggestConclusion,
} from '../core/rules';
import type { LegislativeItem, Tables } from '../core/types';
import { Badge, ItemLink, Section, nav } from './common';
import { CONCLUSION, COORD, CR_STATUS, DRAFT, fmtDate, IND_TYPE, LEG_TYPE } from './labels';
import { useStore, useWrite } from './store';
import { ScenarioChart } from './ScenarioChart';

function useTables(): Tables {
  const { repo } = useStore();
  return Object.fromEntries(
    (['cycles', 'people', 'decisions', 'legislative_items', 'procedure_stages', 'milestones', 'coordination_requests', 'decisions_needed', 'tasks', 'measurement_gates', 'indicators', 'indicator_targets', 'observations', 'ex_post_reviews'] as const)
      .map((k) => [k, repo.list(k)]),
  ) as unknown as Tables;
}

const usePeople = () => {
  const t = useTables();
  return (id?: string) => t.people.find((p) => p.id === id)?.name ?? '—';
};

/* ---------- 1. תמונת מצב ---------- */
export function Dashboard() {
  const { today, me } = useStore();
  const t = useTables();
  const metrics = dashboardMetrics(t, today);
  const exc = findExceptions(t, today);
  const [drill, setDrill] = useState<string | null>(null);
  const byKind = Object.entries(exc.reduce<Record<string, number>>((a, e) => ((a[e.kind] = (a[e.kind] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
  const drillIds = drill?.startsWith('exc:') ? [...new Set(exc.filter((e) => e.kind === drill.slice(4)).map((e) => e.item_id))] : metrics.find((m) => m.key === drill)?.ids;
  const prev = { active: 27, gate1: 6, disputes: 9 }; // previous cycle at the same point (demo)
  return (
    <>
      <h1>תמונת מצב · מחזור 2027–2028</h1>
      <p className="muted">כל מספר מחושב בשאילתה ישירה על הרשומות. לחיצה על מספר פותחת את הרשימה שמאחוריו.</p>
      <div className="tiles">
        {metrics.map((m) => (
          <button key={m.key} className={`tile ${drill === m.key ? 'on' : ''}`} onClick={() => setDrill(drill === m.key ? null : m.key)}>
            <span className="n">{m.ids.length}</span><span>{m.label}</span>
            {m.key in prev && <small>מחזור קודם: {prev[m.key as keyof typeof prev]}</small>}
          </button>
        ))}
      </div>
      {drillIds && <DrillList ids={drillIds} />}
      <div className="grid2">
        <Section title="חריגים לפי סוג">
          <table className="dense"><tbody>{byKind.map(([k, n]) => (
            <tr key={k} className="click" onClick={() => setDrill(`exc:${k}`)}><td>{EXCEPTION_LABELS[k as keyof typeof EXCEPTION_LABELS]}</td><td className="num">{n}</td></tr>))}</tbody></table>
        </Section>
        <Section title="תמצית הבוקר (מחושבת, ללא AI)">
          <ul className="brief">
            <li>{metrics[0].ids.length} פריטים פעילים; {metrics[8].ids.length} מהם עם חריג אחד לפחות.</li>
            <li>{metrics[2].ids.length} פריטים במחלוקת; {exc.filter((e) => e.kind === 'open_dispute_overdue').length} הכרעות עברו את מועדן.</li>
            <li>שער 1 אושר ב-{metrics[5].ids.length} פריטים; {exc.filter((e) => e.kind === 'gate1_missing').length} פריטים עברו לתזכיר בלי שער 1.</li>
            <li>{exc.filter((e) => e.kind === 'observation_due').length} תצפיות מדידה נדרשות בחוקים שבתוקף.</li>
            <li>שיעור אשרור היום: {Math.round((metrics[7].ids.length / Math.max(1, metrics[0].ids.length)) * 100)}%.</li>
          </ul>
          {canSeeWorkload(me.role) || <p className="muted">עומס לפי עובד מוצג למתכללים ולהנהלה בלבד.</p>}
        </Section>
      </div>
    </>
  );
}

function DrillList({ ids }: { ids: string[] }) {
  const t = useTables();
  const name = usePeople();
  const rows = t.legislative_items.filter((i) => ids.includes(i.id));
  return (
    <Section title={`${rows.length} רשומות`}>
      <table className="dense"><thead><tr><th>פריט</th><th>רפרנט</th><th>תיאום</th><th>הבניה</th></tr></thead>
        <tbody>{rows.map((i) => <tr key={i.id}><td><ItemLink id={i.id} title={i.title} /></td><td>{name(i.lead_referent_id)}</td>
          <td><Badge s={i.coordination_status} label={COORD[i.coordination_status]} /></td><td><Badge s={i.drafting_status} label={DRAFT[i.drafting_status]} /></td></tr>)}</tbody></table>
    </Section>
  );
}

/* ---------- 2. כל הפריטים ---------- */
export function AllItems() {
  const { repo, me, today } = useStore();
  const write = useWrite();
  const t = useTables();
  const name = usePeople();
  const [q, setQ] = useState('');
  const [coord, setCoord] = useState('');
  const [group, setGroup] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [view, setView] = useState(() => localStorage.getItem('l360.view') ?? 'all');
  const excIds = new Set(findExceptions(t, today).map((e) => e.item_id));
  const stage = (id: string) => t.procedure_stages.find((s) => s.id === id)!;
  const rows = t.legislative_items.filter((i) => !i.commencement_date)
    .filter((i) => !q || i.title.includes(q))
    .filter((i) => !coord || i.coordination_status === coord)
    .filter((i) => !group || stage(i.stage_id).group === group)
    .filter((i) => view !== 'mine' || i.lead_referent_id === me.id || i.drafter_id === me.id)
    .filter((i) => view !== 'exc' || excIds.has(i.id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const bulk = (status: string) => {
    let ok = 0; const errs: string[] = [];
    for (const id of sel) {
      const it = repo.get('legislative_items', id)!;
      try { repo.update('legislative_items', id, { coordination_status: status as LegislativeItem['coordination_status'] }, it.version, me); ok++; } catch (e) { errs.push((e as Error).message); }
    }
    write(() => { if (errs.length) throw new Error(`${ok} עודכנו, ${errs.length} נדחו: ${errs[0]}`); }, `${ok} פריטים עודכנו`);
    setSel(new Set());
  };
  const g1 = (id: string) => t.measurement_gates.find((g) => g.item_id === id && g.gate === 1);
  return (
    <>
      <h1>כל הפריטים</h1>
      <div className="toolbar">
        <input placeholder="חיפוש בכותרת" value={q} onChange={(e) => setQ(e.target.value)} aria-label="חיפוש" />
        <select value={coord} onChange={(e) => setCoord(e.target.value)} aria-label="סינון תיאום"><option value="">כל סטטוסי התיאום</option>{Object.entries(COORD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="סינון שלב"><option value="">כל השלבים</option>
          <option value="decision">החלטה</option><option value="coordination">תיאום</option><option value="drafting">הבניה</option><option value="knesset">כנסת</option></select>
        <span className="views">תצוגה שמורה:
          {[['all', 'הכול'], ['mine', 'שלי'], ['exc', 'עם חריג']].map(([k, v]) => <button key={k} className={view === k ? 'chip on' : 'chip'} onClick={() => { setView(k); localStorage.setItem('l360.view', k); }}>{v}</button>)}</span>
        {sel.size > 0 && <span className="bulk">{sel.size} נבחרו · עדכון תיאום:
          {Object.entries(COORD).map(([k, v]) => <button key={k} className="mini" onClick={() => bulk(k)}>{v}</button>)}</span>}
      </div>
      <div className="table-wrap">
        <table className="dense sheet">
          <thead><tr><th></th><th>#</th><th>פריט</th><th>סוג</th><th>רפרנט מוביל</th><th>שלב</th><th>תיאום</th><th>הבניה</th><th>עמ׳ נותרו</th><th>שער 1</th><th>אשרור</th><th>חריג</th></tr></thead>
          <tbody>
            {rows.map((i) => {
              const dec = t.decisions.find((d) => d.id === i.decision_id);
              const editable = canWrite(me, 'legislative_items', 'coordination_status', i as never);
              return (
                <tr key={i.id} className={i.parent_id ? 'sub' : ''}>
                  <td><input type="checkbox" checked={sel.has(i.id)} onChange={() => toggle(i.id)} aria-label={`בחירת ${i.title}`} /></td>
                  <td>{dec?.number}</td>
                  <td><ItemLink id={i.id} title={(i.parent_id ? '↳ ' : '') + i.title} /></td>
                  <td>{LEG_TYPE[i.legislation_type]}</td>
                  <td>{name(i.lead_referent_id)}</td>
                  <td>{stage(i.stage_id).order}. {stage(i.stage_id).name}</td>
                  <td>{editable
                    ? <select value={i.coordination_status} aria-label="תיאום" onChange={(e) => write(() => repo.update('legislative_items', i.id, { coordination_status: e.target.value as never }, i.version, me), 'נשמר')}>{Object.entries(COORD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                    : <Badge s={i.coordination_status} label={COORD[i.coordination_status]} />}</td>
                  <td><Badge s={i.drafting_status} label={DRAFT[i.drafting_status]} /></td>
                  <td className="num">{i.pages_total - i.pages_done}</td>
                  <td><Badge s={g1(i.id)?.state ?? ''} label={gateLabel(g1(i.id))} /></td>
                  <td>{i.last_confirmed === today ? '✓ היום' : fmtDate(i.last_confirmed)}</td>
                  <td>{excIds.has(i.id) ? '⚠ יש' : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------- 3. העבודה שלי ---------- */
export function MyWork() {
  const { repo, me, today } = useStore();
  const write = useWrite();
  const t = useTables();
  const mine = t.legislative_items.filter((i) => !i.commencement_date && (i.lead_referent_id === me.id || i.drafter_id === me.id));
  const tasks = t.tasks.filter((k) => k.owner_id === me.id && k.status !== 'done');
  const gatesWaiting = canApproveGate(me) ? t.measurement_gates.filter((g) => g.state === 'submitted') : t.measurement_gates.filter((g) => mine.some((i) => i.id === g.item_id) && (g.state === 'not_started' || g.state === 'returned') && g.gate === 1);
  const title = (id: string) => t.legislative_items.find((i) => i.id === id)?.title ?? id;
  return (
    <>
      <h1>העבודה שלי · {me.name}</h1>
      {mine.length === 0 && tasks.length === 0 && gatesWaiting.length === 0 && <p className="muted">אין פריטים משויכים לתפקיד הנוכחי. החליפו משתמש בראש המסך כדי לראות את התצוגה של רפרנט, מבנה או אחראי מדידה.</p>}
      {mine.length > 0 && <Section title="הפריטים שלי – אשרור יומי" aside={<button onClick={() => write(() => mine.forEach((i) => i.last_confirmed !== today && repo.update('legislative_items', i.id, { last_confirmed: today }, repo.get('legislative_items', i.id)!.version, me)), 'כל הפריטים אושררו')}>אשרור הכול</button>}>
        <table className="dense"><tbody>{mine.map((i) => <tr key={i.id}><td><ItemLink id={i.id} title={i.title} /></td><td>{i.last_confirmed === today ? '✓ אושרר היום' : 'ממתין לאשרור'}</td>
          <td>{i.last_confirmed !== today && <button className="mini" onClick={() => write(() => repo.update('legislative_items', i.id, { last_confirmed: today }, i.version, me), 'אושרר')}>המידע עדכני</button>}</td></tr>)}</tbody></table>
      </Section>}
      {tasks.length > 0 && <Section title="משימות פתוחות">
        <table className="dense"><tbody>{tasks.map((k) => <tr key={k.id}><td>{k.title}</td><td><ItemLink id={k.item_id} title={title(k.item_id)} /></td><td className={k.due < today ? 'slip' : ''}>{fmtDate(k.due)}{k.due < today && ' (באיחור)'}</td>
          <td><button className="mini" onClick={() => write(() => repo.update('tasks', k.id, { status: 'done' }, k.version, me), 'בוצע')}>בוצע</button></td></tr>)}</tbody></table>
      </Section>}
      {gatesWaiting.length > 0 && <Section title={canApproveGate(me) ? 'שערים שמחכים לאישורך' : 'מדדים שמחכים לך (שער 1)'}>
        <table className="dense"><tbody>{gatesWaiting.map((g) => <tr key={g.id}><td>שער {g.gate}</td><td><ItemLink id={g.item_id} title={title(g.item_id)} /></td><td><Badge s={g.state} label={gateLabel(g)} /></td></tr>)}</tbody></table>
      </Section>}
    </>
  );
}

/* ---------- 4. תיאומים ---------- */
export function Coordination() {
  const { repo, me, today } = useStore();
  const write = useWrite();
  const t = useTables();
  const parties = [...new Set(t.coordination_requests.map((c) => c.party))];
  const items = t.legislative_items.filter((i) => t.coordination_requests.some((c) => c.item_id === i.id));
  const open = t.decisions_needed.filter((d) => !d.resolution);
  const title = (id: string) => t.legislative_items.find((i) => i.id === id)?.title ?? id;
  return (
    <>
      <h1>תיאומים</h1>
      <Section title="מטריצה: פריטים מול גורמים">
        <div className="table-wrap"><table className="dense matrix">
          <thead><tr><th>פריט</th>{parties.map((p) => <th key={p}>{p}</th>)}</tr></thead>
          <tbody>{items.map((i) => <tr key={i.id}><td><ItemLink id={i.id} title={i.title} /></td>
            {parties.map((p) => { const c = t.coordination_requests.find((x) => x.item_id === i.id && x.party === p);
              return <td key={p}>{c ? <Badge s={c.status} label={CR_STATUS[c.status]} /> : ''}</td>; })}</tr>)}</tbody>
        </table></div>
      </Section>
      <Section title={`פריטים להכרעה (${open.length})`}>
        <table className="dense"><thead><tr><th>פריט</th><th>מהות</th><th>מעורבים</th><th>יעד</th><th>הכרעה</th></tr></thead>
          <tbody>{open.map((d) => <tr key={d.id}><td><ItemLink id={d.item_id} title={title(d.item_id)} /></td><td>{d.issue}</td><td>{d.involved.join(', ')}</td>
            <td className={d.due < today ? 'slip' : ''}>{fmtDate(d.due)}{d.due < today && ' (עבר)'}</td>
            <td>{canWrite(me, 'decisions_needed', 'resolution', d as never) ? <button className="mini" onClick={() => { const r = prompt('נוסח ההכרעה'); if (r) write(() => repo.update('decisions_needed', d.id, { resolution: r }, d.version, me), 'ההכרעה נרשמה'); }}>רישום הכרעה</button> : 'טרם הוכרע'}</td></tr>)}</tbody></table>
      </Section>
    </>
  );
}

/* ---------- 5. הבניית חקיקה ---------- */
export function Drafting() {
  const { me } = useStore();
  const t = useTables();
  const name = usePeople();
  const active = t.legislative_items.filter((i) => !i.commencement_date);
  const drafters = t.people.filter((p) => p.role === 'drafter');
  return (
    <>
      <h1>הבניית חקיקה</h1>
      <div className="kanban">
        {Object.entries(DRAFT).map(([k, v]) => {
          const col = active.filter((i) => i.drafting_status === k);
          return <div key={k} className="col"><h3>{v} <small>({col.length} · {col.reduce((a, i) => a + i.pages_total - i.pages_done, 0)} עמ׳ נותרו)</small></h3>
            {col.map((i) => <a key={i.id} href={`#/item/${i.id}`} className="kcard"><strong>{i.title}</strong><small>{name(i.drafter_id)} · נותרו {i.pages_total - i.pages_done} מתוך {i.pages_total} עמ׳</small>
              <span className="bar"><span style={{ width: `${(i.pages_done / Math.max(1, i.pages_total)) * 100}%` }} /></span></a>)}</div>;
        })}
      </div>
      {canSeeWorkload(me.role) ? (
        <Section title="עומס לפי מבנה (מוצג למתכללים ולהנהלה בלבד)">
          <table className="dense"><thead><tr><th>מבנה</th><th>פריטים</th><th>עמודים שהוקצו</th><th>עמודים שנותרו</th></tr></thead>
            <tbody>{drafters.map((d) => { const xs = active.filter((i) => i.drafter_id === d.id);
              return <tr key={d.id}><td>{d.name}</td><td className="num">{xs.length}</td><td className="num">{xs.reduce((a, i) => a + i.pages_total, 0)}</td><td className="num">{xs.reduce((a, i) => a + i.pages_total - i.pages_done, 0)}</td></tr>; })}</tbody></table>
        </Section>
      ) : <p className="muted">עומס לפי שם עובד אינו מוצג לתפקיד שלך.</p>}
    </>
  );
}

/* ---------- 6. לוח זמנים ---------- */
export function Timeline() {
  const t = useTables();
  const title = (id: string) => t.legislative_items.find((i) => i.id === id)?.title ?? id;
  const ms = [...t.milestones].sort((a, b) => a.planned_current.localeCompare(b.planned_current));
  const [onlySlipped, setOnly] = useState(false);
  return (
    <>
      <h1>לוח זמנים</h1>
      <p>{t.cycles.find((c) => !c.closed)?.target_dates.map((d) => `${d.label}: ${fmtDate(d.date)}`).join(' · ')}</p>
      <label className="check"><input type="checkbox" checked={onlySlipped} onChange={(e) => setOnly(e.target.checked)} /> רק אבני דרך שנדחו</label>
      <div className="table-wrap"><table className="dense">
        <thead><tr><th>מועד עדכני</th><th>אירוע</th><th>פריט</th><th>מועד מקורי</th><th>בפועל</th><th>סטייה</th></tr></thead>
        <tbody>{ms.filter((m) => !onlySlipped || m.planned_current > m.planned_original).map((m) => {
          const slip = Math.round((Date.parse(m.planned_current) - Date.parse(m.planned_original)) / 86_400_000);
          return <tr key={m.id}><td>{fmtDate(m.planned_current)}</td><td>{m.label}</td><td><ItemLink id={m.item_id} title={title(m.item_id)} /></td><td>{fmtDate(m.planned_original)}</td><td>{fmtDate(m.actual)}</td><td className={slip > 0 ? 'slip' : ''}>{slip > 0 ? `נדחה ב-${slip} ימים` : 'במועד'}</td></tr>;
        })}</tbody>
      </table></div>
    </>
  );
}

/* ---------- 7. אפקטיביות ---------- */
export function Effectiveness() {
  const { repo, me } = useStore();
  const write = useWrite();
  const t = useTables();
  const active = t.legislative_items.filter((i) => !i.commencement_date);
  const gate = (id: string, g: 1 | 2) => t.measurement_gates.find((x) => x.item_id === id && x.gate === g);
  const counts = (g: 1 | 2) => ['not_started', 'submitted', 'returned', 'approved'].map((s) => [s, active.filter((i) => gate(i.id, g)?.state === s).length] as const);
  const LBL: Record<string, string> = { not_started: 'טרם התחיל', submitted: 'הוגש', returned: 'הוחזר', approved: 'אושר' };
  return (
    <>
      <h1>אפקטיביות</h1>
      <p className="muted">מדידת הכלי (תשומות, תהליך, תפוקות) שואלת אם החוק יושם. מדידת היעד (תוצאות והשפעה) שואלת אם המטרה הושגה. שערי המדידה אינם עוצרים את הליך החקיקה – הם מופיעים כחריג ובדוחות להנהלה.</p>
      <div className="grid2">
        {([1, 2] as const).map((g) => <Section key={g} title={`שער ${g} · ${g === 1 ? 'לפני תזכיר / ועד"ש' : 'לפני הנחה על שולחן הכנסת'}`}>
          <div className="tiles small">{counts(g).map(([s, n]) => <div key={s} className="tile"><span className="n">{n}</span><Badge s={s} label={LBL[s]} /></div>)}</div>
        </Section>)}
      </div>
      <Section title="שערים שממתינים לאישור">
        <table className="dense"><thead><tr><th>פריט</th><th>שער</th><th>מטרה</th><th>מדד מוצע</th><th>מקור</th><th></th></tr></thead>
          <tbody>{t.measurement_gates.filter((g) => g.state === 'submitted').map((g) => {
            const it = t.legislative_items.find((i) => i.id === g.item_id)!;
            return <tr key={g.id}><td><ItemLink id={it.id} title={it.title} /></td><td>{g.gate}</td><td>{g.goal ?? '—'}</td><td>{g.proposed_indicator ?? '—'}</td><td>{g.data_source ?? '—'}</td>
              <td>{canApproveGate(me) ? <>
                <button className="mini" onClick={() => write(() => repo.update('measurement_gates', g.id, { state: 'approved', approver_id: me.id }, g.version, me), 'אושר')}>אישור</button>
                <button className="mini ghost" onClick={() => { const r = prompt('נימוק'); if (r) write(() => repo.update('measurement_gates', g.id, { state: 'returned', reason: r }, g.version, me), 'הוחזר'); }}>החזרה</button></> : <span className="muted">אישור: אחראי מדידה</span>}</td></tr>;
          })}</tbody></table>
      </Section>
      <Section title="מטריצת האבחנה: כלי × יעד">
        <table className="dense matrix-diag"><thead><tr><th>מדדי כלי</th><th>מדדי יעד</th><th>מה זה אומר</th></tr></thead>
          <tbody>{([[true, true], [true, false], [false, false], [false, true]] as const).map(([a, b]) => { const d = diagnose(a, b);
            return <tr key={d}><td>{a ? 'הושגו' : 'לא הושגו'}</td><td>{b ? 'הושגו' : 'לא הושגו'}</td><td><Badge s={d} label={DIAGNOSIS_LABELS[d]} /></td></tr>; })}</tbody></table>
      </Section>
      <Section title="כרטיסי מדד בכל הפריטים">
        <table className="dense"><thead><tr><th>מדד</th><th>פריט</th><th>סוג</th><th>כלי/יעד</th><th>בסיס</th><th>מגבלות</th></tr></thead>
          <tbody>{t.indicators.map((x) => { const it = t.legislative_items.find((i) => i.id === x.item_id)!;
            return <tr key={x.id}><td>{x.name}</td><td><ItemLink id={it.id} title={it.title} /></td><td>{IND_TYPE[x.type]}</td><td>{['input', 'process', 'output'].includes(x.type) ? 'כלי' : 'יעד'}</td>
              <td>{typeof x.baseline === 'number' ? x.baseline : <span className="slip">חסר (לא ידוע)</span>}</td><td>{x.limitations ? '✓' : <span className="slip">חסר</span>}</td></tr>; })}</tbody></table>
      </Section>
    </>
  );
}

/* ---------- 8. חוקים שנכנסו לתוקף ---------- */
export function InForce() {
  const { repo, me, today } = useStore();
  const write = useWrite();
  const t = useTables();
  const laws = t.legislative_items.filter((i) => i.commencement_date);
  const [open, setOpen] = useState<string | null>(laws[0]?.id ?? null);
  const exportCsv = useMemo(() => () => {
    const rows = [['item', 'indicator_code', 'indicator', 'type', 'date', 'value', 'source']];
    for (const l of laws) for (const ind of t.indicators.filter((x) => x.item_id === l.id))
      for (const o of t.observations.filter((x) => x.indicator_id === ind.id)) rows.push([l.title, ind.code, ind.name, ind.type, o.date, String(o.value), o.source]);
    const blob = new Blob(['﻿' + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'measurements-demo.csv'; a.click();
  }, [laws, t]);
  return (
    <>
      <h1>חוקים שנכנסו לתוקף</h1>
      <div className="toolbar"><button className="ghost" onClick={exportCsv}>ייצוא תצפיות ל-CSV</button><span className="muted">פורמט מדדין: להשלמה</span></div>
      <div className="table-wrap"><table className="dense wrap"><thead><tr><th>פרק</th><th>סוג</th><th>מועד תחילה</th><th>נקודות מדידה</th><th>הנקודה הבאה</th><th>מדדי כלי</th><th>מדדי יעד</th><th>אבחנה</th></tr></thead>
        <tbody>{laws.map((l) => { const d = diagnoseItem(t, l); const pts = measurementPoints(l.commencement_date!, l.expiry_date);
          const yes = (v?: boolean) => (v === undefined ? 'אין נתונים' : v ? 'הושגו' : 'לא הושגו');
          return <tr key={l.id} className={`click ${open === l.id ? 'on' : ''}`} onClick={() => setOpen(l.id)}><td><ItemLink id={l.id} title={l.title} /></td><td>{LEG_TYPE[l.legislation_type]}{l.expiry_date && ` (פוקעת ${fmtDate(l.expiry_date)})`}</td><td>{fmtDate(l.commencement_date)}</td>
            <td>{pts.map(fmtDate).join(' · ')}</td><td>{fmtDate(pts.find((p) => p >= today))}</td><td>{yes(d.tool)}</td><td>{yes(d.goal)}</td><td><Badge s={d.diagnosis} label={DIAGNOSIS_LABELS[d.diagnosis]} /></td></tr>; })}</tbody></table></div>
      {open && (() => {
        const l = laws.find((x) => x.id === open)!; const d = diagnoseItem(t, l);
        const review = t.ex_post_reviews.find((r) => r.item_id === l.id);
        return <Section title={`מדידה בדיעבד · ${l.title}`} aside={review ? <Badge s={review.conclusion} label={`מסקנה: ${CONCLUSION[review.conclusion]}`} /> :
          canWrite(me, 'ex_post_reviews', '*', {}) && <button onClick={() => write(() => repo.create('ex_post_reviews', { item_id: l.id, date: today, conclusion: suggestConclusion(d.diagnosis), recommendation: DIAGNOSIS_LABELS[d.diagnosis] }, me), 'הבדיקה בדיעבד נרשמה')}>
            רישום מסקנה: {CONCLUSION[suggestConclusion(d.diagnosis)]}</button>}>
          <div className="charts">{t.indicators.filter((x) => x.item_id === l.id).map((ind) => <div key={ind.id}><h4>{ind.name} <small>({IND_TYPE[ind.type]})</small></h4>
            <ScenarioChart ind={ind} obs={t.observations.filter((o) => o.indicator_id === ind.id)} start={l.commencement_date!} /></div>)}</div>
          <ObservationForm itemId={l.id} />
        </Section>;
      })()}
    </>
  );
}

function ObservationForm({ itemId }: { itemId: string }) {
  const { repo, me, today } = useStore();
  const write = useWrite();
  const inds = repo.list('indicators').filter((x) => x.item_id === itemId);
  const [ind, setInd] = useState(inds[0]?.id ?? '');
  const [val, setVal] = useState('');
  const [src, setSrc] = useState('');
  if (!canWrite(me, 'observations', '*', {})) return <p className="muted">הזנת תצפיות: אחראי מדידה.</p>;
  return (
    <form className="toolbar" onSubmit={(e) => { e.preventDefault(); if (!val || !src) return;
      write(() => repo.create('observations', { indicator_id: ind, date: today, value: Number(val), source: src, entered_by: me.id }, me), 'התצפית נרשמה'); setVal(''); setSrc(''); }}>
      <strong>תצפית חדשה:</strong>
      <select value={ind} onChange={(e) => setInd(e.target.value)} aria-label="מדד">{inds.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <input type="number" step="any" placeholder="ערך" value={val} onChange={(e) => setVal(e.target.value)} aria-label="ערך" required />
      <input placeholder="מקור (חובה)" value={src} onChange={(e) => setSrc(e.target.value)} aria-label="מקור" required />
      <button type="submit">שמירה</button>
    </form>
  );
}

export { nav };
