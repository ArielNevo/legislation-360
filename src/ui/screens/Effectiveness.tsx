import { useState } from 'react';
import { canApproveGate } from '../../core/permissions';
import { activeUnits, gateOf } from '../../core/rules';
import { indicatorProblems } from '../../core/validation';
import { axisOf, isMissing } from '../../core/types';
import { INDICATOR_TYPES } from '../../config/measurement';
import { Card, Empty, Icon, PageHead, StatusBadge, Tabs, Term } from '../kit';
import { useStore, useTables } from '../store';

type Tab = 'gates' | 'indicators' | 'concept';

export default function Effectiveness() {
  const { me } = useStore();
  const t = useTables();
  const [tab, setTab] = useState<Tab>(canApproveGate(me) ? 'gates' : 'concept');
  const [state, setState] = useState(canApproveGate(me) ? 'submitted' : '');
  const units = activeUnits(t);
  const rows = units.filter((u) => !state || gateOf(t, u.id, 1)?.state === state || gateOf(t, u.id, 2)?.state === state);
  const inds = t.indicators;
  const title = (id?: string) => t.legislative_items.find((i) => i.id === id)?.title ?? t.measurement_cards.find((c) => c.id === id)?.title ?? '—';
  return (
    <>
      <PageHead eyebrow="מדידה" title="שערים ומדדים" lede={<>מדידת אפקטיביות לפי תפיסת יחידת ה-CDO: <Term k="tool">מדידת הכלי</Term> (האם החוק יושם) מול <Term k="goal">מדידת היעד</Term> (האם המטרה הושגה). שני השערים מבטיחים שהמדידה מתוכננת לפני שהחוק יוצא לדרך.</>}>
        <a className="btn" href="#/wizard"><Icon name="wand" />כרטיס מדידה חדש</a>
      </PageHead>
      <Tabs label="תצוגות מדידה" value={tab} onChange={setTab} tabs={[['gates', 'שערי מדידה'], ['indicators', `מדדים (${inds.length})`], ['concept', 'תפיסת המדידה']]} />
      {tab === 'gates' && <>
        <div className="toolbar">
          <label className="sr-only" htmlFor="gstate">מצב שער</label>
          <select id="gstate" value={state} onChange={(e) => setState(e.target.value)}>
            <option value="">כל המצבים</option><option value="submitted">ממתין לאישור</option><option value="returned">הוחזר לתיקון</option><option value="not_started">טרם מולא</option><option value="approved">אושר</option>
          </select>
          <span className="muted small" aria-live="polite">{rows.length} פריטים</span>
        </div>
        {rows.length === 0 ? <Card><Empty title="אין שערים במצב הזה" /></Card> : (
          <div className="table-wrap"><table className="t stack">
            <thead><tr><th scope="col">פריט</th><th scope="col">שער 1</th><th scope="col">שער 2</th><th scope="col">מדדים</th><th scope="col">שלב</th></tr></thead>
            <tbody>{rows.map((u) => {
              const mine = inds.filter((i) => i.item_id === u.id);
              return (
                <tr key={u.id}>
                  <td className="title-cell"><a href={`#/item/${u.id}/gates`}>{u.title}</a></td>
                  <td data-label="שער 1"><StatusBadge domain="gate" value={gateOf(t, u.id, 1)?.state} /></td>
                  <td data-label="שער 2"><StatusBadge domain="gate" value={gateOf(t, u.id, 2)?.state} /></td>
                  <td data-label="מדדים" className="num">{mine.length ? `${mine.filter((i) => axisOf(i.type) === 'tool').length} כלי · ${mine.filter((i) => axisOf(i.type) === 'goal').length} יעד` : '—'}</td>
                  <td data-label="שלב">{t.procedure_stages.find((s) => s.id === u.stage_id)?.name}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </>}
      {tab === 'indicators' && (
        <div className="table-wrap"><table className="t stack">
          <thead><tr><th scope="col">מדד</th><th scope="col">שייך ל</th><th scope="col">סוג</th><th scope="col">ערך בסיס</th><th scope="col">להשלמה</th></tr></thead>
          <tbody>{inds.map((i) => {
            const p = indicatorProblems(i);
            return (
              <tr key={i.id}>
                <td className="title-cell">{i.name}<div className="muted small num">{i.code}</div></td>
                <td data-label="שייך ל">{i.item_id ? <a href={`#/item/${i.item_id}/indicators`}>{title(i.item_id)}</a> : <a href={`#/wizard?card=${i.card_id}`}>{title(i.card_id)}</a>}</td>
                <td data-label="סוג"><span className={`badge tone-${axisOf(i.type) === 'tool' ? 'info' : axisOf(i.type) === 'goal' ? 'done' : 'idle'}`}>{INDICATOR_TYPES[i.type].label}</span></td>
                <td data-label="ערך בסיס">{isMissing(i.baseline) ? <span className="badge tone-late">יש למדוד</span> : <span className="num">{i.baseline as number}</span>}</td>
                <td data-label="להשלמה">{p.length ? <span className="small">{p.join(' · ')}</span> : <StatusBadge domain="gate" value="approved" label="מלא" />}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
      {tab === 'concept' && <Concept />}
    </>
  );
}

/** The measurement concept in one screen (CDO unit, card v5.1). */
export function Concept() {
  return (
    <div className="grid c2">
      <Card title="עקרון-העל: הכלי מול היעד">
        <div className="table-wrap" tabIndex={0} role="region" aria-label="הכלי מול היעד"><table className="t">
          <thead><tr><th scope="col">ציר</th><th scope="col">רמות</th><th scope="col">שאלה מנחה</th></tr></thead>
          <tbody>
            <tr><td><b>מדידת הכלי</b></td><td>תשומות · תהליך · תפוקות</td><td>האם הפעילות יושמה?</td></tr>
            <tr><td><b>מדידת היעד</b></td><td>תוצאות · השפעה</td><td>האם המטרה הושגה?</td></tr>
            <tr><td><b>יעילות</b></td><td>עלות לתוצאה</td><td>במחיר סביר? (מחוץ למטריצה)</td></tr>
          </tbody>
        </table></div>
        <p className="small" style={{ marginTop: 10 }}>חוק יכול להיות מיושם במלואו ולא להשיג את מטרתו. ובלי מדידת הכלי, קשה להבין למה מדידת היעד מראה (או לא מראה) תוצאות. סדר המדדים תמיד מכלי ליעד.</p>
      </Card>
      <Card title={<Term k="diagnosis">מטריצת האבחנה</Term>}>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="מטריצת האבחנה"><table className="t matrix">
          <thead><tr><th scope="col"><span className="sr-only">כלי</span></th><th scope="col">היעד הושג</th><th scope="col">היעד לא הושג</th></tr></thead>
          <tbody>
            <tr><th scope="row">הכלי הושג</th><td><StatusBadge domain="diagnosis" value="works" /></td><td><StatusBadge domain="diagnosis" value="logic_problem" /></td></tr>
            <tr><th scope="row">הכלי לא הושג</th><td><StatusBadge domain="diagnosis" value="other_cause" /></td><td><StatusBadge domain="diagnosis" value="implementation_problem" /></td></tr>
          </tbody>
        </table></div>
        <p className="small" style={{ marginTop: 10 }}>"הושג" = רוב המדדים בקבוצה שיש להם נתון עמדו ביעד של אותה שנה (כלל בטיוטה, ממתין לאישור).</p>
      </Card>
      <Card title="מחזור החיים של המדידה">
        <ol style={{ paddingInlineStart: 20, margin: 0 }}>
          <li><b>שער 1 — לפני תזכיר:</b> מטרה, מדד מוצע, כלי או יעד, מקור נתונים, אחראי.</li>
          <li><b>שער 2 — לפני הנחה:</b> כרטיס מלא, עד 10 מדדים (5 ליבה + 5 משלימים), לכל מדד כרטיס 20 שדות וגרף תרחיש.</li>
          <li><b>ערך בסיס לפני התחילה.</b> אם חסר — "יש למדוד", לא ממציאים.</li>
          <li><b>תצפיות</b> ב-12, 24 (ביקורת ביניים) ו-36 חודשים (הערכה בדיעבד בידי גוף עצמאי).</li>
          <li><b>הוראת שעה:</b> הערכה מחייבת 6 חודשים לפני הפקיעה.</li>
        </ol>
      </Card>
      <Card title="גרף תרחיש — שלושה קווים בכל גרף">
        <ul className="list">
          <li><span className="legend" style={{ margin: 0 }}><span><i style={{ borderColor: 'var(--success-line)' }} /></span></span><div className="grow"><b><Term k="success_line">תרחיש הצלחה</Term></b> — קו רציף ירוק כהה עם ערך על כל נקודה.</div></li>
          <li><span className="legend" style={{ margin: 0 }}><span><i style={{ borderColor: 'var(--failure-line)', borderTopStyle: 'dashed' }} /></span></span><div className="grow"><b><Term k="failure_line">תרחיש כישלון</Term></b> — קו מקווקו אדום כהה: מה יקרה אם ההתערבות לא תעבוד.</div></li>
          <li><span className="legend" style={{ margin: 0 }}><span><i style={{ borderColor: 'var(--target-line)', borderTopStyle: 'dashed' }} /></span></span><div className="grow"><b><Term k="target_line">קו יעד</Term></b> — קו אופקי כתום מקווקו רחב בגובה היעד.</div></li>
        </ul>
        <p className="small muted">הקו האדום כאן מסמן כישלון ולא "חסימה" — זה המוסכם בכרטיס המדידה של יחידת ה-CDO, ולכן הוא מקווקו ומלווה תמיד במקרא.</p>
      </Card>
    </div>
  );
}
