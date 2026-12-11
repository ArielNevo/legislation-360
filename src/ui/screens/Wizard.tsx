// Measurement-card wizard — adds effectiveness measurement to a law or to any topic, strictly per the
// CDO measurement concept (card v5.1): parts A–G, tool → goal ordering, max 10 indicators (5 core + 5 supplementary),
// full 20-field card with mandatory limitations, "יש למדוד" for missing baselines, 3-line scenario charts,
// Goodhart counter-metrics, proportionality (3+ deep = deep), M&E plan, ROI marked "הנחה; יש לאמת".
import { useMemo, useState } from 'react';
import { ACTIVITY_TYPES, CDO_SIGNATURE, COUNTERFACTUAL, IDENTIFICATION_FIELDS, INDICATOR_TYPES, PROPORTIONALITY, PROPORTIONALITY_LABEL, PROXY_VALUES, UNIVERSAL_INDICATORS } from '../../config/measurement';
import { cardChecklist, monitoringPlan, proportionality, roi, suggestCounterfactual, toMeddadin, type Level } from '../../core/measurement';
import { proposeIndicators } from '../../core/ai';
import { canWrite, ctxFromTables } from '../../core/permissions';
import { axisOf, INDICATOR_ORDER, type Indicator, type LegislationType, type MeasurementCard } from '../../core/types';
import { Card, downloadFile, Empty, Field, fmtDate, fmtNum, Icon, PageHead, Term } from '../kit';
import { IndicatorCard, IndicatorEditor } from '../measure';
import { ScenarioChart } from '../charts';
import { useStore, useTables, useWrite } from '../store';
import { hashParams } from './Items';

const STEPS: [string, string][] = [
  ['a', 'א · זיהוי'], ['b', 'ב · לוגיקת התערבות'], ['c', 'ג · סט מדדים'], ['d', 'ד · מידתיות'],
  ['e', 'ה · ניטור והערכה'], ['f', 'ו · הבטחת איכות'], ['g', 'ז · החזר השקעה'], ['sum', 'סיכום והפקה'],
];
type CardData = Omit<MeasurementCard, 'id' | 'version' | 'created_at' | 'updated_at'>;

const emptyCard = (title: string, author: string, itemId?: string, type: LegislationType = 'amendment'): CardData => ({
  item_id: itemId, title: `כרטיס מדידה: ${title}`, activity_type: type, status: 'draft', author_id: author,
  identification: { title }, problem: '', problem_numbers: ['', '', ''], goals: [''],
  chain: { inputs: '', activities: '', outputs: '', outcomes: '', impact: '' },
  assumptions: ['אם … אז … ← …', 'אם … אז … ← …', 'אם … לא …, ייתכן ש… (הנחה שלילית)'],
  proportionality: {}, monitoring: { evaluator: '', counterfactual: '', infrastructure: '', knesset_reporting: false, public_dashboard: false },
  roi: { costs: [], annual_benefit: 0, social_value_5y: 0, attribution: 1 },
});

export default function Wizard() {
  const { me, repo, log } = useStore();
  const t = useTables();
  const write = useWrite();
  const p = hashParams();
  const [cardId, setCardId] = useState<string | undefined>(() => p.get('card') ?? t.measurement_cards.find((c) => c.item_id && c.item_id === p.get('item'))?.id);
  const card = t.measurement_cards.find((c) => c.id === cardId);
  if (!card) return <Start initialItem={p.get('item') ?? undefined} onOpen={(id) => { setCardId(id); location.hash = `#/wizard?card=${id}`; }} />;
  return <Editor key={card.id} card={card} onSaved={() => log('wizard', 'wizard_step')} write={write} repo={repo} me={me} />;
}

