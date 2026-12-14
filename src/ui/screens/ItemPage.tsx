import { isSafeUrl } from '../../core/validation';
import { useEffect, useMemo, useState } from 'react';
import { canWrite, ctxFromTables } from '../../core/permissions';
import { ACTIVITY_TYPES } from '../../config/measurement';
import { STATUS } from '../../config/statuses';
import { addDays, daysBetween, diagnoseItem, DIAGNOSIS_LABELS, EXCEPTION_ACTION, EXCEPTION_LABELS, findExceptions, itemSeverity, measurementSchedule, suggestConclusion } from '../../core/rules';
import type { CoordinationRequest, DecisionNeeded, ExPostConclusion, Milestone } from '../../core/types';
import { Bar, Card, Empty, Field, fmtDate, Icon, Modal, PageHead, SeverityTag, StatusBadge, Term } from '../kit';
import { GatePanel, IndicatorList } from '../measure';
import { useStore, useTables, useWrite } from '../store';
import { QuickEdit } from './Items';
import { confirmItems } from './MyWork';

const SECTIONS: [string, string][] = [
  ['statuses', 'מצב'], ['people', 'אנשים'], ['milestones', 'אבני דרך'], ['coordination', 'תיאומים'], ['tasks', 'משימות'],
  ['gates', 'שערי מדידה'], ['indicators', 'מדדים'], ['documents', 'מסמכים'], ['history', 'היסטוריה'],
];

