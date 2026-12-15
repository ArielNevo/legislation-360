import { lazy, Suspense, useMemo, useState } from 'react';
import { ROLE_LABELS } from '../../core/permissions';
import { aiEnabled, setAiEnabled } from '../../core/ai';
import { readTelemetry, usageSummary } from '../../core/telemetry';
import { readJSON } from '../../core/storage';
import { EXCEPTION_SEVERITY, THRESHOLDS } from '../../config/settings';
import { EXCEPTION_LABELS, type ExceptionKind } from '../../core/rules';
import { Card, downloadFile, Empty, fmtDate, Icon, Modal, PageHead, Tabs, toCSV } from '../kit';
import { HBars } from '../charts';
import { useStore, useTables } from '../store';
import { morningBrief } from '../brief';
import { FEEDBACK_KEY, type FeedbackEntry } from '../Feedback';
import { STUDY_KEY, type StudyResult } from '../Study';
import { hashParams } from './Items';

type Tab = 'people' | 'audit' | 'settings' | 'usage' | 'mail' | 'data' | 'accounts';
const Accounts = lazy(() => import('./Accounts'));

export default function Admin() {
  const { me, runtime } = useStore();
  const [tab, setTab] = useState<Tab>((hashParams().get('tab') as Tab) ?? (me.role === 'admin' ? 'people' : 'usage'));
  return (
    <>
      <PageHead eyebrow="ניהול" title="ניהול המערכת" lede={me.role === 'admin' ? 'אנשים ותפקידים, יומן שינויים, הגדרות, שימוש ומשוב, ונתוני הדמה.' : 'חלק מהמסכים כאן פתוחים לצפייה לכל התפקידים; שינויים — למנהל המערכת.'} />
      <Tabs label="מסכי ניהול" value={tab} onChange={setTab} tabs={[...(runtime === 'supabase' && me.role === 'admin' ? [['accounts', 'חשבונות משתמשים'] as [Tab, string]] : []), ['people', 'אנשים ותפקידים'], ['audit', 'יומן שינויים'], ['settings', 'הגדרות וספים'], ['usage', 'שימוש ומשוב'], ['mail', 'מייל הבוקר'], ...(runtime === 'memory' ? [['data', 'נתוני הדמה'] as [Tab, string]] : [])]} />
      {tab === 'accounts' && runtime === 'supabase' && me.role === 'admin' && <Suspense fallback={<p className="muted">טוען…</p>}><Accounts /></Suspense>}
      {tab === 'people' && <People />}
      {tab === 'audit' && <Audit />}
      {tab === 'settings' && <Settings />}
      {tab === 'usage' && <Usage />}
      {tab === 'mail' && <Mail />}
      {tab === 'data' && <Data />}
    </>
  );
}

function People() {
  const t = useTables();
  const roles = [...new Set(t.people.map((p) => p.role))];
  return (
    <div className="grid c3">{roles.map((r) => {
      const ppl = t.people.filter((p) => p.role === r);
      return <Card key={r} title={`${ROLE_LABELS[r]} (${ppl.length})`} sub={r === 'ministry_viewer' ? 'תפקיד עתידי — סגור בהדגמה' : undefined}><ul className="small" style={{ margin: 0, paddingInlineStart: 18 }}>{ppl.slice(0, 12).map((p) => <li key={p.id}>{p.name} · {p.unit}</li>)}{ppl.length > 12 && <li>ועוד {ppl.length - 12}</li>}</ul></Card>;
    })}</div>
  );
}

