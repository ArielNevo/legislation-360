import { useState } from 'react';
import { canWrite, ctxFromTables } from '../../core/permissions';
import { COLUMN_SYNONYMS, ENGINE, aiEnabled, queue, tasksFromNotes } from '../../core/ai';
import { LEGACY_SAMPLE, stage, type StagedRow } from '../../core/importer';
import type { LegislativeItem } from '../../core/types';
import { Card, Empty, Field, Icon, PageHead, StatusBadge, Tabs, Term } from '../kit';
import { useStore, useTables, useWrite } from '../store';

const FIELD_LABEL: Record<string, string> = {
  title: 'כותרת', decision_number: 'מספר החלטה', lead_referent: 'רפרנט מוביל', drafter: 'מבנה', coordination_status: 'סטטוס תיאום',
  pages_total: 'סך עמודים', pages_done: 'עמודים שהובנו', committee_date: 'מועד ועד"ש', amended_laws: 'חוק מתוקן', notes: 'הערות',
};
const ISSUE_LABEL: Record<StagedRow['issues'][number]['kind'], string> = {
  suspicious_date: 'תאריך חשוד', date_as_text: 'תאריך כטקסט', partial_name: 'שם חלקי', duplicate: 'כפילות', unmapped: 'עמודה לא ממופה', formula: 'נוסחה', colour: 'צבע ללא מקרא',
};

export default function Intake() {
  const [tab, setTab] = useState<'file' | 'notes'>('file');
  return (
    <>
      <PageHead eyebrow="נתונים" title="קליטת נתונים" lede={<>כל מה שנכנס מבחוץ עובר ב<Term k="staging">אזור ביניים</Term>: שום שורה לא נכנסת לטבלאות בלי אישור. ערך מיובא שומר את הטקסט המקורי ואת המקור, ותאריך חשוד מסומן — לא מתוקן.</>} />
      <Tabs label="ערוץ קליטה" value={tab} onChange={setTab} tabs={[['file', 'קובץ או הדבקה מ-Excel'], ['notes', 'סיכום דיון ← משימות']]} />
      {tab === 'file' ? <FileIntake /> : <NotesIntake />}
    </>
  );
}

