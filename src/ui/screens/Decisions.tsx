// Booklet decisions: which decisions exist, where each one is, how long it has been there, and which round is due.
import { useMemo, useState } from 'react';
import { DECISION_COMPLEXITY, DECISION_SLA, DECISION_STAGE_TEXT, DECISION_STAGES, DECISION_TRACKS } from '../../config/decisions';
import { statusDef } from '../../config/statuses';
import { canCreate, ctxFromTables, ROLE_LABELS } from '../../core/permissions';
import { currentStage, daysInStage, pagesEffect, rounds } from '../../core/decisions';
import { cardStatus } from '../../core/anchors';
import type { Decision, DecisionStage } from '../../core/types';
import { daysHe, daysText, downloadFile, Empty, Field, Icon, Modal, PageHead, StatusBadge, Tabs, Term, toCSV } from '../kit';
import { useStore, useTables, useWrite } from '../store';
import { hashParams } from './Items';

type Track = 'all' | 'efficiency' | 'program';
type Scope = 'all' | 'mine' | 'awaiting' | 'active';

/** One line per decision, computed once: the list, the filters and the export all use it. */
export function useDecisionRows() {
  const { today } = useStore();
  const t = useTables();
  const cycle = activeCycle(t);
  return useMemo(() => t.decisions.filter((d) => !d.deleted_at && d.cycle_id === cycle).map((d) => {
    const stage = currentStage(d);
    const rs = rounds(d, today);
    const open = rs.find((r) => !r.responded);
    const last = rs.at(-1);
    const card = cardStatus(t.anchor_cards.find((c) => c.decision_id === d.id && !c.deleted_at));
    return { d, stage, days: daysInStage(d, today), rounds: rs, open, last, pages: pagesEffect(d), card,
      referent: t.people.find((p) => p.id === d.referent_id)?.name };
  }).sort((a, b) => Number(a.d.number) - Number(b.d.number) || a.d.title.localeCompare(b.d.title)), [t, today, cycle]);
}
export type DecisionRow = ReturnType<typeof useDecisionRows>[number];

/** The open Arrangements Law cycle (the latest one that is not closed). */
export const activeCycle = (t: { cycles: { id: string; closed?: boolean; deleted_at?: string }[] }) =>
  [...t.cycles].reverse().find((c) => !c.closed && !c.deleted_at)?.id ?? t.cycles.at(-1)?.id ?? '';

export const roundText = (r: DecisionRow) => {
  if (r.open) return { status: r.open.status, text: r.open.daysLeft! < 0 ? `סבב ${r.open.n}: באיחור של ${daysText(-r.open.daysLeft!)}` : r.open.daysLeft === 0 ? `סבב ${r.open.n}: המענה היום` : `סבב ${r.open.n}: ${r.open.daysLeft === 1 ? 'נותר יום אחד' : `נותרו ${daysText(r.open.daysLeft!)}`}` };
  if (r.last) return { status: r.last.status, text: `סבב ${r.last.n}: ${statusDef('sla', r.last.status).label} (${daysText(r.last.took!)})` };
  return undefined;
};

