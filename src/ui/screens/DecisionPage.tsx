// One booklet decision: where it is, how long in each stage, comment rounds against the SLA, pages, and its effectiveness card.
import { useEffect, useState } from 'react';
import { DECISION_COMPLEXITY, DECISION_SLA, DECISION_STAGE_TEXT, DECISION_STAGES, DECISION_TRACKS } from '../../config/decisions';
import { canWrite, ctxFromTables, ROLE_LABELS } from '../../core/permissions';
import { canMove, currentStage, distributionSla, pagesEffect, rounds, spans, STAGE_MOVES, totalsByStage } from '../../core/decisions';
import type { Decision, DecisionStage } from '../../core/types';
import { Card, daysHe, daysText, Drawer, Empty, Field, fmtDate, Icon, Modal, PageHead, StatusBadge, Term, workDaysText } from '../kit';
import { useStore, useTables, useWrite } from '../store';
import { AnchorPanel } from '../anchors';

const MOVE_LABEL: Record<string, string> = {
  'received>distributed': 'הפצה לרפרנט',
  'distributed>awaiting_treasury': 'הערות נשלחו לאוצר',
  'distributed>done': 'סיום טיפול',
  'awaiting_treasury>distributed': 'תשובות האוצר התקבלו — סבב נוסף לרפרנט',
  'awaiting_treasury>done': 'סיום טיפול',
  'done>distributed': 'פתיחה מחדש — הפצה לרפרנט',
};