function FileIntake() {
  const { me, repo } = useStore();
  const t = useTables();
  const write = useWrite();
  const [text, setText] = useState('');
  const [name, setName] = useState('הדבקה');
  const [rows, setRows] = useState<StagedRow[] | null>(null);
  const [mapping, setMapping] = useState<ReturnType<typeof stage>['mapping']>([]);
  const [batch, setBatch] = useState('');
  const canImport = me.role === 'arrangements_lead' || me.role === 'admin';
  const run = (src: string, fileName: string) => {
    const b = `batch_${Date.now().toString(36)}`;
    const r = stage(src, fileName, b, { items: t.legislative_items, people: t.people, cycleYears: t.cycles.find((c) => !c.closed)?.budget_years ?? [] });
    setRows(r.rows); setMapping(r.mapping); setBatch(b); setName(fileName);
  };
  const apply = (r: StagedRow) => {
    const fields: Partial<LegislativeItem> = {};
    if (typeof r.parsed.pages_total === 'number') fields.pages_total = r.parsed.pages_total;
    if (typeof r.parsed.pages_done === 'number') fields.pages_done = r.parsed.pages_done;
    if (typeof r.parsed.lead_referent === 'string') fields.lead_referent_id = r.parsed.lead_referent;
    if (typeof r.parsed.drafter === 'string') fields.drafter_id = r.parsed.drafter;
    const ok = write(() => {
      if (r.match) {
        const cur = repo.get('legislative_items', r.match)!;
        repo.update('legislative_items', cur.id, { ...fields, origin: { ...(cur.origin ?? {}), ...r.origin } }, cur.version, me, 'import');
      } else {
        repo.create('legislative_items', {
          cycle_id: 'cy2027', decision_id: '', title: r.values.title ?? `שורה ${r.row}`, legislation_type: 'amendment', amended_laws: r.values.amended_laws ? [r.values.amended_laws] : [],
          policy_status: 'draft', coordination_status: 'not_started', drafting_status: 'not_assigned', stage_id: 'st01', pages_total: fields.pages_total ?? 0, pages_done: 0,
          lead_referent_id: fields.lead_referent_id, criminal_aspect: false, origin: r.origin,
        }, me, 'import');
      }
    }, r.match ? `שורה ${r.row} עודכנה בפריט קיים` : `שורה ${r.row} נוספה כפריט חדש`);
    if (ok) setRows((rs) => rs!.map((x) => (x.row === r.row ? { ...x, action: 'approved' } : x)));
  };
  const finish = () => write(() => repo.create('import_batches', {
    file_name: name, kind: 'items_legacy', rows: rows!.length, errors: rows!.filter((r) => r.issues.length).length, decisions: rows!.map((r) => ({ row: r.row, action: r.action })), by: me.id,
  }, me), 'מנת הייבוא נרשמה ביומן', { undo: false });

  if (!canImport) return <Card><Empty title="קליטת קבצים — למתכלל חוק ההסדרים ולמנהל המערכת">בתפקיד שלך אפשר להמיר סיכום דיון למשימות בלשונית השנייה.</Empty></Card>;
  return (
    <>
      <div className="grid c2">
        <Card title="1. מקור">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Field label="הדבקה מ-Excel (טבלה עם שורת כותרות)" hint="אפשר להעתיק טווח מ-Excel ולהדביק כאן; גם CSV עובד"><textarea value={text} onChange={(e) => setText(e.target.value)} dir="auto" style={{ minHeight: 120, fontFamily: 'var(--mono)', fontSize: 13 }} /></Field>
            <div className="row">
              <button disabled={!text.trim()} onClick={() => run(text, 'הדבקה')}>ניתוח לאזור הביניים</button>
              <label className="btn ghost" style={{ cursor: 'pointer' }}><Icon name="upload" />קובץ CSV
                <input type="file" accept=".csv,.tsv,.txt" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const s = await f.text(); setText(s); run(s, f.name); } }} />
              </label>
              <button className="ghost" onClick={() => { setText(LEGACY_SAMPLE); run(LEGACY_SAMPLE, 'דוגמה: גיליון מעקב ישן (דמה).xlsx'); }}>טעינת דוגמת גיליון ישן</button>
            </div>
            <p className="small muted">קובצי xlsx: שמרו כ-CSV או העתיקו את הטווח. הקובץ לא עוזב את הדפדפן.</p>
          </div>
        </Card>
        <Card title="2. מיפוי עמודות" sub="מילון שמות נרדפים מזהה את הכותרות; עמודה בביטחון נמוך מסומנת">
          {mapping.length === 0 ? <Empty title="עדיין לא נטען מקור" /> : (
            <ul className="list">{mapping.map((m, i) => (
              <li key={i}><div className="grow"><b>{m.header}</b></div>
                <label><span className="sr-only">שדה עבור {m.header}</span>
                  <select style={{ width: 'auto' }} value={m.field ?? ''} onChange={(e) => {
                    const next = mapping.map((x, j) => (j === i ? { ...x, field: e.target.value || undefined, confidence: 'high' as const } : x));
                    setMapping(next);
                    const hdr = next.map((x) => (x.field ? COLUMN_SYNONYMS[x.field][0] : x.header)).join('\t');
                    const body = text.split('\n').slice(1).join('\n');
                    run(`${hdr}\n${body}`, name);
                  }}>
                    <option value="">— לא לייבא —</option>{Object.entries(FIELD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select></label>
                <span className={`badge tone-${m.confidence === 'high' ? 'done' : m.confidence === 'low' ? 'late' : 'idle'}`}>{m.confidence === 'high' ? 'זוהה' : m.confidence === 'low' ? 'ביטחון נמוך' : 'לא זוהה'}</span></li>
            ))}</ul>
          )}
        </Card>
      </div>
      {rows && (
        <Card title={`3. אזור ביניים — ${rows.length} שורות`} sub={`${rows.filter((r) => r.issues.length).length} שורות עם סימונים · ${rows.filter((r) => r.action === 'approved').length} אושרו`}
          aside={rows.some((r) => r.action !== 'pending') && <button className="ghost sm" onClick={finish}>רישום המנה ביומן</button>}>
          <div className="table-wrap"><table className="t stack">
            <thead><tr><th scope="col">שורה</th><th scope="col">כותרת</th><th scope="col">התאמה</th><th scope="col">סימונים</th><th scope="col">החלטה</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.row}>
                <td data-label="שורה" className="num">{r.row}</td>
                <td className="title-cell">{r.values.title || '—'}</td>
                <td data-label="התאמה">{r.match ? <a href={`#/item/${r.match}`}>פריט קיים</a> : <span className="muted">פריט חדש</span>}</td>
                <td data-label="סימונים">{r.issues.length === 0 ? <span className="badge tone-done">תקין</span> : r.issues.map((x, i) => <div key={i} className="small"><span className={`badge tone-${x.kind === 'suspicious_date' || x.kind === 'duplicate' ? 'late' : 'idle'}`}>{ISSUE_LABEL[x.kind]}</span> {x.note}</div>)}</td>
                <td data-label="החלטה">{r.action === 'pending' ? <div className="row">
                  <button className="sm" onClick={() => apply(r)}>אישור</button>
                  <button className="ghost sm" onClick={() => setRows((rs) => rs!.map((x) => (x.row === r.row ? { ...x, action: 'rejected' } : x)))}>דחייה</button>
                </div> : <StatusBadge domain="task" value={r.action === 'approved' ? 'done' : 'blocked'} label={r.action === 'approved' ? 'אושר' : 'נדחה'} />}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <p className="small muted" style={{ marginTop: 10 }}>באישור נכנסים רק שדות שזוהו בוודאות (עמודים, רפרנט ומבנה בשם מלא). שם חלקי, תאריך כטקסט או תאריך חשוד נשמרים כערך מקורי עם המקור ({batch}), ומחכים להחלטה של אדם.</p>
        </Card>
      )}
    </>
  );
}