function Audit() {
  const { repo } = useStore();
  const t = useTables();
  const log = repo.audit().slice(-60).reverse();
  return (
    <Card title="יומן שינויים" sub="כל שינוי נרשם לפי שדה: מי, מתי, ערך קודם וחדש, ובאיזה ערוץ" aside={<button className="ghost sm" onClick={() => downloadFile('audit.csv', toCSV([['זמן', 'משתמש', 'טבלה', 'רשומה', 'שדה', 'לפני', 'אחרי', 'ערוץ'], ...repo.audit().map((a) => [a.at, a.actor_id, a.table, a.row_id, a.field, JSON.stringify(a.old_value ?? ''), JSON.stringify(a.new_value ?? ''), a.via])]))}><Icon name="download" size={16} />ייצוא</button>}>
      {log.length === 0 ? <Empty title="אין שינויים עדיין" /> : (
        <div className="table-wrap"><table className="t stack"><thead><tr><th scope="col">זמן</th><th scope="col">משתמש</th><th scope="col">רשומה</th><th scope="col">שדה</th><th scope="col">שינוי</th><th scope="col">ערוץ</th></tr></thead>
          <tbody>{log.map((a) => (
            <tr key={a.id}><td data-label="זמן" className="num">{a.at.slice(5, 16).replace('T', ' ')}</td><td data-label="משתמש">{t.people.find((p) => p.id === a.actor_id)?.name}</td><td data-label="רשומה">{a.table} · <span className="num">{a.row_id}</span></td><td data-label="שדה">{a.field}</td><td data-label="שינוי" className="small">{String(JSON.stringify(a.old_value) ?? '—').slice(0, 40)} ← {String(JSON.stringify(a.new_value) ?? '—').slice(0, 40)}</td><td data-label="ערוץ">{a.via}</td></tr>
          ))}</tbody></table></div>
      )}
    </Card>
  );
}

function Settings() {
  const { me, today, runtime } = useStore();
  const [ai, setAi] = useState(aiEnabled());
  return (
    <div className="grid c2">
      <Card title="מתג הפסקה למנוע ההצעות" sub="כיבוי עוצר יצירה של הצעות חדשות מיד. הצעות קיימות נשארות בתור.">
        <label className="check"><input type="checkbox" disabled={me.role !== 'admin'} checked={ai} onChange={(e) => { setAiEnabled(e.target.checked); setAi(e.target.checked); }} /> מנוע ההצעות {ai ? 'פעיל' : 'כבוי'}</label>
        {me.role !== 'admin' && <p className="small muted">רק מנהל המערכת משנה את המתג.</p>}
      </Card>
      <Card title="ספים (לקריאה)" sub="מוגדרים בקובץ src/config/settings.ts. שינוי — באישור בעל המוצר בלבד.">
        <dl className="kv small">
          <dt>{runtime === 'memory' ? 'תאריך ההדגמה' : 'תאריך המערכת'}</dt><dd className="num">{fmtDate(today)}</dd>
          <dt>עמודים רבים מול המועד</dt><dd>מעל {THRESHOLDS.pagesBehind} עמודים בשלבי ההבניה</dd>
          <dt>חלון תצפית</dt><dd>{THRESHOLDS.observationLeadDays} ימים לפני ועד {THRESHOLDS.observationGraceDays} ימים אחרי נקודת מדידה</dd>
          <dt>סף התראה לשיעור קריטיים</dt><dd>{THRESHOLDS.criticalShareAlarm * 100}%</dd>
          <dt>תוקף "זכור אותי"</dt><dd>{THRESHOLDS.sessionHours} שעות</dd>
        </dl>
      </Card>
      <Card title="חומרת חריגים" sub="כל סוג חריג ממופה לחומרה אחת">
        <ul className="list">{(Object.keys(EXCEPTION_SEVERITY) as ExceptionKind[]).map((k) => <li key={k}><span className={`sev-dot ${EXCEPTION_SEVERITY[k]}`} aria-hidden /><div className="grow">{EXCEPTION_LABELS[k]}</div><span className="small muted">{({ critical: 'קריטי', warning: 'אזהרה', info: 'לידיעה' })[EXCEPTION_SEVERITY[k]]}</span></li>)}</ul>
      </Card>
    </div>
  );
}