export default function DecisionPage({ id, anchor }: { id: string; anchor?: string }) {
  const { me, today } = useStore();
  useEffect(() => { if (anchor) requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' })); }, [anchor]);
  const t = useTables();
  const d = t.decisions.find((x) => x.id === id && !x.deleted_at);
  const [move, setMove] = useState<DecisionStage | null>(null);
  const [edit, setEdit] = useState(false);
  if (!d) return <><PageHead title="ההחלטה לא נמצאה" /><div className="card"><Empty title="אין החלטה כזו">ייתכן שהקישור ישן. <a href="#/decisions">לרשימת ההחלטות</a></Empty></div></>;

  const stage = currentStage(d);
  const sp = spans(d, today);
  const totals = totalsByStage(d, today);
  const rs = rounds(d, today);
  const dist = distributionSla(d);
  const pages = pagesEffect(d);
  const now = sp.at(-1);
  const referent = t.people.find((p) => p.id === d.referent_id);
  const moves = STAGE_MOVES[stage].filter((to) => canMove(me, d, to));
  const reached = new Set(d.stage_log?.map((e) => e.stage));
  const openRound = rs.find((r) => !r.responded);
  const item = t.legislative_items.find((i) => i.decision_id === d.id && !i.deleted_at);
  const hasBy = !!d.stage_log?.some((e) => e.by);

  return (
    <>
      <PageHead eyebrow={`החלטה ${d.number} · ${d.booklet ?? 'חוברת לא צוינה'} · עמ׳ ${d.page}`} title={d.title}
        lede={<span className="row" style={{ gap: 6 }}><span className="badge tone-info">{DECISION_TRACKS[d.kind].label}</span>{d.complexity ? <StatusBadge domain="complexity" value={d.complexity} label={`מורכבות ${DECISION_COMPLEXITY[d.complexity].label}`} /> : <span className="badge tone-idle">מורכבות טרם נקבעה</span>}<StatusBadge domain="dstage" value={stage} /></span>}>
        <a className="btn ghost" href="#/decisions"><Icon name="arrow" />לכל ההחלטות</a>
        <button className="ghost" onClick={() => setEdit(true)}><Icon name="pen" />פרטי ההחלטה</button>
      </PageHead>

      <Card id="where" title="איפה ההחלטה עכשיו" sub={<>ימים קלנדריים. <Term k="decision_stage">על השלבים</Term></>}>
        <ol className="dsteps" aria-label="שלבי ההחלטה">
          {DECISION_STAGES.map((s) => {
            const cls = s === stage ? 'now' : reached.has(s) ? 'done' : '';
            return (
              <li key={s} className={cls} aria-current={s === stage ? 'step' : undefined}>
                <b>{DECISION_STAGE_TEXT[s].label}</b>
                <span>{s === 'done' ? (stage === 'done' ? <>מאז <span className="num">{fmtDate(now?.from)}</span></> : '—') : reached.has(s) ? <>{daysHe(totals[s])}{d.stage_log!.filter((e) => e.stage === s).length > 1 ? ' בסך הכול' : ''}</> : 'טרם'}</span>
              </li>
            );
          })}
        </ol>
        <p className="now-line">
          {stage === 'done' ? <>הטיפול הסתיים ב-<span className="num">{fmtDate(now?.from)}</span>.</> :
            <>נמצאת <b>{daysHe(now?.days ?? 0)}</b> בשלב "{DECISION_STAGE_TEXT[stage].label}". הצעד הבא: {DECISION_STAGE_TEXT[stage].next}. באחריות: {stage === 'distributed' && referent ? referent.name : DECISION_STAGE_TEXT[stage].who}.</>}
          {openRound && <> <StatusBadge domain="sla" value={openRound.status} label={openRound.daysLeft! < 0 ? `המענה באיחור של ${daysText(-openRound.daysLeft!)}` : `המענה עד ${fmtDate(openRound.due)}`} /></>}
        </p>
        {moves.length > 0 ? (
          <div className="row">{moves.map((to) => <button key={to} className={to === 'done' ? 'ghost' : ''} onClick={() => setMove(to)}>{MOVE_LABEL[`${stage}>${to}`] ?? DECISION_STAGE_TEXT[to].label}</button>)}</div>
        ) : stage !== 'done' && <p className="muted small">אין לתפקיד "{ROLE_LABELS[me.role]}" פעולה בשלב הזה.</p>}
        {d.treasury_note && <p className="small" style={{ marginTop: 12 }}><b>הערת האוצר:</b> {d.treasury_note}</p>}
      </Card>

      <div className="grid c2">
        <Card id="sla" title={<><Term k="sla">יעדי זמן</Term> וסבבי הערות</>} sub={`סבב ראשון: ${DECISION_SLA.round1Days} ימים למענה הרפרנט · סבבים הבאים: ${DECISION_SLA.round2Days} ימים`}>
          <dl className="kv">
            <dt>הפצת התזכיר על ידי האוצר</dt><dd className="num">{fmtDate(d.memo_date)}</dd>
            <dt>הפצה לרפרנט</dt><dd className="num">{fmtDate(dist.distributed)}</dd>
            <dt>מהתזכיר עד ההפצה</dt><dd>{dist.days === undefined ? <span className="muted">טרם</span> : <StatusBadge domain="sla" value={dist.ok ? 'on_time' : 'late'} label={`${dist.ok ? 'בזמן' : 'באיחור'}: ${workDaysText(dist.days)} (יעד: ${workDaysText(DECISION_SLA.distributionBusinessDays)})`} />}</dd>
          </dl>
          {rs.length === 0 ? <p className="muted">ההחלטה טרם הופצה לרפרנט, ולכן אין עדיין סבבי הערות.</p> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="סבבי הערות" style={{ marginTop: 12 }}>
              <table className="t stack">
                <caption className="sr-only">סבבי הערות</caption>
                <thead><tr><th scope="col">סבב</th><th scope="col">הופץ</th><th scope="col">מועד מענה</th><th scope="col">נענה</th><th scope="col">מצב</th></tr></thead>
                <tbody>{rs.map((r) => (
                  <tr key={r.n}><td data-label="סבב"><span className="num">{r.n}</span></td><td data-label="הופץ" className="num">{fmtDate(r.distributed)}</td><td data-label="מועד מענה"><span className="num">{fmtDate(r.due)}</span><div className="muted small">{daysText(r.allowed)}</div></td>
                    <td data-label="נענה">{r.responded ? <><span className="num">{fmtDate(r.responded)}</span><div className="muted small">אחרי {daysText(r.took!)}</div></> : '—'}</td><td data-label="מצב"><StatusBadge domain="sla" value={r.status} /></td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Card>

        <Card id="pages" title={<Term k="pages_effect">אפקטיביות בעמודים</Term>} sub="כמה עמודים היו בהחלטה כשהתקבלה בייעוץ וחקיקה, וכמה הוגשו לממשלה">
          <dl className="kv">
            <dt>עמודים כפי שהתקבלה</dt><dd><span className="num">{pages.received ?? '—'}</span></dd>
            <dt>עמודים שהוגשו לממשלה</dt><dd>{pages.submitted !== undefined ? <span className="num">{pages.submitted}</span> : <span className="muted">טרם הוגשה</span>}</dd>
            <dt>שינוי</dt><dd>{pages.pct === undefined ? <span className="muted">יחושב כשיוזנו שני המספרים</span> : <b><span className="num">{pages.delta! > 0 ? '+' : ''}{pages.delta}</span> עמודים (<span className="num">{pages.pct > 0 ? '+' : ''}{pages.pct}%</span>)</b>}</dd>
          </dl>
          {item && me.role !== 'treasury' && <p className="small" style={{ marginTop: 12 }}>פרק החקיקה של ההחלטה: <a href={`#/item/${item.id}`}>{item.title}</a></p>}
        </Card>
      </div>

      <Card id="log" title="יומן השלבים" sub="כל מעבר נרשם בתאריך שלו ואינו נמחק. משך כל שלב מחושב מהיומן.">
        <div className="table-wrap" tabIndex={0} role="region" aria-label="יומן השלבים">
          <table className="t">
            <caption className="sr-only">יומן השלבים</caption>
            <thead><tr><th scope="col">שלב</th><th scope="col">מתאריך</th><th scope="col">עד</th><th scope="col">ימים</th>{hasBy && <th scope="col">עדכן/ה</th>}</tr></thead>
            <tbody>{sp.map((s, i) => (
              <tr key={i}><td><StatusBadge domain="dstage" value={s.stage} />{s.round ? <span className="muted small"> · סבב {s.round}</span> : null}</td><td className="num">{fmtDate(s.from)}</td>
                <td>{s.current ? 'היום' : <span className="num">{fmtDate(s.to)}</span>}</td><td className="num">{s.stage === 'done' ? '—' : s.days}</td>
                {hasBy && <td>{t.people.find((p) => p.id === d.stage_log?.[i]?.by)?.name ?? <span className="muted">—</span>}</td>}</tr>
            ))}</tbody>
          </table>
        </div>
      </Card>

      <AnchorPanel decision={d} />

      {move && <MoveDialog d={d} to={move} onClose={() => setMove(null)} />}
      {edit && <EditDecision d={d} onClose={() => setEdit(false)} />}
    </>
  );
}

function MoveDialog({ d, to, onClose }: { d: Decision; to: DecisionStage; onClose: () => void }) {
  const { me, repo, today } = useStore();
  const t = useTables();
  const write = useWrite();
  const from = currentStage(d);
  const last = d.stage_log?.at(-1)?.date ?? today;
  const [date, setDate] = useState(today);
  const [referent, setReferent] = useState(d.referent_id ?? '');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const needRef = to === 'distributed' && !d.referent_id;
  const submit = () => {
    if (date > today || date < last) { setErr(`התאריך חייב להיות בין ${fmtDate(last)} להיום`); return false; }
    if (needRef && !referent) { setErr('יש לבחור רפרנט לפני ההפצה'); return false; }
    const cur = repo.get('decisions', d.id) ?? d;
    const patch: Partial<Decision> = { stage: to, stage_log: [...(cur.stage_log ?? []), { stage: to, date, by: me.id }] };
    if (needRef) patch.referent_id = referent;
    if (note.trim() && me.role === 'treasury') patch.treasury_note = note.trim();
    // No undo: the stage log is append-only; a wrong move is corrected by the next move or by an admin.
    return write(() => repo.update('decisions', d.id, patch, cur.version, me), `ההחלטה עברה לשלב "${DECISION_STAGE_TEXT[to].label}"`, { undo: false });
  };
  return (
    <Modal title={MOVE_LABEL[`${from}>${to}`] ?? DECISION_STAGE_TEXT[to].label} onClose={onClose} onSubmit={submit} submitLabel="עדכון השלב">
      <p className="muted small">מ"{DECISION_STAGE_TEXT[from].label}" אל "{DECISION_STAGE_TEXT[to].label}". {to === 'distributed' ? `ההפצה פותחת סבב הערות: ${daysText((d.stage_log ?? []).some((e) => e.stage === 'distributed') ? DECISION_SLA.round2Days : DECISION_SLA.round1Days)} למענה.` : ''}</p>
      {(me.role === 'arrangements_lead' || me.role === 'admin')
        ? <Field label="תאריך המעבר" hint="ברירת המחדל: היום. אפשר לרשום תאריך מוקדם יותר, לא לפני השלב הקודם."><input type="date" min={last} max={today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        : <p className="small">המעבר יירשם בתאריך של היום, <span className="num">{fmtDate(today)}</span>, ובשמך.</p>}
      {needRef && <Field label="רפרנט בייעוץ וחקיקה"><select value={referent} onChange={(e) => setReferent(e.target.value)}><option value="">— בחירה —</option>{t.people.filter((p) => p.role === 'referent' && p.active !== false).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.unit}</option>)}</select></Field>}
      {me.role === 'treasury' && <Field label="הערה לייעוץ וחקיקה (לא חובה)"><textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
      {err && <p className="errmsg" role="alert">{err}</p>}
    </Modal>
  );
}

function EditDecision({ d, onClose }: { d: Decision; onClose: () => void }) {
  const { me, repo } = useStore();
  const t = useTables();
  const write = useWrite();
  const cur = repo.get('decisions', d.id) ?? d;
  const ctx = ctxFromTables(t);
  const can = (f: string) => canWrite(me, 'decisions', f, cur as unknown as Record<string, unknown>, undefined, ctx);
  const [f, setF] = useState({ number: cur.number, title: cur.title, booklet: cur.booklet ?? '', page: String(cur.page), kind: cur.kind, complexity: cur.complexity ?? '', referent_id: cur.referent_id ?? '', memo_date: cur.memo_date ?? '', pages_received: cur.pages_received?.toString() ?? '', pages_submitted: cur.pages_submitted?.toString() ?? '', treasury_note: cur.treasury_note ?? '' });
  const num = (v: string) => (v === '' ? undefined : Number(v));
  const save = () => {
    const next: Record<string, unknown> = { number: f.number, title: f.title, booklet: f.booklet || undefined, page: Number(f.page), kind: f.kind, complexity: f.complexity || undefined, referent_id: f.referent_id || undefined, memo_date: f.memo_date || undefined, pages_received: num(f.pages_received), pages_submitted: num(f.pages_submitted), treasury_note: f.treasury_note || undefined };
    const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== (cur as unknown as Record<string, unknown>)[k]));
    if (!Object.keys(patch).length) return onClose();
    if (write(() => repo.update('decisions', cur.id, patch as Partial<Decision>, cur.version, me), `נשמרו ${Object.keys(patch).length} שינויים`)) onClose();
  };
  return (
    <Drawer title={`פרטי ההחלטה: ${cur.title}`} onClose={onClose}>
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="מספר ההחלטה"><input disabled={!can('number')} value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></Field>
        <Field label="עמוד בחוברת"><input type="number" min={1} disabled={!can('page')} value={f.page} onChange={(e) => setF({ ...f, page: e.target.value })} /></Field>
        <Field label="כותרת"><input disabled={!can('title')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="חוברת"><input disabled={!can('booklet')} value={f.booklet} onChange={(e) => setF({ ...f, booklet: e.target.value })} /></Field>
        <Field label="מסלול"><select disabled={!can('kind')} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Decision['kind'] })}>{Object.entries(DECISION_TRACKS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
        <Field label={<Term k="complexity">מורכבות</Term>}><select disabled={!can('complexity')} value={f.complexity} onChange={(e) => setF({ ...f, complexity: e.target.value as never })}><option value="">טרם נקבעה</option>{Object.entries(DECISION_COMPLEXITY).map(([k, v]) => <option key={k} value={k}>{v.label} — {v.note}</option>)}</select></Field>
        <Field label="רפרנט"><select disabled={!can('referent_id')} value={f.referent_id} onChange={(e) => setF({ ...f, referent_id: e.target.value })}><option value="">— לא שויך —</option>{t.people.filter((p) => p.role === 'referent').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="תאריך הפצת התזכיר"><input type="date" disabled={!can('memo_date')} value={f.memo_date} onChange={(e) => setF({ ...f, memo_date: e.target.value })} /></Field>
        <Field label="עמודים כפי שהתקבלה"><input type="number" min={0} disabled={!can('pages_received')} value={f.pages_received} onChange={(e) => setF({ ...f, pages_received: e.target.value })} /></Field>
        <Field label="עמודים שהוגשו לממשלה"><input type="number" min={0} disabled={!can('pages_submitted')} value={f.pages_submitted} onChange={(e) => setF({ ...f, pages_submitted: e.target.value })} /></Field>
        <Field label="הערת האוצר"><textarea disabled={!can('treasury_note')} value={f.treasury_note} onChange={(e) => setF({ ...f, treasury_note: e.target.value })} /></Field>
        <div className="row end" style={{ gridColumn: '1 / -1' }}>
          <span className="muted small spacer">שדות אפורים: אין לתפקיד שלך הרשאה לשנות אותם. ההרשאה נבדקת שוב בשמירה.</span>
          <button type="button" className="ghost" onClick={onClose}>ביטול</button>
          <button type="submit">שמירה</button>
        </div>
      </form>
    </Drawer>
  );
}