function NotesIntake() {
  const { me, repo, today } = useStore();
  const t = useTables();
  const write = useWrite();
  const ctx = ctxFromTables(t);
  const items = t.legislative_items.filter((i) => !i.commencement_date && canWrite(me, 'ai_suggestions', '*', { item_id: i.id }, undefined, ctx));
  const [itemId, setItemId] = useState(items[0]?.id ?? '');
  const [notes, setNotes] = useState('סיכום דיון (דמה):\n- האוצר יעדכנו על שם כותרת הפרק עד 18.12\n- רשות התחרות תבדוק את סעיף ההגדרות מחר\n- הוסכם שאין צורך בתיקון נוסף');
  const item = items.find((i) => i.id === itemId);
  const drafts = item ? tasksFromNotes(notes, item, t.people, today) : [];
  if (!aiEnabled()) return <Card><Empty title="מנוע ההצעות כבוי">מנהל המערכת כיבה את מנוע ההצעות (מתג ההפסקה במסך הניהול).</Empty></Card>;
  if (!items.length) return <Card><Empty title="אין פריטים שאפשר להוסיף להם הצעות בתפקיד שלך" /></Card>;
  return (
    <div className="grid c2">
      <Card title="סיכום הדיון" sub={`מנוע: ${ENGINE}. כל שורה עם פועל פעולה הופכת להצעת משימה; ההצעות מחכות לאישור בתור.`}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Field label="פריט"><select value={itemId} onChange={(e) => setItemId(e.target.value)}>{items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</select></Field>
          <Field label="טקסט הסיכום"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} style={{ minHeight: 160 }} /></Field>
        </div>
      </Card>
      <Card title={`${drafts.length} הצעות משימה`} aside={drafts.length > 0 && <button onClick={() => write(() => queue(repo, drafts, me), `${drafts.length} הצעות נשלחו לתור האישור`, { undo: false })}>שליחה לתור האישור</button>}>
        {drafts.length === 0 ? <Empty title="לא זוהו משימות">נסו שורות כמו "X יעדכנו על Y עד 20.12".</Empty> : (
          <ul className="list">{drafts.map((d, i) => (
            <li key={i}><Icon name="sparkle" /><div className="grow"><b>{String(d.payload.title)}</b><div className="meta">אחראי: {t.people.find((p) => p.id === d.payload.owner_id)?.name ?? 'לא זוהה'} · עד {String(d.payload.due).split('-').reverse().join('.')}</div><div className="meta">{d.rationale}</div></div></li>
          ))}</ul>
        )}
        <a href="#/ai">לתור ההצעות</a>
      </Card>
    </div>
  );
}