/* ---------- start: pick an item or a free topic ---------- */
function Start({ initialItem, onOpen }: { initialItem?: string; onOpen: (id: string) => void }) {
  const { me, repo } = useStore();
  const t = useTables();
  const write = useWrite();
  const [mode, setMode] = useState<'item' | 'topic'>(initialItem ? 'item' : 'topic');
  const [itemId, setItemId] = useState(initialItem ?? '');
  const [topic, setTopic] = useState('');
  const [type, setType] = useState<LegislationType>('amendment');
  const items = t.legislative_items;
  const create = () => {
    const it = items.find((i) => i.id === itemId);
    const title = mode === 'item' ? it?.title ?? '' : topic.trim();
    if (!title) return;
    const data = emptyCard(title, me.id, mode === 'item' ? itemId : undefined, mode === 'item' ? it?.legislation_type ?? type : type);
    if (it) Object.assign(data.identification, { ministry: it.lead_ministry ?? '', committee: it.knesset_committee ?? '', related: it.amended_laws.join(', '), commencement: it.commencement_date ?? '', temporary: it.expiry_date ? `פוקעת ב-${fmtDate(it.expiry_date)}` : '' });
    let id = '';
    if (write(() => { id = repo.create('measurement_cards', data, me).id; }, 'כרטיס המדידה נוצר')) onOpen(id);
  };
  return (
    <>
      <PageHead eyebrow="מדידה" title="אשף כרטיס מדידה" lede={<>מוסיפים מדידת אפקטיביות לחוק או לכל נושא — לפי תפיסת המדידה של יחידת ה-CDO. שבעה חלקים, מהבעיה ועד ההחזר על ההשקעה; בסוף: כרטיס להדפסה ו-JSON למערכת <Term k="meddadin">מדדין</Term>.</>} />
      <div className="grid c2">
        <Card title="כרטיס חדש">
          <div className="chips" role="radiogroup" aria-label="על מה הכרטיס" style={{ marginBottom: 14 }}>
            <button type="button" className="chip" role="radio" aria-checked={mode === 'topic'} aria-pressed={mode === 'topic'} onClick={() => setMode('topic')}>נושא חופשי</button>
            <button type="button" className="chip" role="radio" aria-checked={mode === 'item'} aria-pressed={mode === 'item'} onClick={() => setMode('item')}>פריט חקיקה קיים</button>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); create(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {mode === 'item' ? (
              <Field label="פריט"><select value={itemId} onChange={(e) => setItemId(e.target.value)} required><option value="">— לבחור —</option>{items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</select></Field>
            ) : <>
              <Field label="הנושא או הפעילות" hint="למשל: תוכנית לאומית לצמצום פערי נגישות לסיוע משפטי"><input value={topic} onChange={(e) => setTopic(e.target.value)} required /></Field>
              <Field label="סוג הפעילות"><select value={type} onChange={(e) => setType(e.target.value as LegislationType)}>{Object.entries(ACTIVITY_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label} — {v.note}</option>)}</select></Field>
            </>}
            <div><button type="submit"><Icon name="wand" />פתיחת האשף</button></div>
          </form>
        </Card>
        <Card title="כרטיסים קיימים">
          {t.measurement_cards.length === 0 ? <Empty title="אין כרטיסים עדיין" /> : (
            <ul className="list">{t.measurement_cards.map((c) => {
              const inds = t.indicators.filter((i) => i.card_id === c.id || (c.item_id && i.item_id === c.item_id));
              const done = cardChecklist(c, inds).filter((x) => x.ok).length;
              return <li key={c.id}><div className="grow"><a href={`#/wizard?card=${c.id}`} onClick={() => onOpen(c.id)}>{c.title}</a><div className="meta">{ACTIVITY_TYPES[c.activity_type].label} · {done}/14 בדיקות · {inds.length} מדדים</div></div></li>;
            })}</ul>
          )}
        </Card>
      </div>
    </>
  );
}