export function ItemPage({ id, anchor }: { id: string; anchor?: string }) {
  const { me, repo, today, log } = useStore();
  const t = useTables();
  const write = useWrite();
  const item = t.legislative_items.find((i) => i.id === id);
  const hits = useMemo(() => findExceptions(t, today).filter((h) => h.item_id === id), [t, today, id]);
  const [quick, setQuick] = useState(false);
  const [msEdit, setMsEdit] = useState<Milestone | null>(null);
  const [dnEdit, setDnEdit] = useState<DecisionNeeded | null>(null);
  const [newTask, setNewTask] = useState(false);
  const [review, setReview] = useState(false);
  useEffect(() => {
    if (anchor && anchor !== 'top') requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' }));
  }, [anchor]);
  if (!item) return <><PageHead title="הפריט לא נמצא" /><p><a href="#/items">חזרה לכל הפריטים</a></p></>;

  const ctx = ctxFromTables(t);
  const can = (table: string, field: string, row: Record<string, unknown>, v?: unknown) => canWrite(me, table, field, row, v, ctx);
  const person = (pid?: string) => t.people.find((p) => p.id === pid)?.name ?? 'לא שויך';
  const stage = t.procedure_stages.find((s) => s.id === item.stage_id);
  const parent = item.parent_id ? t.legislative_items.find((i) => i.id === item.parent_id) : undefined;
  const signs = t.legislative_items.filter((i) => i.parent_id === item.id);
  const ms = t.milestones.filter((m) => m.item_id === id);
  const crs = t.coordination_requests.filter((c) => c.item_id === id).sort((a, b) => (a.role === 'approver' ? -1 : 1) - (b.role === 'approver' ? -1 : 1));
  const dns = t.decisions_needed.filter((d) => d.item_id === id);
  const tasks = t.tasks.filter((k) => k.item_id === id);
  const docs = t.documents.filter((d) => d.item_id === id);
  const audit = repo.audit().filter((a) => a.row_id === id || tasks.some((k) => k.id === a.row_id) || ms.some((m) => m.id === a.row_id) || t.measurement_gates.some((g) => g.item_id === id && g.id === a.row_id)).slice(-15).reverse();
  const canConfirm = can('legislative_items', 'last_confirmed', item as unknown as Record<string, unknown>);
  const sev = itemSeverity(hits, id);
  const diag = item.commencement_date ? diagnoseItem(t, item) : undefined;
  const reviews = t.ex_post_reviews.filter((r) => r.item_id === id);

  return (
    <>
      <nav aria-label="פירורי לחם" className="small muted" style={{ marginBottom: 8 }}>
        <a href="#/items">כל הפריטים</a>{parent && <> / <a href={`#/item/${parent.id}`}>{parent.title}</a></>}
      </nav>
      <PageHead eyebrow={`${ACTIVITY_TYPES[item.legislation_type].label} · ${item.lead_ministry ?? ''}${item.criminal_aspect ? ' · היבט פלילי' : ''}`} title={item.title}
        lede={<>תיקון ל{item.amended_laws.join(', ')} · שלב: <b>{stage?.name}</b>{item.commencement_date && <> · בתוקף מ-<span className="num">{fmtDate(item.commencement_date)}</span></>}{item.expiry_date && <> · פוקע ב-<span className="num">{fmtDate(item.expiry_date)}</span></>}</>}>
        <SeverityTag s={sev} />
        {item.last_confirmed === today ? <StatusBadge domain="confirm" value="today" /> : canConfirm && <button onClick={() => write(() => { confirmItems(repo, me, [item], today); log('item', 'confirm', '1'); }, 'הפריט אושרר')}><Icon name="check" />אשרור: המידע עדכני</button>}
        <button className="ghost" onClick={() => setQuick(true)}><Icon name="pen" />עריכה מהירה</button>
      </PageHead>

      <section className="progress-steps" aria-label="שלבי ההליך" style={{ marginBottom: 22 }}>
        <p className="small"><b>שלב {stage?.order} מתוך {t.procedure_stages.length}: {stage?.name}</b>{(() => { const next = t.procedure_stages.find((s) => s.order === (stage?.order ?? 0) + 1); return next ? <span className="muted"> · הבא: {next.name}</span> : null; })()}</p>
        <ol>
          {t.procedure_stages.map((s) => <li key={s.id} className={s.order < (stage?.order ?? 0) ? 'done' : s.id === item.stage_id ? 'now' : ''} aria-current={s.id === item.stage_id ? 'step' : undefined} title={`${s.order}. ${s.name}`}><span className="sr-only">{s.order}. {s.name}{s.order < (stage?.order ?? 0) ? ' (הושלם)' : s.id === item.stage_id ? ' (השלב הנוכחי)' : ''}</span></li>)}
        </ol>
      </section>

      {hits.length > 0 && (
        <Card id="top" title="חריגים בפריט" sub="לחיצה מובילה לחלק בדף שבו מטפלים בחריג">
          <ul className="list">{hits.map((h, i) => (
            <li key={i}><SeverityTag s={h.severity} /><div className="grow"><a href={`#/item/${id}/${h.anchor}`} onClick={() => log('item', 'exception_open', `${h.kind}:${id}`)}>{EXCEPTION_LABELS[h.kind]}</a>{h.detail && <span className="muted"> · {h.detail}</span>}<div className="meta">לפעולה: {EXCEPTION_ACTION[h.kind]} · אחראי: {person(h.owner_id)}</div></div></li>
          ))}</ul>
        </Card>
      )}

      <nav className="jump no-print" aria-label="חלקי הדף">
        {SECTIONS.map(([k, l]) => <a key={k} href={`#/item/${id}/${k}`}>{l}</a>)}
      </nav>

      <div className="grid c2">
        <Card id="statuses" title="מצב">
          <dl className="kv">
            <dt>מדיניות</dt><dd><StatusBadge domain="policy" value={item.policy_status} /></dd>
            <dt>תיאום</dt><dd><StatusBadge domain="coordination" value={item.coordination_status} /></dd>
            <dt><Term k="drafting">הבניה</Term></dt><dd><StatusBadge domain="drafting" value={item.drafting_status} /></dd>
            <dt>עמודים</dt><dd style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Bar value={item.pages_done} max={item.pages_total} label="עמודים שהובנו" /><span className="num">{item.pages_done}/{item.pages_total}</span></dd>
            <dt>אשרור אחרון</dt><dd className="num">{fmtDate(item.last_confirmed)}</dd>
            {item.knesset_committee && <><dt>ועדת כנסת</dt><dd>{item.knesset_committee}</dd></>}
          </dl>
          {signs.length > 0 && <><h3 style={{ marginTop: 14 }}>סימנים בפרק</h3><ul>{signs.map((s) => <li key={s.id}><a href={`#/item/${s.id}`}>{s.title}</a></li>)}</ul><p className="muted small">הפרק פוצל: הסימנים הם יחידות העבודה, והפרק עצמו אינו נספר במדדים.</p></>}
        </Card>
        <Card id="people" title="אנשים">
          <dl className="kv">
            <dt><Term k="lead_referent">רפרנט מוביל</Term></dt><dd>{person(item.lead_referent_id)}</dd>
            <dt><Term k="drafter">מבנה</Term></dt><dd>{person(item.drafter_id)}</dd>
            <dt>אחראי מדידה</dt><dd>{person(t.measurement_gates.find((g) => g.item_id === id && g.gate === 1)?.measurement_owner_id)}</dd>
          </dl>
          <button className="ghost sm" style={{ marginTop: 10 }} onClick={() => setQuick(true)}>שינוי שיוך</button>
        </Card>
      </div>

      {!item.commencement_date && (
        <Card id="milestones" title={<Term k="milestone">אבני דרך</Term>} sub="מועד מקורי מול מועד נוכחי. דחייה מסומנת כחריג עד שמאשרים מועד חדש או חוזרים למסלול.">
          {ms.length === 0 ? <Empty title="אין אבני דרך" /> : (
            <div className="table-wrap"><table className="t stack"><thead><tr><th scope="col">אבן דרך</th><th scope="col">מקורי</th><th scope="col">נוכחי</th><th scope="col">בפועל</th><th scope="col">מצב</th><th scope="col"><span className="sr-only">פעולות</span></th></tr></thead>
              <tbody>{ms.map((m) => {
                const slip = daysBetween(m.planned_original, m.planned_current);
                return (
                  <tr key={m.id}>
                    <td className="title-cell">{m.label}</td>
                    <td data-label="מקורי" className="num">{fmtDate(m.planned_original)}</td>
                    <td data-label="נוכחי" className="num">{fmtDate(m.planned_current)}</td>
                    <td data-label="בפועל" className="num">{fmtDate(m.actual)}</td>
                    <td data-label="מצב">{m.actual ? <StatusBadge domain="task" value="done" label="הושלם" /> : slip > 0 ? <StatusBadge domain="task" value="overdue" label={`נדחה ב-${slip} ימים`} /> : m.planned_current < today ? <StatusBadge domain="task" value="overdue" label="עבר המועד" /> : <StatusBadge domain="task" value="open" label="במסלול" />}</td>
                    <td>{can('milestones', 'actual', m as unknown as Record<string, unknown>) && <button className="quiet sm" onClick={() => setMsEdit(m)}>עדכון</button>}</td>
                  </tr>
                );
              })}</tbody></table></div>
          )}
        </Card>
      )}

      {!item.commencement_date && (
        <div className="grid c2">
          <Card id="coordination" title="תיאומים" sub="מי מאשר, מי מתנגד ומי לא הגיב">
            {crs.length === 0 ? <Empty title="אין בקשות תיאום" /> : (
              <ul className="list">{crs.map((c) => <CoordRow key={c.id} c={c} />)}</ul>
            )}
            {dns.length > 0 && <>
              <h3 style={{ marginTop: 14 }}><Term k="decision_needed">פריטים להכרעה</Term></h3>
              <ul className="list">{dns.map((d) => (
                <li key={d.id}>
                  {d.resolution ? <StatusBadge domain="task" value="done" label="הוכרע" /> : d.due < today ? <StatusBadge domain="task" value="blocked" label="עבר מועד ההכרעה" /> : <StatusBadge domain="task" value="open" label="ממתין להכרעה" />}
                  <div className="grow"><div>{d.issue}</div><div className="meta">מעורבים: {d.involved.join(', ')} · מועד: <span className="num">{fmtDate(d.due)}</span>{d.resolution && <> · הכרעה: {d.resolution}</>}</div></div>
                  {!d.resolution && can('decisions_needed', 'resolution', d as unknown as Record<string, unknown>) && <button className="ghost sm" onClick={() => setDnEdit(d)}>רישום הכרעה</button>}
                </li>
              ))}</ul>
            </>}
          </Card>
          <Card id="tasks" title="משימות" aside={can('tasks', '*', { item_id: id, owner_id: me.id }) && <button className="ghost sm" onClick={() => setNewTask(true)}>משימה חדשה</button>}>
            {tasks.length === 0 ? <Empty title="אין משימות" /> : (
              <ul className="list">{tasks.map((k) => (
                <li key={k.id}>
                  <StatusBadge domain="task" value={k.status !== 'done' && k.due < today ? 'overdue' : k.status} />
                  <div className="grow"><div>{k.title}</div><div className="meta">{person(k.owner_id)} · עד <span className="num">{fmtDate(k.due)}</span>{k.blocks_milestone_id && ' · חוסמת אבן דרך'}{k.source === 'ai_suggestion' && ' · מהצעה שאושרה'}</div></div>
                  {k.status !== 'done' && can('tasks', 'status', k as unknown as Record<string, unknown>) && <button className="ghost sm" onClick={() => write(() => { repo.update('tasks', k.id, { status: 'done' }, k.version, me); log('item', 'exception_closed', `${k.blocks_milestone_id ? 'task_blocking_overdue' : 'task_overdue'}:${k.item_id}`); }, 'המשימה סומנה כבוצעה')}>בוצעה</button>}
                </li>
              ))}</ul>
            )}
          </Card>
        </div>
      )}

      <Card id="gates" title="שערי מדידה" sub="שער 1 לפני הפצת התזכיר · שער 2 לפני ההנחה על שולחן הכנסת"><GatePanel item={item} /></Card>

      {item.commencement_date && diag && (
        <Card id="expost" title="אבחנה ובדיקה בדיעבד" sub={<>נקודות מדידה: {measurementSchedule(item.commencement_date, item.expiry_date).map((p) => `${p.label} ${fmtDate(p.date)}`).join(' · ')}</>}
          aside={can('ex_post_reviews', '*', { item_id: id }) && <button className="ghost sm" onClick={() => setReview(true)}>רישום בדיקה בדיעבד</button>}>
          <dl className="kv">
            <dt><Term k="tool">מדדי כלי</Term></dt><dd>{diag.tool === undefined ? 'אין די נתונים' : diag.tool ? 'הושגו' : 'לא הושגו'}</dd>
            <dt><Term k="goal">מדדי יעד</Term></dt><dd>{diag.goal === undefined ? 'אין די נתונים' : diag.goal ? 'הושגו' : 'לא הושגו'}</dd>
            <dt><Term k="diagnosis">אבחנה</Term></dt><dd><StatusBadge domain="diagnosis" value={diag.diagnosis} /> <span className="muted">{DIAGNOSIS_LABELS[diag.diagnosis]}</span></dd>
          </dl>
          {reviews.map((r) => <p key={r.id} className="small" style={{ marginTop: 10 }}><StatusBadge domain="conclusion" value={r.conclusion} /> <span className="num">{fmtDate(r.date)}</span> · {r.recommendation}</p>)}
        </Card>
      )}

      <Card id="indicators" title="מדדים" sub="מסודרים מכלי ליעד: תשומה ← תהליך ← תפוקה ← תוצאה ← השפעה ← יעילות. בכל גרף: תרחיש הצלחה, תרחיש כישלון וקו יעד."><IndicatorList item={item} /></Card>

      <div className="grid c2">
        <Card id="documents" title="מסמכים">
          {docs.length === 0 ? <Empty title="אין קישורים למסמכים">בפיילוט המסמכים נשארים ב-Drive, והמערכת שומרת רק קישור.</Empty> : <ul>{docs.map((d) => <li key={d.id}>{isSafeUrl(d.url) ? <a href={d.url} target="_blank" rel="noreferrer noopener">{d.title}</a> : <span title="קישור לא תקין נחסם">{d.title} (קישור חסום)</span>}</li>)}</ul>}
        </Card>
        <Card id="history" title="היסטוריית שינויים" sub="15 השינויים האחרונים בפריט ובחלקיו">
          {audit.length === 0 ? <Empty title="אין שינויים בפריט מאז טעינת הנתונים" /> : (
            <ul className="list">{audit.map((a) => (
              <li key={a.id}><div className="grow"><div><b>{a.field}</b>: {String(a.old_value ?? '—')} ← {String(a.new_value ?? '—')}</div><div className="meta">{person(a.actor_id)} · {a.via === 'undo' ? 'ביטול' : a.via === 'ai_suggestion' ? 'מהצעה שאושרה' : a.via === 'import' ? 'ייבוא' : 'ישיר'} · <span className="num">{a.at.slice(0, 16).replace('T', ' ')}</span></div></div></li>
            ))}</ul>
          )}
        </Card>
      </div>

      {quick && <QuickEdit item={item} onClose={() => setQuick(false)} />}
      {msEdit && <MilestoneDialog m={msEdit} onClose={() => setMsEdit(null)} />}
      {dnEdit && <ResolveDialog d={dnEdit} onClose={() => setDnEdit(null)} />}
      {newTask && <TaskDialog itemId={id} ownerDefault={item.lead_referent_id ?? me.id} onClose={() => setNewTask(false)} />}
      {review && diag && <ReviewDialog itemId={id} suggested={suggestConclusion(diag.diagnosis)} diagnosis={diag.diagnosis} onClose={() => setReview(false)} />}
    </>
  );
}

