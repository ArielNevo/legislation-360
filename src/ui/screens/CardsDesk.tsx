// CDO desk: the measurement cards the unit still has to fill, one line per booklet decision.
// Simple by design: what to do next, for which decision, and one button that takes you there.
import { useState } from 'react';
import { DECISION_STAGE_TEXT, DECISION_TRACKS } from '../../config/decisions';
import { aggregate, newCard } from '../../core/anchors';
import { canCreate, ctxFromTables } from '../../core/permissions';
import { Empty, Icon, PageHead, StatusBadge, Tabs, Term } from '../kit';
import { useStore, useTables, useWrite } from '../store';
import { useDecisionRows, type DecisionRow } from './Decisions';

type View = 'todo' | 'done' | 'all';

/** What the unit should do next for this decision, in plain words. */
function nextStep(r: DecisionRow): { text: string; order: number } {
  if (r.card.state === 'none') return r.stage === 'done' ? { text: 'ההחלטה הסתיימה — לפתוח כרטיס', order: 0 } : { text: 'לפתוח כרטיס ולהגדיר מדדים', order: 5 };
  if (r.card.red && r.card.open.some((x) => x.includes('הסבר'))) return { text: 'להשלים כרטיס הסבר לציון אדום', order: 1 };
  if (r.card.defined < 4) return { text: `להגדיר מדדים: חסרים ${4 - r.card.defined} מתוך 4 עוגנים`, order: 2 };
  if (r.card.open.length) return { text: `חסרים ${r.card.open.length} פרטים`, order: 3 };
  return { text: 'הכרטיס שלם', order: 9 };
}

export default function CardsDesk() {
  const { me, repo } = useStore();
  const t = useTables();
  const write = useWrite();
  const rows = useDecisionRows();
  const [view, setView] = useState<View>('todo');
  const mayEdit = me.role === 'measurement_lead' || me.role === 'admin';

  const withStep = rows.map((r) => ({ ...r, step: nextStep(r), agg: (() => { const c = t.anchor_cards.find((x) => x.decision_id === r.d.id && !x.deleted_at); return c ? aggregate(c) : undefined; })() }));
  const todo = withStep.filter((r) => r.card.state !== 'complete');
  const done = withStep.filter((r) => r.card.state === 'complete');
  const shown = (view === 'todo' ? todo : view === 'done' ? done : withStep).sort((a, b) => a.step.order - b.step.order || Number(a.d.number) - Number(b.d.number));
  const count = (s: string) => withStep.filter((r) => r.card.state === s).length;

  const open = (id: string) => {
    const ok = write(() => repo.create('anchor_cards', newCard(id, me.id) as never, me), 'נפתח כרטיס עוגנים');
    if (ok) location.hash = `#/decision/${id}/anchors`;
  };

  return (
    <>
      <PageHead eyebrow="יחידת ה-CDO" title="כרטיסי מדידה"
        lede={mayEdit ? 'ההחלטות שעוד צריך למדוד. בכל שורה: מה הצעד הבא, וכפתור שמוביל אליו.' : 'מצב כרטיסי המדידה של החלטות החוברת. את הכרטיסים ממלאת יחידת ה-CDO.'} />

      <div className="grid c4 rise" style={{ marginBottom: 16 }}>
        <div className="card kpi"><span className="label">החלטות בחוברת</span><span className="value">{withStep.length}</span></div>
        <div className="card kpi"><span className="label">בלי כרטיס</span><span className="value">{count('none')}</span><span className="ctx">{withStep.filter((r) => r.card.state === 'none' && r.stage === 'done').length} מהן כבר הסתיימו</span></div>
        <div className="card kpi"><span className="label">כרטיס חלקי</span><span className="value">{count('partial')}</span></div>
        <div className="card kpi"><span className="label">כרטיס שלם</span><span className="value">{count('complete')}</span></div>
      </div>

      <Tabs label="תצוגה" value={view} onChange={setView} tabs={[['todo', `לטיפול (${todo.length})`], ['done', `הושלמו (${done.length})`], ['all', 'הכול']]} />

      {shown.length === 0 ? <div className="card"><Empty title={view === 'todo' ? 'אין כרטיסים שממתינים לטיפול' : 'אין כרטיסים להצגה'}>{view !== 'all' && <button className="quiet" onClick={() => setView('all')}>הצגת הכול</button>}</Empty></div> : (
        <div className="card tablewrap" tabIndex={0} role="region" aria-label="כרטיסי מדידה לפי החלטה">
          <table className="t stack">
            <thead><tr>
              <th scope="col">החלטה</th><th scope="col">שלב ההחלטה</th><th scope="col"><Term k="anchors">כרטיס</Term></th>
              <th scope="col">הצעד הבא</th>
            </tr></thead>
            <tbody>
              {shown.map((r) => {
                const can = mayEdit && r.card.state === 'none' && canCreate(me, 'anchor_cards', { decision_id: r.d.id }, ctxFromTables(t));
                return (
                  <tr key={r.d.id}>
                    <td data-label="החלטה"><a href={`#/decision/${r.d.id}`}><span className="num">{r.d.number}</span> · {r.d.title}</a><div className="small muted">{DECISION_TRACKS[r.d.kind]?.label}</div></td>
                    <td data-label="שלב"><StatusBadge domain="dstage" value={r.stage} label={DECISION_STAGE_TEXT[r.stage].label} /></td>
                    <td data-label="כרטיס"><StatusBadge domain="acard" value={r.card.state} />
                      {r.card.state !== 'none' && <div className="small muted" style={{ marginTop: 4 }}>נמדדו <span className="num">{r.card.measured}</span> מתוך <span className="num">4</span> עוגנים{r.agg?.value !== undefined && <> · ציון מצרפי <span className="num">{r.agg.value.toFixed(1)}</span></>}</div>}</td>
                    <td data-label="הצעד הבא">
                      <div className="small" style={{ marginBottom: 4 }}>{r.step.text}</div>
                      {can ? <button className={r.step.order === 0 ? 'sm' : 'ghost sm'} onClick={() => open(r.d.id)}><Icon name="ruler" />פתיחת כרטיס</button>
                        : r.card.state !== 'none' && <a className="btn ghost sm" href={`#/decision/${r.d.id}/anchors`}>{mayEdit && r.card.state === 'partial' ? 'המשך מילוי' : 'צפייה בכרטיס'}</a>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted" style={{ marginTop: 12 }}>הסדר בטבלה: קודם החלטות שהסתיימו בלי כרטיס, אחר כך ציונים אדומים בלי כרטיס הסבר, כרטיסים חלקיים, ובסוף החלטות שעוד בטיפול. כרטיס "שלם" = ארבעה מדדים מוגדרים ואין פרטים חסרים.</p>
    </>
  );
}