/* ---------- the editor ---------- */
function Editor({ card, onSaved, write, repo, me }: { card: MeasurementCard; onSaved: () => void; write: ReturnType<typeof useWrite>; repo: ReturnType<typeof useStore>['repo']; me: ReturnType<typeof useStore>['me'] }) {
  const t = useTables();
  const [step, setStep] = useState('a');
  const [c, setC] = useState<MeasurementCard>(card);
  const [edit, setEdit] = useState<Indicator | 'new' | { template: string } | null>(null);
  const [cf, setCf] = useState({ comparisonGroup: false, longSeries: true, individualData: false, fewUnits: false });
  const item = c.item_id ? t.legislative_items.find((i) => i.id === c.item_id) : undefined;
  const inds = t.indicators.filter((i) => i.card_id === c.id || (c.item_id && i.item_id === c.item_id)).sort((a, b) => INDICATOR_ORDER.indexOf(a.type) - INDICATOR_ORDER.indexOf(b.type));
  const live = t.measurement_cards.find((x) => x.id === c.id) ?? card;
  const ctx = ctxFromTables(t);
  const canEdit = canWrite(me, 'measurement_cards', 'problem', live as unknown as Record<string, unknown>, undefined, ctx);
  const canInd = canWrite(me, 'indicators', 'name', { item_id: c.item_id, card_id: c.id }, undefined, ctx);
  const checks = cardChecklist(c, inds);
  const level = proportionality(c.proportionality as Record<string, Level>);
  const r = roi(c);
  const commencement = c.identification.commencement || item?.commencement_date;
  const expiry = item?.expiry_date;
  const plan = monitoringPlan(commencement || undefined, expiry);
  const proposals = useMemo(() => proposeIndicators({ id: c.id, title: c.identification.title ?? c.title }, inds), [c.id, c.identification.title, c.title, inds]);

  const dirty = JSON.stringify(stripMeta(c)) !== JSON.stringify(stripMeta(live));
  const save = () => {
    if (!dirty || !canEdit) return true;
    const patch: Partial<MeasurementCard> = {};
    for (const k of Object.keys(stripMeta(c)) as (keyof MeasurementCard)[]) if (JSON.stringify(c[k]) !== JSON.stringify(live[k])) (patch as Record<string, unknown>)[k] = c[k];
    const ok = write(() => { const next = repo.update('measurement_cards', c.id, patch, live.version, me); setC(next); }, 'הכרטיס נשמר', { undo: false });
    if (ok) onSaved();
    return ok;
  };
  const go = (s: string) => { if (save()) { setStep(s); window.scrollTo(0, 0); } };
  const set = <K extends keyof MeasurementCard>(k: K, v: MeasurementCard[K]) => setC((x) => ({ ...x, [k]: v }));
  const idx = STEPS.findIndex(([k]) => k === step);
  const stepOk: Record<string, boolean> = { a: checks[0].ok, b: checks.slice(1, 6).every((x) => x.ok), c: checks.slice(6, 10).every((x) => x.ok), d: checks[11].ok, e: checks[12].ok, f: checks[10].ok, g: checks[13].ok };
  const list = (k: 'problem_numbers' | 'goals' | 'assumptions', label: string, hint: string, min: number, max: number) => (
    <fieldset className="card flat" style={{ margin: 0 }}>
      <legend className="small"><b>{label}</b> <span className="muted">{hint}</span></legend>
      {c[k].map((v, i) => (
        <div className="row" key={i} style={{ marginBottom: 8, flexWrap: 'nowrap' }}>
          <label className="sr-only" htmlFor={`${k}-${i}`}>{label} {i + 1}</label>
          <input id={`${k}-${i}`} disabled={!canEdit} value={v} onChange={(e) => set(k, c[k].map((x, j) => (j === i ? e.target.value : x)))} />
          {c[k].length > min && canEdit && <button type="button" className="ghost icon-only" aria-label={`הסרת ${label} ${i + 1}`} onClick={() => set(k, c[k].filter((_, j) => j !== i))}><Icon name="x" size={16} /></button>}
        </div>
      ))}
      {c[k].length < max && canEdit && <button type="button" className="quiet sm" onClick={() => set(k, [...c[k], ''])}>הוספה</button>}
    </fieldset>
  );

  return (
    <>
      <div className="no-print">
        <PageHead eyebrow={`אשף כרטיס מדידה · ${ACTIVITY_TYPES[c.activity_type].label}${item ? ' · מקושר לפריט' : ' · נושא חופשי'}`} title={c.identification.title || c.title}
          lede={<>{checks.filter((x) => x.ok).length} מתוך {checks.length} בדיקות הושלמו · {inds.length} מדדים{!canEdit && ' · צפייה בלבד לתפקיד שלך'}</>}>
          {item && <a className="btn ghost" href={`#/item/${item.id}/indicators`}>לדף הפריט</a>}
          <a className="btn ghost" href="#/wizard" onClick={() => save()}>כל הכרטיסים</a>
        </PageHead>
        <nav className="steps" aria-label="שלבי האשף">
          {STEPS.map(([k, l]) => <button key={k} aria-current={step === k ? 'step' : undefined} className={stepOk[k] ? 'ok' : ''} onClick={() => go(k)}>{l}</button>)}
        </nav>

        {step === 'a' && (
          <Card title="חלק א — זיהוי הפעילות" sub="13 שדות. מה שלא ידוע — משאירים ריק ומסמנים בפער מידע; לא ממציאים.">
            <Field label="סוג הפעילות" hint={ACTIVITY_TYPES[c.activity_type].note}><select disabled={!canEdit} value={c.activity_type} onChange={(e) => set('activity_type', e.target.value as LegislationType)}>{Object.entries(ACTIVITY_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
            <div className="form-grid" style={{ marginTop: 14 }}>
              {IDENTIFICATION_FIELDS.map((f) => (
                <Field key={f.key} label={f.label} hint={f.hint}>
                  <input disabled={!canEdit} type={f.key === 'commencement' || f.key === 'adopted' ? 'date' : 'text'} value={c.identification[f.key] ?? ''} onChange={(e) => set('identification', { ...c.identification, [f.key]: e.target.value })} />
                </Field>
              ))}
            </div>
          </Card>
        )}

        {step === 'b' && (
          <Card title="חלק ב — לוגיקת ההתערבות (תיאוריית שינוי)">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <Field label="הצהרת הבעיה"><textarea disabled={!canEdit} value={c.problem} onChange={(e) => set('problem', e.target.value)} /></Field>
              {list('problem_numbers', 'נתונים מספריים על הבעיה', '(לפחות 3; ערך מדויק + מקור + תאריך, למשל "6,405 תיקים ב-2023 (מקור, חודש שנה)")', 3, 8)}
              {list('goals', 'מטרות', '(מטרה כוללת ומטרות ספציפיות, מיושרות לסעיפי החוק)', 1, 6)}
              <fieldset className="card flat" style={{ margin: 0 }}>
                <legend className="small"><b>שרשרת האפקט</b> <span className="muted">מכלי ליעד</span></legend>
                <div className="form-grid">
                  {([['inputs', 'תשומות (Inputs)', 'תקציב, כוח אדם, מערכות, נהלים'], ['activities', 'פעילויות (Activities)', 'אכיפה, הנגשה, רגולציה'], ['outputs', 'תפוקות (Outputs)', 'כמה פניות, רישיונות, ביקורות'], ['outcomes', 'תוצאות (Outcomes)', 'שינוי בהתנהגות או במצב אוכלוסיית היעד'], ['impact', 'השפעה (Impact)', 'תרומה למטרה החברתית-כלכלית הרחבה']] as const).map(([k, l, h]) => (
                    <Field key={k} label={l} hint={h}><textarea disabled={!canEdit} value={c.chain[k]} onChange={(e) => set('chain', { ...c.chain, [k]: e.target.value })} style={{ minHeight: 70 }} /></Field>
                  ))}
                </div>
              </fieldset>
              {list('assumptions', 'הנחות סיבתיות', '(3–5, בתבנית "אם X אז Y ← Z"; לפחות אחת שלילית — מה יקרה אם דברים ישתבשו. כל הנחה = מדד פוטנציאלי)', 3, 5)}
            </div>
          </Card>
        )}

        {step === 'c' && (
          <>
            <Card title="חלק ג — סט מדדים" sub="מספר הזהב: עד 10 — 5 ליבה ו-5 משלימים. כל מדד מקבל כרטיס 20 שדות מלא וגרף תרחיש. העדפה למקורות מנהליים על פני סקרים."
              aside={canInd && inds.length < 10 && <button className="ghost sm" onClick={() => setEdit('new')}><Icon name="ruler" size={16} />מדד חדש</button>}>
              <Coverage inds={inds} />
            </Card>
            {proposals.length > 0 && canInd && inds.length < 10 && (
              <Card title="מדדים מוצעים" sub="מנוע כללים מקומי (לא מודל שפה): מדדים אוניברסליים + תבניות תחום לפי מילות מפתח בכותרת. כל הצעה נפתחת לעריכה ולא נשמרת בלי אישורך.">
                <ul className="list">{proposals.slice(0, 8).map((pr) => {
                  const tpl = UNIVERSAL_INDICATORS.find((u) => u.key === pr.payload.template)!;
                  return <li key={tpl.key}><span className={`badge tone-${axisOf(tpl.type) === 'tool' ? 'info' : axisOf(tpl.type) === 'goal' ? 'done' : 'idle'}`}>{INDICATOR_TYPES[tpl.type].label}</span><div className="grow"><b>{tpl.name}</b><div className="meta">{tpl.definition} · {pr.rationale}</div></div><button className="ghost sm" onClick={() => setEdit({ template: tpl.key })}>הוספה ועריכה</button></li>;
                })}</ul>
              </Card>
            )}
            {inds.map((i) => <IndicatorCard key={i.id} ind={i} commencement={commencement || undefined} onEdit={canInd ? () => setEdit(i) : undefined} />)}
          </>
        )}

        {step === 'd' && (
          <Card title="חלק ד — סיווג מידתיות" sub="3 קריטריונים או יותר ברמה 'מעמיק' = סיווג מעמיק (בעקבות מודל שווייץ). הסיווג קובע את עומק ההערכה.">
            <div className="table-wrap"><table className="t">
              <thead><tr><th scope="col">קריטריון</th><th scope="col">קל</th><th scope="col">בינוני</th><th scope="col">מעמיק</th></tr></thead>
              <tbody>{PROPORTIONALITY.map((pc) => (
                <tr key={pc.key}><th scope="row">{pc.label}</th>
                  {(['light', 'medium', 'deep'] as const).map((l) => (
                    <td key={l}><label className="check"><input type="radio" disabled={!canEdit} name={`prop-${pc.key}`} checked={c.proportionality[pc.key] === l} onChange={() => set('proportionality', { ...c.proportionality, [pc.key]: l })} />{pc[l]}</label></td>
                  ))}
                </tr>
              ))}</tbody>
            </table></div>
            <p style={{ marginTop: 14 }}>סיווג: <b><Term k="proportionality">{PROPORTIONALITY_LABEL[level]}</Term></b> · {Object.values(c.proportionality).filter((v) => v === 'deep').length} קריטריונים ברמה מעמיקה · {Object.keys(c.proportionality).length}/6 סווגו</p>
          </Card>
        )}

        {step === 'e' && (
          <div className="grid c2">
            <Card title="חלק ה — תוכנית ניטור והערכה" sub={commencement ? `לפי מועד התחילה ${fmtDate(commencement)}${expiry ? ` ומועד הפקיעה ${fmtDate(expiry)}` : ''}` : 'הזינו מועד תחילה בחלק א כדי לחשב תאריכים'}>
              <ol style={{ paddingInlineStart: 20, margin: 0 }}>{plan.map((pl, i) => <li key={i} style={{ marginBottom: 6 }}><b className="num">{pl.when}</b> — {pl.what}</li>)}</ol>
              <div className="form-grid" style={{ marginTop: 14, gridTemplateColumns: '1fr' }}>
                <Field label="גוף מעריך" hint="עצמאי מגורם היישום"><input disabled={!canEdit} value={c.monitoring.evaluator} onChange={(e) => set('monitoring', { ...c.monitoring, evaluator: e.target.value })} /></Field>
                <Field label="דרישות תשתית" hint="שדות חדשים, שילוב מאגרים"><input disabled={!canEdit} value={c.monitoring.infrastructure} onChange={(e) => set('monitoring', { ...c.monitoring, infrastructure: e.target.value })} /></Field>
                <label className="check"><input type="checkbox" disabled={!canEdit} checked={c.monitoring.knesset_reporting} onChange={(e) => set('monitoring', { ...c.monitoring, knesset_reporting: e.target.checked })} />דיווח לכנסת (בדגם ה-Memorandum הבריטי)</label>
                <label className="check"><input type="checkbox" disabled={!canEdit} checked={c.monitoring.public_dashboard} onChange={(e) => set('monitoring', { ...c.monitoring, public_dashboard: e.target.checked })} />לוח מחוונים ציבורי (בדגם GC InfoBase הקנדי)</label>
              </div>
            </Card>
            <Card title={<Term k="counterfactual">אסטרטגיית השוואה (Counterfactual)</Term>} sub="ענו על ארבע שאלות — ההמלצה מתעדכנת">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {([['comparisonGroup', 'יש קבוצה דומה שהחוק לא חל עליה (אזור, מגזר, תחילה מדורגת)'], ['longSeries', 'יש סדרת נתונים ארוכה לפני התחילה'], ['individualData', 'יש נתונים ברמת הפרט ובחירה עצמית בהשתתפות'], ['fewUnits', 'מעט יחידות מושפעות (רשויות, מחוזות)']] as const).map(([k, l]) => (
                  <label key={k} className="check"><input type="checkbox" checked={cf[k]} onChange={(e) => setCf({ ...cf, [k]: e.target.checked })} />{l}</label>
                ))}
              </div>
              <p style={{ marginTop: 12 }}>מומלץ: <b>{COUNTERFACTUAL[suggestCounterfactual(cf)].label}</b> — {COUNTERFACTUAL[suggestCounterfactual(cf)].when}.</p>
              <Field label="השיטה שנבחרה"><select disabled={!canEdit} value={c.monitoring.counterfactual} onChange={(e) => set('monitoring', { ...c.monitoring, counterfactual: e.target.value })}><option value="">— לבחור —</option>{Object.entries(COUNTERFACTUAL).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
            </Card>
          </div>
        )}

        {step === 'f' && (
          <Card title="חלק ו — הבטחת איכות" sub="בדיקת Goodhart לכל מדד ליבה: מה הסיכון ש'ישחקו' במדד, ומהו מדד האיזון שמונע זאת.">
            {inds.filter((i) => i.core).length === 0 ? <Empty title="אין עדיין מדדי ליבה">הוסיפו מדדים בחלק ג.</Empty> : (
              <div className="table-wrap"><table className="t stack">
                <thead><tr><th scope="col">מדד ליבה</th><th scope="col">סיכון Goodhart</th><th scope="col">מדד מאזן</th><th scope="col">מגבלות</th><th scope="col"><span className="sr-only">עריכה</span></th></tr></thead>
                <tbody>{inds.filter((i) => i.core).map((i) => (
                  <tr key={i.id}><td className="title-cell">{i.name}</td><td data-label="סיכון">{i.goodhart_risk || <span className="muted">—</span>}</td>
                    <td data-label="מדד מאזן">{i.balancing_indicator || <b style={{ color: 'var(--critical-ink)' }}>חסר</b>}</td><td data-label="מגבלות" className="small">{i.limitations || <b style={{ color: 'var(--critical-ink)' }}>חסר</b>}</td>
                    <td>{canInd && <button className="quiet sm" onClick={() => setEdit(i)}>עריכה</button>}</td></tr>
                ))}</tbody>
              </table></div>
            )}
            <h3 style={{ marginTop: 16 }}>פרוטוקול איכות נתונים</h3>
            <ul className="small"><li>ביקורת מדגמית שנתית של 10% מהרשומות וסקירת שיטות האיסוף.</li><li>סעיף שקיעה או ביקורת: מתי ומי אחראי.</li><li>אישור גוף פיקוח: רשות האסדרה או גוף חיצוני.</li></ul>
          </Card>
        )}

        {step === 'g' && (
          <div className="grid c2">
            <Card title="חלק ז — החזר השקעה וערך חברתי" sub="ספקולציה מנומקת מותרת עם סימון 'הנחה; יש לאמת'. טווחים עדיפים על נקודה בודדת.">
              <h3>רכיבי עלות</h3>
              {c.roi.costs.map((co, i) => (
                <div key={i} className="form-grid" style={{ gridTemplateColumns: '2fr 1fr 1fr auto', alignItems: 'end', marginBottom: 8 }}>
                  <Field label="רכיב"><input disabled={!canEdit} value={co.label} onChange={(e) => set('roi', { ...c.roi, costs: c.roi.costs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} /></Field>
                  <Field label="סכום (₪)"><input disabled={!canEdit} type="number" value={co.amount} onChange={(e) => set('roi', { ...c.roi, costs: c.roi.costs.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) } : x)) })} /></Field>
                  <Field label="סוג"><select disabled={!canEdit} value={co.kind} onChange={(e) => set('roi', { ...c.roi, costs: c.roi.costs.map((x, j) => (j === i ? { ...x, kind: e.target.value as 'budget' } : x)) })}><option value="budget">תקציב</option><option value="external">עלות לציבור</option></select></Field>
                  {canEdit && <button type="button" className="ghost icon-only" aria-label="הסרת רכיב" onClick={() => set('roi', { ...c.roi, costs: c.roi.costs.filter((_, j) => j !== i) })}><Icon name="x" size={16} /></button>}
                </div>
              ))}
              {canEdit && <button type="button" className="quiet sm" onClick={() => set('roi', { ...c.roi, costs: [...c.roi.costs, { label: '', amount: 0, kind: 'budget' }] })}>הוספת רכיב עלות</button>}
              <div className="form-grid" style={{ marginTop: 14 }}>
                <Field label="תועלת שנתית (₪)"><input disabled={!canEdit} type="number" value={c.roi.annual_benefit} onChange={(e) => set('roi', { ...c.roi, annual_benefit: Number(e.target.value) })} /></Field>
                <Field label="ערך חברתי מצטבר ל-5 שנים (₪)"><input disabled={!canEdit} type="number" value={c.roi.social_value_5y} onChange={(e) => set('roi', { ...c.roi, social_value_5y: Number(e.target.value) })} /></Field>
                <Field label="שיעור ייחוס לפעילות" hint="אם הפעילות אחת מכמה גורמים — חלק מהתועלת בלבד"><input disabled={!canEdit} type="number" min={0} max={1} step={0.05} value={c.roi.attribution} onChange={(e) => set('roi', { ...c.roi, attribution: Number(e.target.value) })} /></Field>
              </div>
            </Card>
            <Card title="תוצאה (הנחה; יש לאמת)">
              <div className="grid c3">
                <div className="kpi"><span className="label">ROI מוערך</span><span className="value" style={{ fontSize: 36 }}>{fmtNum(r.roiPct)}<small>%</small></span></div>
                <div className="kpi"><span className="label">SROI</span><span className="value" style={{ fontSize: 36 }}>{fmtNum(r.sroi, 1)}<small>:1</small></span></div>
                <div className="kpi"><span className="label">Break-Even</span><span className="value" style={{ fontSize: 36 }}>{r.breakEvenMonths ?? '—'}<small>חודשים</small></span></div>
              </div>
              <p className="small muted" style={{ marginTop: 10 }}>ROI = (תועלות מצטברות ל-5 שנים − עלויות) ÷ עלויות · SROI = ערך חברתי ל-5 שנים ÷ השקעה · Break-Even = עלויות ÷ תועלת שנתית. כל הערכים מוכפלים בשיעור הייחוס.</p>
              <h3 style={{ marginTop: 14 }}>ערכי Proxy נפוצים</h3>
              <ul className="small">{PROXY_VALUES.map((pv) => <li key={pv.label}>{pv.label}: {pv.value} (הנחה; יש לאמת)</li>)}</ul>
            </Card>
          </div>
        )}

        {step === 'sum' && (
          <div className="grid c2">
            <Card title="רשימת בדיקה לפני מסירה">
              <ul className="list">{checks.map((x) => <li key={x.label}><span className={`badge tone-${x.ok ? 'done' : 'late'}`}><Icon name={x.ok ? 'check' : 'alert'} size={14} />{x.ok ? 'הושלם' : 'חסר'}</span><div className="grow">{x.label}</div></li>)}</ul>
            </Card>
            <Card title="הפקה">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
                <button onClick={() => { save(); setTimeout(() => window.print(), 50); }}><Icon name="print" />הדפסה או שמירה כ-PDF</button>
                <button className="ghost" onClick={() => downloadFile(`measurement-card-${c.id}.json`, JSON.stringify(toMeddadin(c, inds, t.indicator_targets), null, 2), 'application/json')}><Icon name="download" />JSON למערכת מדדין</button>
                {item && canEdit && c.status !== 'attached' && <button className="ghost" onClick={() => { if (!save()) return; const cur = repo.get('measurement_cards', c.id)!; write(() => setC(repo.update('measurement_cards', c.id, { status: 'attached' }, cur.version, me)), 'הכרטיס צורף לפריט'); }}>צירוף הכרטיס לפריט</button>}
                <p className="small muted">מבנה ה-JSON נגזר ממודל הנתונים של הדגמת מדדין (TODO: לאשר מול הממשק בפועל). הכרטיס המודפס נושא את חתימת יחידת ה-CDO.</p>
              </div>
            </Card>
          </div>
        )}

        <div className="row" style={{ marginTop: 18 }}>
          {idx > 0 && <button className="ghost" onClick={() => go(STEPS[idx - 1][0])}>הקודם</button>}
          <span className="spacer" />
          {canEdit && <button className="ghost" disabled={!dirty} onClick={save}>{dirty ? 'שמירה' : 'נשמר'}</button>}
          {idx < STEPS.length - 1 && <button onClick={() => go(STEPS[idx + 1][0])}>הבא: {STEPS[idx + 1][1]}</button>}
        </div>
      </div>

      <PrintCard card={c} inds={inds} commencement={commencement || undefined} expiry={expiry} />
      {edit && <IndicatorEditor itemId={c.item_id} cardId={c.id} count={inds.length}
        ind={edit !== 'new' && !('template' in edit) ? edit : undefined} template={edit !== 'new' && 'template' in edit ? edit.template : undefined} onClose={() => setEdit(null)} />}
    </>
  );
}

const stripMeta = (c: MeasurementCard) => { const { id: _i, version: _v, created_at: _c, updated_at: _u, ...rest } = c; return rest; };

function Coverage({ inds }: { inds: Indicator[] }) {
  const core = inds.filter((i) => i.core).length;
  return (
    <div>
      <div className="stepper" aria-label="כיסוי שרשרת האפקט">
        {INDICATOR_ORDER.map((ty) => {
          const n = inds.filter((i) => i.type === ty).length;
          return <span key={ty} className={n ? 'done' : ''}>{INDICATOR_TYPES[ty].label}: {n}</span>;
        })}
      </div>
      <p className="small" style={{ marginTop: 10 }}>
        {inds.filter((i) => axisOf(i.type) === 'tool').length} מדדי <Term k="tool">כלי</Term> · {inds.filter((i) => axisOf(i.type) === 'goal').length} מדדי <Term k="goal">יעד</Term> · {core}/5 ליבה · {inds.length - core}/5 משלימים
        {!inds.some((i) => axisOf(i.type) === 'tool') && ' · חסר מדד כלי'}{!inds.some((i) => axisOf(i.type) === 'goal') && ' · חסר מדד יעד'}
      </p>
    </div>
  );
}

/** Printable card: cover page with the CDO signature, executive summary, parts A–G, all indicators with charts. */
function PrintCard({ card: c, inds, commencement, expiry }: { card: MeasurementCard; inds: Indicator[]; commencement?: string; expiry?: string }) {
  const t = useTables();
  const r = roi(c);
  return (
    <div className="print-only" dir="rtl">
      <section style={{ textAlign: 'center', paddingTop: '18vh', breakAfter: 'page' }}>
        <p>מדינת ישראל | משרד המשפטים</p>
        <p className="muted">{CDO_SIGNATURE.unit}</p>
        <h1 style={{ marginTop: 60 }}>כרטיס מדידת אפקטיביות</h1>
        <h2>{c.identification.title || c.title}</h2>
        <p>{ACTIVITY_TYPES[c.activity_type].label}</p>
        <p style={{ marginTop: 80 }}><b>{CDO_SIGNATURE.author}</b></p>
        <p className="muted small">{CDO_SIGNATURE.concept}</p>
      </section>
      <h2>תקציר מנהלי</h2>
      <p><b>מטרה:</b> {c.goals.filter(Boolean).join('; ')} · <b>הסיבה לחקיקה:</b> {c.problem} {c.problem_numbers.filter(Boolean).join(' · ')}</p>
      <p><b>סיווג מידתיות:</b> {PROPORTIONALITY_LABEL[proportionality(c.proportionality as Record<string, Level>)]} · <b>ROI:</b> {r.roiPct}% · <b>SROI:</b> {r.sroi}:1 · <b>Break-Even:</b> {r.breakEvenMonths ?? '—'} חודשים (הנחה; יש לאמת)</p>
      <h2>חלק א — זיהוי הפעילות</h2>
      <dl className="kv">{IDENTIFICATION_FIELDS.map((f) => <div key={f.key} style={{ display: 'contents' }}><dt>{f.label}</dt><dd>{c.identification[f.key] || '—'}</dd></div>)}</dl>
      <h2>חלק ב — לוגיקת ההתערבות</h2>
      <p>{c.problem}</p><ul>{c.problem_numbers.filter(Boolean).map((n) => <li key={n}>{n}</li>)}</ul>
      <p><b>שרשרת האפקט:</b> {c.chain.inputs} ← {c.chain.activities} ← {c.chain.outputs} ← {c.chain.outcomes} ← {c.chain.impact}</p>
      <ol>{c.assumptions.filter(Boolean).map((a) => <li key={a}>{a}</li>)}</ol>
      <h2>חלק ג — סט מדדים</h2>
      {inds.map((i, n) => (
        <section key={i.id} style={{ breakInside: 'avoid', marginBottom: 20 }}>
          <h3>{i.core ? 'מדד ליבה' : 'מדד משלים'} {n + 1} — {i.name}</h3>
          <ScenarioChart ind={i} targets={t.indicator_targets} obs={t.observations} commencement={commencement} />
          <p className="small"><b>הגדרה:</b> {i.definition} · <b>מקור:</b> {i.data_source} · <b>מגבלות:</b> {i.limitations} · <b>מדד מאזן:</b> {i.balancing_indicator}</p>
        </section>
      ))}
      <h2>חלק ה — תוכנית ניטור והערכה</h2>
      <ul>{monitoringPlan(commencement, expiry).map((p) => <li key={p.when}>{p.when}: {p.what}</li>)}</ul>
      <p>גוף מעריך: {c.monitoring.evaluator || '—'} · שיטת השוואה: {COUNTERFACTUAL[c.monitoring.counterfactual]?.label ?? '—'}</p>
      <footer className="small muted" style={{ marginTop: 30, borderTop: '1px solid #ccc', paddingTop: 8 }}>{c.identification.title || c.title} | יחידת CDO | משרד המשפטים · {CDO_SIGNATURE.author}</footer>
    </div>
  );
}
