import { useMemo, useState } from 'react';
import { ROLE_LABELS, canWrite, ctxFromTables, visibleItem } from '../../core/permissions';
import { approverBlockedIds, EXCEPTION_LABELS, findExceptions, gateOf, itemSeverity, type ExceptionKind } from '../../core/rules';
import { SEVERITY_ORDER } from '../../config/settings';
import { STATUS, statusDef } from '../../config/statuses';
import { ACTIVITY_TYPES } from '../../config/measurement';
import { readJSON, writeJSON } from '../../core/storage';
import type { LegislativeItem } from '../../core/types';
import { Bar, Drawer, downloadFile, Empty, Field, fmtDate, Icon, PageHead, SeverityTag, sevLabel, StatusBadge, toCSV } from '../kit';
import { useStore, useTables, useWrite } from '../store';

export const hashParams = () => new URLSearchParams(location.hash.split('?')[1] ?? '');

type Col = { key: string; label: string; get: (i: LegislativeItem) => string | number; render?: (i: LegislativeItem) => React.ReactNode; num?: boolean };
const COLS_KEY = 'l360.items.cols';
const DEFAULT_COLS = ['sev', 'stage', 'coordination', 'pages', 'lead', 'confirmed'];

export function Items() {
  const { me, today, log } = useStore();
  const t = useTables();
  const hits = useMemo(() => findExceptions(t, today), [t, today]);
  const p = hashParams();
  const [q, setQ] = useState(p.get('q') ?? '');
  const [sev, setSev] = useState(p.get('sev') ?? '');
  const [ex, setEx] = useState(p.get('ex') ?? '');
  const [coord, setCoord] = useState(p.get('coord') ?? '');
  const [stageF, setStageF] = useState(p.get('stage') ?? '');
  const [typeF, setTypeF] = useState(p.get('type') ?? '');
  const [scope, setScope] = useState<'active' | 'all' | 'mine' | 'blocked'>(p.get('scope') as 'active' ?? 'active');
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: 'sev', dir: -1 });
  const [cols, setCols] = useState<string[]>(() => readJSON(COLS_KEY, DEFAULT_COLS));
  const [chooser, setChooser] = useState(false);
  const [edit, setEdit] = useState<LegislativeItem | null>(null);

  const person = (id?: string) => t.people.find((x) => x.id === id)?.name ?? '—';
  const stage = (i: LegislativeItem) => t.procedure_stages.find((s) => s.id === i.stage_id);
  const COLS: Col[] = [
    { key: 'sev', label: 'חומרה', get: (i) => SEVERITY_ORDER[itemSeverity(hits, i.id)], render: (i) => <SeverityTag s={itemSeverity(hits, i.id)} /> },
    { key: 'type', label: 'סוג', get: (i) => ACTIVITY_TYPES[i.legislation_type].label },
    { key: 'stage', label: 'שלב', get: (i) => stage(i)?.order ?? 0, render: (i) => <span className="cell-stage">{stage(i)?.name}</span> },
    { key: 'coordination', label: 'תיאום', get: (i) => statusDef('coordination', i.coordination_status).label, render: (i) => <StatusBadge domain="coordination" value={i.coordination_status} /> },
    { key: 'drafting', label: 'הבניה', get: (i) => statusDef('drafting', i.drafting_status).label, render: (i) => <StatusBadge domain="drafting" value={i.drafting_status} /> },
    { key: 'pages', label: 'עמודים', num: true, get: (i) => i.pages_done / (i.pages_total || 1), render: (i) => <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Bar value={i.pages_done} max={i.pages_total} label={`${i.pages_done} מתוך ${i.pages_total} עמודים`} /><span className="num">{i.pages_done}/{i.pages_total}</span></div> },
    { key: 'lead', label: 'רפרנט מוביל', get: (i) => person(i.lead_referent_id) },
    { key: 'drafter', label: 'מבנה', get: (i) => person(i.drafter_id) },
    { key: 'gate1', label: 'שער 1', get: (i) => gateOf(t, i.id, 1)?.state ?? '', render: (i) => <StatusBadge domain="gate" value={gateOf(t, i.id, 1)?.state} /> },
    { key: 'gate2', label: 'שער 2', get: (i) => gateOf(t, i.id, 2)?.state ?? '', render: (i) => <StatusBadge domain="gate" value={gateOf(t, i.id, 2)?.state} /> },
    { key: 'ministry', label: 'משרד מוביל', get: (i) => i.lead_ministry ?? '' },
    { key: 'confirmed', label: 'אשרור', get: (i) => i.last_confirmed ?? '', render: (i) => i.last_confirmed === today ? <StatusBadge domain="confirm" value="today" /> : <span className="num muted">{fmtDate(i.last_confirmed)}</span> },
  ];
  const shown = COLS.filter((c) => cols.includes(c.key));

  // "Blocked" = an approver objects or does not respond: the same population as the dashboard metric and the coordination screen.
  const blocked = useMemo(() => new Set(approverBlockedIds(t)), [t]);
  const rows = t.legislative_items.filter((i) => !i.deleted_at && visibleItem(me, i)).filter((i) => {
    if (scope !== 'all' && i.commencement_date) return false;
    if (scope === 'blocked' && !blocked.has(i.id)) return false;
    if (stageF && i.stage_id !== stageF) return false;
    if (typeF && i.legislation_type !== typeF) return false;
    if (scope === 'mine' && i.lead_referent_id !== me.id && i.drafter_id !== me.id) return false;
    if (q && !`${i.title} ${i.amended_laws.join(' ')} ${person(i.lead_referent_id)}`.includes(q)) return false;
    if (sev && itemSeverity(hits, i.id) !== sev) return false;
    if (ex && !hits.some((h) => h.item_id === i.id && h.kind === ex)) return false;
    if (coord && i.coordination_status !== coord) return false;
    return true;
  });
  const col = COLS.find((c) => c.key === sort.key) ?? COLS[0];
  const sorted = [...rows].sort((a, b) => {
    const va = col.get(a), vb = col.get(b);
    return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir || String(a.title ?? '').localeCompare(String(b.title ?? ''));
  });
  // keep signs right after their parent when the parent is in the list
  const ordered: LegislativeItem[] = [];
  for (const r of sorted) if (!r.parent_id || !sorted.some((x) => x.id === r.parent_id)) {
    ordered.push(r);
    ordered.push(...sorted.filter((x) => x.parent_id === r.id));
  }

  const toggleSort = (key: string) => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }));
  const exportCsv = () => {
    const text = (c: Col, i: LegislativeItem) =>
      c.key === 'sev' ? sevLabel(itemSeverity(hits, i.id)) : c.key === 'pages' ? `${i.pages_done}/${i.pages_total}` : c.key === 'stage' ? stage(i)?.name ?? ''
        : c.key === 'gate1' || c.key === 'gate2' ? statusDef('gate', String(c.get(i))).label : c.key === 'confirmed' ? fmtDate(i.last_confirmed) : String(c.get(i));
    downloadFile(`legislation360-items-${today}.csv`, toCSV([['מזהה', 'כותרת', ...shown.map((c) => c.label)], ...ordered.map((i) => [i.id, i.title, ...shown.map((c) => text(c, i))])]));
    log('items', 'export', String(ordered.length));
  };
  const [more, setMore] = useState(() => [sev, ex, coord, stageF, typeF].some(Boolean));
  const active = [q, sev, ex, coord, stageF, typeF].filter(Boolean).length;
  // A split chapter is shown as a grouping row above its signs, but only work units are counted (as on the dashboard).
  const splitParents = new Set(t.legislative_items.filter((i) => i.parent_id && !i.deleted_at).map((i) => i.parent_id));
  const unitCount = ordered.filter((i) => !splitParents.has(i.id)).length;

  return (
    <>
      <PageHead eyebrow="פריטים" title="כל הפריטים" lede="הטבלה לקריאה בלבד, כדי שלא יקרו שינויים בטעות. לעריכה: בדף הפריט, או בכפתור העריכה המהירה בשורה.">
        <button className="ghost" onClick={exportCsv}><Icon name="download" />ייצוא CSV ({ordered.length})</button>
      </PageHead>
      <div className="toolbar" role="search">
        <label className="sr-only" htmlFor="q">חיפוש</label>
        <input id="q" type="search" placeholder="חיפוש בכותרת, בחוק או ברפרנט" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q && log('items', 'filter', 'q')} />
        <label className="sr-only" htmlFor="scope">היקף</label>
        <select id="scope" value={scope} onChange={(e) => setScope(e.target.value as 'active')}>
          <option value="active">פריטים פעילים</option><option value="mine">רק שלי</option><option value="blocked">חסומים ע"י גורם מאשר</option><option value="all">כולל חוקים בתוקף</option>
        </select>
        <button className={'ghost sm' + (more ? ' on' : '')} aria-expanded={more} aria-controls="more-filters" onClick={() => setMore((m) => !m)}><Icon name="filter" size={16} />מסננים{active - (q ? 1 : 0) > 0 ? ` (${active - (q ? 1 : 0)})` : ''}</button>
        {active > 0 && <button className="quiet" onClick={() => { setQ(''); setSev(''); setEx(''); setCoord(''); setStageF(''); setTypeF(''); }}>ניקוי {active} מסננים</button>}
        <span className="muted small" aria-live="polite">{unitCount} יחידות עבודה{ordered.length > unitCount ? ` · ${ordered.length - unitCount} פרק מפוצל מוצג כשורת קיבוץ` : ''}</span>
        <span className="spacer" />
        <button className="ghost sm" aria-expanded={chooser} onClick={() => setChooser((c) => !c)}><Icon name="list" size={16} />עמודות</button>
      </div>
      {more && (
        <div className="toolbar sub-filters" id="more-filters">
          <label className="sr-only" htmlFor="sev">חומרה</label>
          <select id="sev" value={sev} onChange={(e) => setSev(e.target.value)}>
            <option value="">כל החומרות</option><option value="critical">קריטי</option><option value="warning">אזהרה</option><option value="info">לידיעה</option><option value="none">תקין</option>
          </select>
          <label className="sr-only" htmlFor="coord">תיאום</label>
          <select id="coord" value={coord} onChange={(e) => setCoord(e.target.value)}>
            <option value="">כל מצבי התיאום</option>{Object.entries(STATUS.coordination).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <label className="sr-only" htmlFor="ex">סוג חריג</label>
          <select id="ex" value={ex} onChange={(e) => setEx(e.target.value)}>
            <option value="">כל סוגי החריגים</option>{(Object.keys(EXCEPTION_LABELS) as ExceptionKind[]).map((k) => <option key={k} value={k}>{EXCEPTION_LABELS[k]}</option>)}
          </select>
          <label className="sr-only" htmlFor="stageF">שלב</label>
          <select id="stageF" value={stageF} onChange={(e) => setStageF(e.target.value)}>
            <option value="">כל השלבים</option>{[...t.procedure_stages].sort((a, b) => a.order - b.order).map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
          </select>
          <label className="sr-only" htmlFor="typeF">סוג פעילות</label>
          <select id="typeF" value={typeF} onChange={(e) => setTypeF(e.target.value)}>
            <option value="">כל הסוגים</option>{Object.entries(ACTIVITY_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </div>
      )}
      {chooser && (
        <fieldset className="card flat" style={{ border: 0 }}>
          <legend className="sr-only">בחירת עמודות</legend>
          <div className="chips">{COLS.map((c) => (
            <label key={c.key} className="chip"><input type="checkbox" checked={cols.includes(c.key)} onChange={(e) => { const next = e.target.checked ? [...cols, c.key] : cols.filter((k) => k !== c.key); setCols(next); writeJSON(COLS_KEY, next); }} />{c.label}</label>
          ))}</div>
        </fieldset>
      )}
      <p className="muted small" aria-live="polite">{ordered.length} פריטים</p>
      {ordered.length === 0 ? <div className="card"><Empty title="אין פריטים שמתאימים לסינון">נסו לנקות מסנן אחד או יותר.</Empty></div> : (
        <div className="table-wrap">
          <table className="t stack">
            <caption className="sr-only">רשימת הפריטים, ממוינת לפי {col.label}</caption>
            <thead><tr>
              <th scope="col" aria-sort={sort.key === 'title' ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>כותרת</th>
              {shown.map((c) => (
                <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                  <button className="sort" onClick={() => toggleSort(c.key)}>{c.label}<Icon name={sort.key === c.key ? (sort.dir === 1 ? 'up' : 'down') : 'sort'} size={14} /></button>
                </th>
              ))}
              <th scope="col"><span className="sr-only">פעולות</span></th>
            </tr></thead>
            <tbody>
              {ordered.map((i) => (
                <tr key={i.id} className={i.parent_id ? 'sub' : ''}>
                  <td className="title-cell"><a href={`#/item/${i.id}`}>{i.title}</a>{i.criminal_aspect && <span className="muted small"> · היבט פלילי</span>}{i.commencement_date && <span className="muted small"> · בתוקף</span>}</td>
                  {shown.map((c) => <td key={c.key} data-label={c.label} className={c.num ? 'nowrap' : ''}>{c.render ? c.render(i) : c.get(i)}</td>)}
                  <td><button className="quiet sm" onClick={() => setEdit(i)} aria-label={`עריכה מהירה: ${i.title}`}><Icon name="pen" size={16} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <QuickEdit item={edit} onClose={() => setEdit(null)} />}
      <p className="muted small" style={{ marginTop: 12 }}>הייצוא כולל רק פריטים שהתפקיד "{ROLE_LABELS[me.role]}" רשאי לראות, ורק את העמודות המוצגות.</p>
    </>
  );
}

/** Quick edit: a handful of fields, each disabled when the role may not change it. Saves through the repository. */
export function QuickEdit({ item, onClose }: { item: LegislativeItem; onClose: () => void }) {
  const { me, repo } = useStore();
  const t = useTables();
  const write = useWrite();
  const cur = repo.get('legislative_items', item.id) ?? item;
  const [f, setF] = useState({ coordination_status: cur.coordination_status, drafting_status: cur.drafting_status, pages_done: cur.pages_done, pages_total: cur.pages_total, stage_id: cur.stage_id, lead_referent_id: cur.lead_referent_id ?? '', drafter_id: cur.drafter_id ?? '' });
  const ctx = ctxFromTables(t);
  const can = (field: string, v?: unknown) => canWrite(me, 'legislative_items', field, cur as unknown as Record<string, unknown>, v, ctx);
  const save = () => {
    const patch: Partial<LegislativeItem> = {};
    (Object.keys(f) as (keyof typeof f)[]).forEach((k) => { const v = f[k] === '' ? undefined : f[k]; if (v !== cur[k as keyof LegislativeItem]) (patch as Record<string, unknown>)[k] = v; });
    if (!Object.keys(patch).length) return onClose();
    if (write(() => repo.update('legislative_items', cur.id, patch, cur.version, me), `נשמרו ${Object.keys(patch).length} שינויים`)) onClose();
  };
  const ppl = (role: string) => t.people.filter((p) => p.role === role);
  return (
    <Drawer title={`עריכה מהירה: ${cur.title}`} onClose={onClose}>
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="שלב בהליך"><select disabled={!can('stage_id')} value={f.stage_id} onChange={(e) => setF({ ...f, stage_id: e.target.value })}>{t.procedure_stages.map((s) => <option key={s.id} value={s.id}>{s.order}. {s.name}</option>)}</select></Field>
        <Field label="סטטוס תיאום"><select disabled={!can('coordination_status')} value={f.coordination_status} onChange={(e) => setF({ ...f, coordination_status: e.target.value as LegislativeItem['coordination_status'] })}>{Object.entries(STATUS.coordination).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
        <Field label="סטטוס הבניה"><select disabled={!can('drafting_status')} value={f.drafting_status} onChange={(e) => setF({ ...f, drafting_status: e.target.value as LegislativeItem['drafting_status'] })}>{Object.entries(STATUS.drafting).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
        <Field label="עמודים שהובנו"><input type="number" min={0} disabled={!can('pages_done')} value={f.pages_done} onChange={(e) => setF({ ...f, pages_done: Number(e.target.value) })} /></Field>
        <Field label="סך העמודים"><input type="number" min={0} disabled={!can('pages_total')} value={f.pages_total} onChange={(e) => setF({ ...f, pages_total: Number(e.target.value) })} /></Field>
        <Field label="רפרנט מוביל"><select disabled={!can('lead_referent_id')} value={f.lead_referent_id} onChange={(e) => setF({ ...f, lead_referent_id: e.target.value })}><option value="">— לא שויך —</option>{ppl('referent').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="מבנה"><select disabled={!can('drafter_id')} value={f.drafter_id} onChange={(e) => setF({ ...f, drafter_id: e.target.value })}><option value="">— לא שויך —</option>{ppl('drafter').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <div className="row end" style={{ gridColumn: '1 / -1' }}>
          <span className="muted small spacer">שדות אפורים: אין לתפקיד שלך הרשאה לשנות אותם. ההרשאה נבדקת שוב בשמירה.</span>
          <button type="button" className="ghost" onClick={onClose}>ביטול</button>
          <button type="submit">שמירה</button>
        </div>
      </form>
    </Drawer>
  );
}