export default function Decisions() {
  const { me, log, today } = useStore();
  const t = useTables();
  const all = useDecisionRows();
  const p = hashParams();
  const treasury = me.role === 'treasury';
  const [track, setTrack] = useState<Track>((p.get('track') as Track) ?? 'all');
  const [scope, setScope] = useState<Scope>((p.get('scope') as Scope) ?? (treasury ? 'awaiting' : me.role === 'referent' ? 'mine' : 'all'));
  const [stage, setStage] = useState(p.get('stage') ?? '');
  const [cx, setCx] = useState(p.get('cx') ?? '');
  const [sla, setSla] = useState(p.get('sla') ?? '');
  const [booklet, setBooklet] = useState('');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);

  const booklets = [...new Set(all.map((r) => r.d.booklet).filter(Boolean))] as string[];
  const inScope = all.filter((r) => scope === 'all' || (scope === 'mine' ? r.d.referent_id === me.id : scope === 'awaiting' ? r.stage === 'awaiting_treasury' : r.stage !== 'done'));
  const rows = inScope.filter((r) => {
    if (track !== 'all' && r.d.kind !== track) return false;
    if (stage && r.stage !== stage) return false;
    if (cx && r.d.complexity !== cx) return false;
    if (booklet && r.d.booklet !== booklet) return false;
    if (sla === 'overdue' && r.open?.status !== 'overdue') return false;
    if (sla === 'due_soon' && r.open?.status !== 'due_soon') return false;
    if (sla === 'late' && !r.rounds.some((x) => x.status === 'late' || x.status === 'overdue')) return false;
    if (q && !`${r.d.number} ${r.d.title} ${r.referent ?? ''}`.includes(q)) return false;
    return true;
  });
  const count = (k: Track) => inScope.filter((r) => k === 'all' || r.d.kind === k).length;
  const active = [stage, cx, sla, booklet, q].filter(Boolean).length;
  // KPIs describe the whole cycle, whatever the scope dropdown says; clicking one filters the list.
  const byStage = (s: DecisionStage) => all.filter((r) => r.stage === s).length;
  const overdue = all.filter((r) => r.open?.status === 'overdue').length;
  const dueSoon = all.filter((r) => r.open?.status === 'due_soon').length;
  const mayAdd = canCreate(me, 'decisions', { title: 'x' }, ctxFromTables(t));

  const exportCsv = () => {
    downloadFile(`legislation360-decisions-${today}.csv`, toCSV([
      ['מספר', 'כותרת', 'חוברת', 'עמוד', 'מסלול', 'מורכבות', 'שלב', 'ימים בשלב', 'רפרנט', 'סבב הערות', 'עמודים שהתקבלו', 'עמודים שהוגשו', 'מדידת אפקטיביות'],
      ...rows.map((r) => [r.d.number, r.d.title, r.d.booklet ?? '', r.d.page, DECISION_TRACKS[r.d.kind].label, r.d.complexity ? DECISION_COMPLEXITY[r.d.complexity].label : '',
        DECISION_STAGE_TEXT[r.stage].label, r.days, r.referent ?? '', roundText(r)?.text ?? '', r.pages.received ?? '', r.pages.submitted ?? '', statusDef('acard', r.card.state).label]),
    ]));
    log('decisions', 'export', String(rows.length));
  };

  return (
    <>
      <PageHead eyebrow={treasury ? 'משרד האוצר · חוק ההסדרים 2027–2028' : 'חוק ההסדרים 2027–2028'} title="החלטות החוברת"
        lede={<>כל ההחלטות בחוברות, באיזה <Term k="decision_stage">שלב</Term> כל אחת וכמה ימים היא שם. <Term k="comment_round">סבב הערות</Term>: {DECISION_SLA.round1Days} ימים בסבב הראשון ו-{DECISION_SLA.round2Days} ימים בסבבים הבאים — ימים קלנדריים.</>}>
        {mayAdd && <button onClick={() => setAdding(true)}><Icon name="flag" />{treasury ? 'הגשת החלטה חדשה' : 'החלטה חדשה'}</button>}
        <button className="ghost" onClick={exportCsv}><Icon name="download" />ייצוא CSV ({rows.length})</button>
      </PageHead>

      <div className="grid c4 rise" style={{ marginBottom: 18 }}>
        {(['received', 'distributed', 'awaiting_treasury'] as DecisionStage[]).map((s) => (
          <button key={s} className={`card kpi${stage === s ? ' on' : ''}`} style={{ textAlign: 'start', cursor: 'pointer' }} aria-pressed={stage === s} onClick={() => { setStage(stage === s ? '' : s); setScope('all'); }}>
            <span className="label"><StatusBadge domain="dstage" value={s} /></span>
            <span className="value">{byStage(s)}</span>
            <span className="ctx">באחריות: {DECISION_STAGE_TEXT[s].who}</span>
          </button>
        ))}
        <button className="card kpi" style={{ textAlign: 'start', cursor: 'pointer' }} aria-pressed={sla === 'overdue'} onClick={() => { setSla(sla === 'overdue' ? '' : 'overdue'); setScope('all'); }}>
          <span className="label"><StatusBadge domain="sla" value="overdue" label="סבבים שעבר מועדם" /></span>
          <span className="value">{overdue}</span>
          <span className="ctx">{dueSoon === 0 ? 'אין סבבים שמועדם היום או מחר' : dueSoon === 1 ? 'ועוד סבב אחד שמועדו היום או מחר' : `ועוד ${dueSoon} סבבים שמועדם היום או מחר`}</span>
        </button>
      </div>

      <Tabs<Track> label="מסלול" value={track} onChange={setTrack}
        tabs={[['all', `הכול (${count('all')})`], ['efficiency', `${DECISION_TRACKS.efficiency.label} (${count('efficiency')})`], ['program', `${DECISION_TRACKS.program.label} (${count('program')})`]]} />

      <div className="toolbar" role="search">
        <label className="sr-only" htmlFor="dq">חיפוש</label>
        <input id="dq" type="search" placeholder="חיפוש לפי מספר, כותרת או רפרנט" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="sr-only" htmlFor="dscope">היקף</label>
        <select id="dscope" value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
          <option value="all">כל ההחלטות</option>
          <option value="active">בטיפול (ללא סיום טיפול)</option>
          {me.role === 'referent' && <option value="mine">שהופצו אליי</option>}
          <option value="awaiting">{treasury ? 'ממתינות לתשובתכם' : 'ממתינות לתשובות מהאוצר'}</option>
        </select>
        <label className="sr-only" htmlFor="dstage">שלב</label>
        <select id="dstage" value={stage} onChange={(e) => setStage(e.target.value)}>
          <option value="">כל השלבים</option>{DECISION_STAGES.map((s) => <option key={s} value={s}>{DECISION_STAGE_TEXT[s].label}</option>)}
        </select>
        <label className="sr-only" htmlFor="dcx">מורכבות</label>
        <select id="dcx" value={cx} onChange={(e) => setCx(e.target.value)}>
          <option value="">כל רמות המורכבות</option>{Object.entries(DECISION_COMPLEXITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <label className="sr-only" htmlFor="dsla">יעדי זמן</label>
        <select id="dsla" value={sla} onChange={(e) => setSla(e.target.value)}>
          <option value="">כל מצבי יעדי הזמן</option><option value="overdue">עבר המועד</option><option value="due_soon">המועד היום או מחר</option><option value="late">היה איחור בסבב כלשהו</option>
        </select>
        {booklets.length > 1 && <>
          <label className="sr-only" htmlFor="dbk">חוברת</label>
          <select id="dbk" value={booklet} onChange={(e) => setBooklet(e.target.value)}>
            <option value="">כל החוברות</option>{booklets.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </>}
        {active > 0 && <button className="quiet" onClick={() => { setStage(''); setCx(''); setSla(''); setBooklet(''); setQ(''); }}>ניקוי {active} מסננים</button>}
        <span className="muted small" aria-live="polite">{rows.length} החלטות</span>
      </div>

      {rows.length === 0 ? <div className="card"><Empty title={scope === 'awaiting' && treasury ? 'אין החלטות שממתינות לתשובתכם' : 'אין החלטות שמתאימות לסינון'}>{scope !== 'all' ? <button className="quiet" onClick={() => setScope('all')}>הצגת כל ההחלטות</button> : 'נסו לנקות מסנן.'}</Empty></div> : (
        <div className="table-wrap">
          <table className="t stack">
            <caption className="sr-only">החלטות החוברת, לפי מספר ההחלטה</caption>
            <thead><tr>
              <th scope="col">מס׳</th><th scope="col">החלטה</th><th scope="col"><Term k="booklet">חוברת</Term></th>
              <th scope="col"><Term k="complexity">מורכבות</Term></th><th scope="col">שלב</th><th scope="col">רפרנט</th><th scope="col"><Term k="comment_round">סבב הערות</Term></th>
              <th scope="col"><Term k="pages_effect">עמודים</Term></th>{!treasury && <th scope="col"><Term k="anchors">מדידה</Term></th>}
            </tr></thead>
            <tbody>
              {rows.map((r) => { const rt = roundText(r); return (
                <tr key={r.d.id}>
                  <td data-label="מס׳" className="num">{r.d.number}</td>
                  <td className="title-cell"><a href={`#/decision/${r.d.id}`}>{r.d.title}</a><div className="muted small">{DECISION_TRACKS[r.d.kind].label}</div></td>
                  <td data-label="חוברת" className="nowrap">{r.d.booklet ? r.d.booklet.split(' — ')[0].replace('חוברת ', '') : '—'} · עמ׳ <span className="num">{r.d.page}</span></td>
                  <td data-label="מורכבות">{r.d.complexity ? <StatusBadge domain="complexity" value={r.d.complexity} /> : <span className="muted">טרם נקבעה</span>}</td>
                  <td data-label="שלב"><StatusBadge domain="dstage" value={r.stage} />{r.stage !== 'done' && <div className="muted small">{daysHe(r.days)} בשלב</div>}</td>
                  <td data-label="רפרנט" className="nowrap">{r.referent ?? <span className="muted">לא שויך</span>}</td>
                  <td data-label="סבב הערות">{rt ? <StatusBadge domain="sla" value={rt.status} label={rt.text} /> : <span className="muted">טרם הופץ</span>}</td>
                  <td data-label="עמודים" className="nowrap"><span className="num">{r.pages.received ?? '—'}</span>{r.pages.submitted !== undefined && <> ← <span className="num">{r.pages.submitted}</span></>}</td>
                  {!treasury && <td data-label="מדידה"><StatusBadge domain="acard" value={r.card.state} /></td>}
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small" style={{ marginTop: 12 }}>
        עמודים: כפי שההחלטה התקבלה בייעוץ וחקיקה ← כפי שהוגשה לממשלה. {treasury ? `אתם צופים בתור ${ROLE_LABELS.treasury}: רואים את ההחלטות בלבד, ועונים על הערות כשההחלטה ממתינה לכם.` : ''}
      </p>
      {adding && <NewDecision onClose={() => setAdding(false)} booklets={booklets} />}
    </>
  );
}

function NewDecision({ onClose, booklets }: { onClose: () => void; booklets: string[] }) {
  const { me, repo, today } = useStore();
  const t = useTables();
  const write = useWrite();
  const [f, setF] = useState({ number: '', title: '', booklet: booklets[0] ?? '', page: '', kind: 'program' as Decision['kind'], memo_date: '', pages_received: '' });
  const [err, setErr] = useState('');
  const submit = () => {
    if (!f.title.trim() || !f.number.trim() || !Number(f.page)) { setErr('חובה למלא מספר, כותרת ועמוד בחוברת'); return false; }
    const ok = write(() => repo.create('decisions', {
      cycle_id: activeCycle(t), number: f.number.trim(), title: f.title.trim(), booklet: f.booklet.trim() || undefined, page: Number(f.page), kind: f.kind,
      group: f.kind === 'efficiency' ? 'fiscal' : 'structural', budget_linked: f.kind === 'efficiency', memo_date: f.memo_date || undefined,
      pages_received: f.pages_received === '' ? undefined : Number(f.pages_received), stage: 'received', stage_log: [{ stage: 'received', date: today, by: me.id }],
    } as never, me), 'ההחלטה נקלטה בשלב "התקבל מהאוצר"');
    return ok;
  };
  return (
    <Modal title="החלטה חדשה בחוברת" onClose={onClose} onSubmit={submit} submitLabel="קליטת ההחלטה">
      <p className="muted small">ההחלטה תיקלט בשלב "התקבל מהאוצר". מתכלל חוק ההסדרים יקבע מורכבות וישייך רפרנט.</p>
      <div className="form-grid">
        <Field label="מספר ההחלטה"><input required value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></Field>
        <Field label="עמוד בחוברת"><input required type="number" min={1} value={f.page} onChange={(e) => setF({ ...f, page: e.target.value })} /></Field>
        <Field label="כותרת"><input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="חוברת"><input list="booklets" value={f.booklet} onChange={(e) => setF({ ...f, booklet: e.target.value })} /><datalist id="booklets">{booklets.map((b) => <option key={b} value={b} />)}</datalist></Field>
        <Field label="מסלול"><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Decision['kind'] })}>{Object.entries(DECISION_TRACKS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
        <Field label="תאריך הפצת התזכיר" hint="אם לא ידוע, השאירו ריק. לא עתידי."><input type="date" max={today} value={f.memo_date} onChange={(e) => setF({ ...f, memo_date: e.target.value })} /></Field>
        <Field label="מספר העמודים בהחלטה"><input type="number" min={0} value={f.pages_received} onChange={(e) => setF({ ...f, pages_received: e.target.value })} /></Field>
      </div>
      {err && <p className="errmsg" role="alert">{err}</p>}
    </Modal>
  );
}