function Usage() {
  const ev = readTelemetry();
  const s = useMemo(() => usageSummary(ev), [ev.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const fb = readJSON<FeedbackEntry[]>(FEEDBACK_KEY, []);
  const study = readJSON<StudyResult[]>(STUDY_KEY, []);
  return (
    <div className="grid c2">
      <Card title="מסכים בשימוש" sub={`${s.total} אירועים בדפדפן הזה · בלי שמות ובלי מזהים אישיים · לא נשלח לשום מקום`}>
        {s.topScreens.length ? <HBars rows={s.topScreens.slice(0, 10).map(([k, v]) => ({ label: k, value: v }))} /> : <Empty title="אין עדיין נתוני שימוש" />}
      </Card>
      <Card title="מדדי שימוש">
        <dl className="kv">
          <dt>חציון זמן לסגירת חריג</dt><dd>{s.medianMinutesToClose === undefined ? '—' : `${Math.round(s.medianMinutesToClose)} דקות`}</dd>
          <dt>אשרורים</dt><dd className="num">{s.confirms}</dd>
          <dt>אירועים לפי תפקיד</dt><dd>{s.byRole.map(([r, n]) => `${ROLE_LABELS[r as keyof typeof ROLE_LABELS] ?? r}: ${n}`).join(' · ') || '—'}</dd>
          <dt>מחקר שימושיות</dt><dd>{study.length ? `${study.length} משתתפים · SUS ממוצע ${Math.round(study.reduce((a, x) => a + (x.sus ?? 0), 0) / study.length)}` : <>טרם נאסף · <a href="?study=1#/dashboard">פתיחת מצב מחקר</a></>}</dd>
        </dl>
      </Card>
      <Card title={`משוב (${fb.length})`} aside={fb.length > 0 && <button className="ghost sm" onClick={() => downloadFile('feedback.csv', toCSV([['זמן', 'תפקיד', 'מסך', 'סוג', 'טקסט'], ...fb.map((f) => [f.t, f.role, f.screen, f.kind, f.text])]))}><Icon name="download" size={16} />ייצוא</button>}>
        {fb.length === 0 ? <Empty title="אין משוב עדיין">כפתור "משוב" נמצא בפינת כל מסך.</Empty> : <ul className="list">{fb.slice(-10).reverse().map((f, i) => <li key={i}><span className="badge tone-idle">{f.kind}</span><div className="grow">{f.text}<div className="meta">{f.screen} · {ROLE_LABELS[f.role as keyof typeof ROLE_LABELS]}</div></div></li>)}</ul>}
      </Card>
    </div>
  );
}

function Mail() {
  const { me, today } = useStore();
  const t = useTables();
  const b = morningBrief(t, today, me);
  return (
    <Card title="תצוגה מקדימה: מייל הבוקר" sub="בפיילוט נשלח ב-07:30 מ-Apps Script לכל משתמש. בהדגמה — תצוגה בלבד, שום דבר לא נשלח.">
      <div className="mail">
        <div className="mail-h">אל: {me.name} ({ROLE_LABELS[me.role]}) · נושא: {b.subject}</div>
        <p>בוקר טוב {me.name.split(' ')[0]},</p>
        <ul>{b.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        <p><a href="#/dashboard">פתיחת לוח הבקרה</a></p>
        <p className="small muted">המייל מחושב מהנתונים בכללים קבועים, בלי בינה מלאכותית.</p>
      </div>
    </Card>
  );
}

function Data() {
  const { me, reset, restored } = useStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="grid c2">
      <Card title="נתוני הדמה בדפדפן הזה" sub="Local-first: כל השינויים נשמרים ב-localStorage תחת מפתחות שמתחילים ב-l360. בלבד.">
        <p>{restored ? 'הנתונים נטענו משמירה קודמת בדפדפן הזה.' : 'הנתונים נטענו מנתוני הדמה המקוריים.'}</p>
        <button className="danger" disabled={me.role !== 'admin' && me.role !== 'arrangements_lead'} onClick={() => setConfirm(true)}>איפוס לנתוני הדמה המקוריים</button>
        <p className="small muted" style={{ marginTop: 8 }}>האיפוס מוחק רק את מסד הנתונים של המערכת הזו (l360.db). מפתחות של אתרים אחרים באותו דומיין לא נוגעים בהם.</p>
      </Card>
      {confirm && <Modal title="לאפס את נתוני הדמה?" danger submitLabel="איפוס" onClose={() => setConfirm(false)} onSubmit={() => { reset(); }}><p>כל השינויים שנעשו בדפדפן הזה יימחקו, והמערכת תיטען מחדש עם נתוני הדמה המקוריים.</p></Modal>}
    </div>
  );
}