function CoordRow({ c }: { c: CoordinationRequest }) {
  const { me, repo } = useStore();
  const t = useTables();
  const write = useWrite();
  const can = canWrite(me, 'coordination_requests', 'status', c as unknown as Record<string, unknown>, undefined, ctxFromTables(t));
  return (
    <li>
      <StatusBadge domain="cr_status" value={c.status} />
      <div className="grow"><div>{c.party} <StatusBadge domain="cr_role" value={c.role} /></div>{c.position && <div className="meta">עמדה: {c.position}</div>}{c.decision_due && <div className="meta">מועד הכרעה: <span className="num">{fmtDate(c.decision_due)}</span></div>}</div>
      {can && <label><span className="sr-only">עדכון סטטוס של {c.party}</span>
        <select style={{ width: 'auto' }} value={c.status} onChange={(e) => write(() => repo.update('coordination_requests', c.id, { status: e.target.value as CoordinationRequest['status'] }, c.version, me), 'סטטוס התיאום עודכן')}>
          {Object.entries(STATUS.cr_status).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select></label>}
    </li>
  );
}

function MilestoneDialog({ m, onClose }: { m: Milestone; onClose: () => void }) {
  const { me, repo, today } = useStore();
  const write = useWrite();
  const [cur, setCur] = useState(m.planned_current);
  const [actual, setActual] = useState(m.actual ?? '');
  return (
    <Modal title={`עדכון אבן דרך: ${m.label}`} onClose={onClose} onSubmit={() => write(() => repo.update('milestones', m.id, { planned_current: cur, actual: actual || undefined }, m.version, me), 'אבן הדרך עודכנה')}>
      <p className="small muted">המועד המקורי (<span className="num">{fmtDate(m.planned_original)}</span>) נשמר תמיד, כדי שאפשר יהיה לראות דחיות.</p>
      <div className="form-grid">
        <Field label="מועד נוכחי"><input type="date" value={cur} onChange={(e) => setCur(e.target.value)} required /></Field>
        <Field label="מועד בפועל" hint="לא יאוחר מהיום"><input type="date" max={today} value={actual} onChange={(e) => setActual(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function ResolveDialog({ d, onClose }: { d: DecisionNeeded; onClose: () => void }) {
  const { me, repo } = useStore();
  const write = useWrite();
  const [text, setText] = useState('');
  return (
    <Modal title="רישום הכרעה" onClose={onClose} onSubmit={() => (text.trim() ? write(() => repo.update('decisions_needed', d.id, { resolution: text.trim() }, d.version, me), 'ההכרעה נרשמה') : false)}>
      <p className="small">{d.issue}</p>
      <Field label="נוסח ההכרעה (חובה)"><textarea value={text} onChange={(e) => setText(e.target.value)} required autoFocus /></Field>
    </Modal>
  );
}

function TaskDialog({ itemId, ownerDefault, onClose }: { itemId: string; ownerDefault: string; onClose: () => void }) {
  const { me, repo, today } = useStore();
  const t = useTables();
  const write = useWrite();
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState(ownerDefault);
  const [due, setDue] = useState(addDays(today, 7));
  return (
    <Modal title="משימה חדשה" onClose={onClose} onSubmit={() => write(() => repo.create('tasks', { item_id: itemId, title, owner_id: owner, due, status: 'open', source: 'manual' }, me), 'המשימה נוספה')}>
      <Field label="מה צריך לעשות"><input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus /></Field>
      <div className="form-grid">
        <Field label="אחראי"><select value={owner} onChange={(e) => setOwner(e.target.value)}>{t.people.filter((p) => p.role !== 'ministry_viewer').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="מועד"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} required /></Field>
      </div>
    </Modal>
  );
}

function ReviewDialog({ itemId, suggested, diagnosis, onClose }: { itemId: string; suggested: ExPostConclusion; diagnosis: string; onClose: () => void }) {
  const { me, repo, today } = useStore();
  const write = useWrite();
  const [conclusion, setConclusion] = useState<ExPostConclusion>(suggested);
  const [rec, setRec] = useState('');
  return (
    <Modal title="בדיקה בדיעבד" onClose={onClose} onSubmit={() => write(() => repo.create('ex_post_reviews', { item_id: itemId, date: today, conclusion, recommendation: rec, diagnosis }, me), 'הבדיקה נרשמה')}>
      <p className="small muted">המסקנה המוצעת נגזרת מהאבחנה ("{DIAGNOSIS_LABELS[diagnosis as keyof typeof DIAGNOSIS_LABELS]}") — אפשר לשנות.</p>
      <Field label="מסקנה"><select value={conclusion} onChange={(e) => setConclusion(e.target.value as ExPostConclusion)}>{Object.entries(STATUS.conclusion).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
      <Field label="המלצה"><textarea value={rec} onChange={(e) => setRec(e.target.value)} required /></Field>
    </Modal>
  );
}
