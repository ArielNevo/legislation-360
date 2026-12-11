// Measurement building blocks shared by the item page, the effectiveness screen and the wizard.
// Follows the CDO measurement concept: tool (input/process/output) vs goal (outcome/impact), efficiency apart;
// the 20-field indicator card (field 17 mandatory); "יש למדוד" for a missing baseline; 3-line scenario charts.
import { useState } from 'react';
import { canApproveGate, canWrite, ctxFromTables } from '../core/permissions';
import { gateReadiness, indicatorProblems } from '../core/validation';
import { defaultScenarios, thrSet } from '../core/measurement';
import { INDICATOR_TYPES, UNIVERSAL_INDICATORS } from '../config/measurement';
import { axisOf, INDICATOR_ORDER, isMissing, MISSING_LABEL, type Indicator, type IndicatorType, type LegislativeItem, type MeasurementGate } from '../core/types';
import { Drawer, Field, fmtDate, fmtNum, Icon, Modal, StatusBadge, Term } from './kit';
import { ScenarioChart } from './charts';
import { useStore, useTables, useWrite } from './store';

/* ---------------- gates ---------------- */
export function GatePanel({ item }: { item: LegislativeItem }) {
  const { me, repo, today } = useStore();
  const t = useTables();
  const write = useWrite();
  const ctx = ctxFromTables(t);
  const [dlg, setDlg] = useState<null | { gate: MeasurementGate; mode: 'return' | 'reopen' }>(null);
  const [reason, setReason] = useState('');
  const gates = t.measurement_gates.filter((g) => g.item_id === item.id).sort((a, b) => a.gate - b.gate);
  const mls = t.people.filter((p) => p.role === 'measurement_lead');
  return (
    <div className="grid c2">
      {gates.map((g) => {
        const can = (f: string, v?: unknown) => canWrite(me, 'measurement_gates', f, g as unknown as Record<string, unknown>, v, ctx);
        const missing = gateReadiness(g, t);
        const editable = g.state !== 'approved' && g.state !== 'submitted' && can('goal');
        const set = (patch: Partial<MeasurementGate>) => write(() => repo.update('measurement_gates', g.id, patch, g.version, me), 'נשמר');
        return (
          <div key={g.id} className="card flat" style={{ marginBottom: 0 }}>
            <div className="card-h">
              <h3><Term k={g.gate === 1 ? 'gate1' : 'gate2'}>{g.gate === 1 ? 'שער מדידה 1 · לפני תזכיר' : 'שער מדידה 2 · לפני הנחה'}</Term></h3>
              <StatusBadge domain="gate" value={g.state} />
            </div>
            {g.state === 'returned' && g.reason && <p className="small" role="note"><b>הוחזר:</b> {g.reason}</p>}
            {g.state === 'approved' && <p className="small muted">אושר ב-<span className="num">{fmtDate(g.date)}</span>{g.approver_id && ` בידי ${t.people.find((p) => p.id === g.approver_id)?.name}`}</p>}
            {g.gate === 1 ? (
              <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
                <Field label="1. מטרת השינוי"><input disabled={!editable} defaultValue={g.goal ?? ''} onBlur={(e) => e.target.value !== (g.goal ?? '') && set({ goal: e.target.value })} /></Field>
                <Field label="2. מדד תוצאה מוצע"><input disabled={!editable} defaultValue={g.proposed_indicator ?? ''} onBlur={(e) => e.target.value !== (g.proposed_indicator ?? '') && set({ proposed_indicator: e.target.value })} /></Field>
                <Field label={<>3. האם המדד מודד <Term k="tool">כלי</Term> או <Term k="goal">יעד</Term>?</>}>
                  <select disabled={!editable} value={g.tool_or_goal ?? ''} onChange={(e) => set({ tool_or_goal: e.target.value as 'tool' })}><option value="">— לבחור —</option><option value="tool">כלי (האם החוק יושם)</option><option value="goal">יעד (האם המטרה הושגה)</option></select>
                </Field>
                <Field label="4. מקור נתונים" hint="מערכת ספציפית, עדיף מנהלית — לא 'מאגרי ממשלה'"><input disabled={!editable} defaultValue={g.data_source ?? ''} onBlur={(e) => e.target.value !== (g.data_source ?? '') && set({ data_source: e.target.value })} /></Field>
                <Field label="5. אחראי מדידה"><select disabled={!editable} value={g.measurement_owner_id ?? ''} onChange={(e) => set({ measurement_owner_id: e.target.value })}><option value="">— לבחור —</option>{mls.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              </div>
            ) : (
              <div>
                <p className="small">שער 2 דורש כרטיס מדידה מלא: לפחות מדד כלי אחד ומדד יעד אחד, עד 10 מדדים (5 ליבה), ולכל מדד שדות החובה של כרטיס 20 השדות.</p>
                <a href={`#/wizard?item=${item.id}`} className="btn ghost sm"><Icon name="wand" size={16} />פתיחה באשף כרטיס המדידה</a>
              </div>
            )}
            {(g.state === 'not_started' || g.state === 'returned') && (
              missing.length ? <p className="small" style={{ marginTop: 10 }}><b>חסר להגשה ({missing.length}):</b> {missing.slice(0, 5).join(' · ')}{missing.length > 5 ? ' …' : ''}</p>
                : <p className="small" style={{ marginTop: 10 }}><Icon name="check" size={14} /> כל השדות מולאו.</p>
            )}
            <div className="row" style={{ marginTop: 12 }}>
              {(g.state === 'not_started' || g.state === 'returned') && can('state', 'submitted') && (
                <button className="sm" disabled={missing.length > 0} onClick={() => write(() => repo.update('measurement_gates', g.id, { state: 'submitted', reason: undefined }, g.version, me), 'השער הוגש לאישור אחראי המדידה')}>הגשה לאישור</button>
              )}
              {g.state === 'submitted' && canApproveGate(me) && <>
                <button className="sm" onClick={() => write(() => repo.update('measurement_gates', g.id, { state: 'approved', approver_id: me.id, date: today, reason: undefined }, g.version, me), `שער ${g.gate} אושר`)}><Icon name="check" size={16} />אישור</button>
                <button className="ghost sm" onClick={() => { setReason(''); setDlg({ gate: g, mode: 'return' }); }}><Icon name="return" size={16} />החזרה לתיקון</button>
              </>}
              {g.state === 'approved' && me.role === 'admin' && <button className="ghost sm" onClick={() => { setReason(''); setDlg({ gate: g, mode: 'reopen' }); }}>פתיחה מחדש</button>}
              {g.state === 'submitted' && !canApproveGate(me) && <span className="muted small">ממתין לאחראי מדידה</span>}
            </div>
          </div>
        );
      })}
      {dlg && (
        <Modal title={dlg.mode === 'return' ? `החזרת שער ${dlg.gate.gate} לתיקון` : `פתיחה מחדש של שער ${dlg.gate.gate}`} submitLabel={dlg.mode === 'return' ? 'החזרה' : 'פתיחה מחדש'} onClose={() => setDlg(null)}
          onSubmit={() => {
            if (!reason.trim()) return false;
            return write(() => repo.update('measurement_gates', dlg.gate.id, dlg.mode === 'return' ? { state: 'returned', reason, date: today, approver_id: me.id } : { state: 'not_started', reason }, dlg.gate.version, me), dlg.mode === 'return' ? 'השער הוחזר עם נימוק' : 'השער נפתח מחדש');
          }}>
          <Field label="נימוק (חובה)" hint="הנימוק יוצג לרפרנט ויישמר ביומן השינויים" error={!reason.trim() ? undefined : undefined}>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus />
          </Field>
        </Modal>
      )}
    </div>
  );
}

/* ---------------- indicator card ---------------- */
const baselineText = (i: Indicator) => (isMissing(i.baseline) ? MISSING_LABEL[i.baseline.missing] : `${fmtNum(i.baseline as number, 2)} ${i.unit}`);

export function IndicatorCard({ ind, commencement, onEdit, compact }: { ind: Indicator; commencement?: string; onEdit?: () => void; compact?: boolean }) {
  const t = useTables();
  const problems = indicatorProblems(ind);
  const axis = axisOf(ind.type);
  const [open, setOpen] = useState(false);
  const fields: [string, React.ReactNode][] = [
    ['1. שם המדד', ind.name], ['2. מזהה', <span className="num">{ind.code}</span>], ['3. הגדרה', ind.definition], ['4. רציונל', ind.rationale],
    ['5. סוג', `${INDICATOR_TYPES[ind.type].label} (${INDICATOR_TYPES[ind.type].en})`], ['6. נוסחה', ind.formula], ['7. יחידה', ind.unit],
    ['8. מקור נתונים', ind.data_source], ['9. שיטת איסוף', ind.collection_method], ['10. איכות נתונים', ind.data_quality],
    ['11. ערך בסיס', <>{baselineText(ind)}{ind.baseline_date && ` · ${fmtDate(ind.baseline_date)}`}{ind.baseline_source && ` · ${ind.baseline_source}`}</>],
    ['12. יעדים שנים 1–4', <span className="num">{ind.targets.map((v) => fmtNum(v, 1)).join(' · ')}</span>],
    ['13. ספים', [ind.thresholds?.green, ind.thresholds?.yellow, ind.thresholds?.red].some(thrSet) ? `ירוק ${thrSet(ind.thresholds.green) ? fmtNum(ind.thresholds.green, 1) : '—'} · צהוב ${thrSet(ind.thresholds.yellow) ? fmtNum(ind.thresholds.yellow, 1) : '—'} · אדום ${thrSet(ind.thresholds.red) ? fmtNum(ind.thresholds.red, 1) : '—'}` : 'טרם נקבעו (ייקבעו אחרי מדידת הבסיס)'],
    ['14. תדירות', ind.frequency], ['15. פילוחים', ind.breakdowns.join(', ')], ['16. אחראי', ind.owner],
    ['17. מגבלות (חובה)', ind.limitations || <b style={{ color: 'var(--critical-ink)' }}>חסר — שדה חובה</b>],
    ['18. עודכן', fmtDate(ind.updated)], ['19. מדד מאזן (Goodhart)', <>{ind.balancing_indicator || '—'}{ind.goodhart_risk && <span className="muted"> · סיכון: {ind.goodhart_risk}</span>}</>],
    ['20. בסיס חוקי', ind.legal_basis],
  ];
  return (
    <article className="card" style={{ marginBottom: 14 }} aria-labelledby={`ind-${ind.id}`}>
      <div className="card-h">
        <h3 id={`ind-${ind.id}`}>{ind.name}</h3>
        <span className={`badge tone-${axis === 'tool' ? 'info' : axis === 'goal' ? 'done' : 'idle'}`}>{axis === 'tool' ? 'מדד כלי' : axis === 'goal' ? 'מדד יעד' : 'יעילות'} · {INDICATOR_TYPES[ind.type].label}</span>
        <span className="badge tone-idle">{ind.core ? <Term k="core">ליבה</Term> : <Term k="supplementary">משלים</Term>}</span>
        {problems.length > 0 && <span className="badge tone-late"><Icon name="alert" size={14} />{problems.length} שדות חסרים</span>}
        {onEdit && <button className="ghost sm" onClick={onEdit}><Icon name="pen" size={16} />עריכה</button>}
        <div className="sub">{INDICATOR_TYPES[ind.type].question} · <span className="num">{ind.code}</span> · מקור: {ind.data_source}</div>
      </div>
      <ScenarioChart ind={ind} targets={t.indicator_targets} obs={t.observations} commencement={commencement} />
      {!compact && <>
        <button className="quiet sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'הסתרת' : 'הצגת'} כרטיס 20 השדות</button>
        {open && <dl className="kv" style={{ marginTop: 10 }}>{fields.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      </>}
      {problems.length > 0 && <p className="small" style={{ marginTop: 8 }}><b>להשלמה:</b> {problems.join(' · ')}</p>}
    </article>
  );
}

/* ---------------- indicator editor ---------------- */
const blank = (itemId?: string, cardId?: string, n = 1): Omit<Indicator, 'id' | 'version' | 'created_at' | 'updated_at'> => ({
  item_id: itemId, card_id: cardId, name: '', code: `IND-${(itemId ?? cardId ?? 'NEW').toUpperCase().slice(0, 6)}-${String(n).padStart(3, '0')}`, definition: '', rationale: '', type: 'output', formula: '', unit: '%',
  data_source: '', collection_method: 'מנהלי', data_quality: 'בינונית', data_quality_level: 'medium', baseline: { missing: 'not_done' }, targets: [0, 0, 0, 0],
  thresholds: { green: NaN, yellow: NaN, red: NaN }, frequency: 'שנתי', breakdowns: [], owner: '', limitations: '', updated: '', balancing_indicator: '', goodhart_risk: '', legal_basis: '', core: true, higher_is_better: true,
});

type Draft = Omit<Indicator, 'id' | 'version' | 'created_at' | 'updated_at'> & Partial<Indicator>;
const applyTemplate = (x: Draft, key: string): Draft => {
  const tpl = UNIVERSAL_INDICATORS.find((u) => u.key === key);
  if (!tpl) return x;
  return { ...x, name: tpl.name, type: tpl.type, definition: tpl.definition, unit: tpl.unit, formula: tpl.formula, data_source: tpl.data_source, collection_method: tpl.collection, higher_is_better: tpl.higher_is_better, limitations: tpl.limitations, balancing_indicator: tpl.balancing, goodhart_risk: tpl.goodhart, rationale: x.rationale || 'מדד אוניברסלי מתוך מסגרת המדידה' };
};

export function IndicatorEditor({ itemId, cardId, ind, onClose, count = 0, template }: { itemId?: string; cardId?: string; ind?: Indicator; onClose: () => void; count?: number; template?: string }) {
  const { me, repo, today } = useStore();
  const write = useWrite();
  const [f, setF] = useState<Draft>(() => (ind ? { ...ind } : template ? applyTemplate(blank(itemId, cardId, count + 1), template) : blank(itemId, cardId, count + 1)));
  const [missingBaseline, setMissingBaseline] = useState(isMissing(f.baseline));
  const set = <K extends keyof Indicator>(k: K, v: Indicator[K]) => setF((x) => ({ ...x, [k]: v }));
  const fromTemplate = (key: string) => setF((x) => applyTemplate(x, key));
  const preview = { ...f, baseline: missingBaseline ? { missing: 'not_done' as const } : f.baseline } as Indicator;
  const problems = indicatorProblems(preview);
  const save = () => {
    // Field 13 is what the user entered; nothing is derived from a missing baseline or silently overwritten.
    const data = { ...preview, updated: today };
    const ok = write(() => {
      if (ind) {
        const { id: _i, version: _v, created_at: _c, updated_at: _u, ...patch } = data as Indicator;
        repo.update('indicators', ind.id, patch, ind.version, me);
      } else {
        const created = repo.create('indicators', data, me);
        for (const sc of defaultScenarios(typeof data.baseline === 'number' ? data.baseline : undefined, data.targets)) repo.create('indicator_targets', { indicator_id: created.id, ...sc }, me);
      }
    }, ind ? 'המדד עודכן' : 'המדד נוסף לכרטיס');
    if (ok) onClose();
  };
  const num = (v: string) => (v === '' ? NaN : Number(v));
  return (
    <Drawer title={ind ? `עריכת מדד: ${ind.name}` : 'מדד חדש (כרטיס 20 שדות)'} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!ind && <Field label="התחלה מתבנית (אופציונלי)" hint="מדדים אוניברסליים מתוך מסגרת המדידה — כל שדה ניתן לעריכה">
          <select defaultValue="" onChange={(e) => fromTemplate(e.target.value)}><option value="">— בלי תבנית —</option>
            {INDICATOR_ORDER.map((ty) => <optgroup key={ty} label={INDICATOR_TYPES[ty].label}>{UNIVERSAL_INDICATORS.filter((u) => u.type === ty).map((u) => <option key={u.key} value={u.key}>{u.name}</option>)}</optgroup>)}
          </select></Field>}
        <div className="form-grid">
          <Field label="1. שם המדד"><input value={f.name} onChange={(e) => set('name', e.target.value)} required /></Field>
          <Field label="2. מזהה"><input dir="ltr" value={f.code} onChange={(e) => set('code', e.target.value)} /></Field>
          <Field label="5. סוג" hint={INDICATOR_TYPES[f.type].question}><select value={f.type} onChange={(e) => set('type', e.target.value as IndicatorType)}>
            {INDICATOR_ORDER.map((ty) => <option key={ty} value={ty}>{INDICATOR_TYPES[ty].label} · {INDICATOR_TYPES[ty].axis === 'tool' ? 'כלי' : INDICATOR_TYPES[ty].axis === 'goal' ? 'יעד' : 'יעילות'}</option>)}
          </select></Field>
          <Field label="ליבה או משלים"><select value={f.core ? '1' : '0'} onChange={(e) => set('core', e.target.value === '1')}><option value="1">ליבה</option><option value="0">משלים</option></select></Field>
        </div>
        <Field label="3. הגדרה" hint="מה נמדד — חד-משמעי, כולל האוכלוסייה"><textarea value={f.definition} onChange={(e) => set('definition', e.target.value)} /></Field>
        <Field label="4. רציונל" hint="לאיזו מטרה של החוק המדד מוצמד"><input value={f.rationale} onChange={(e) => set('rationale', e.target.value)} /></Field>
        <div className="form-grid">
          <Field label="6. נוסחה"><input value={f.formula} onChange={(e) => set('formula', e.target.value)} /></Field>
          <Field label="7. יחידה"><input value={f.unit} onChange={(e) => set('unit', e.target.value)} /></Field>
          <Field label="כיוון רצוי"><select value={f.higher_is_better ? '1' : '0'} onChange={(e) => set('higher_is_better', e.target.value === '1')}><option value="1">עלייה טובה</option><option value="0">ירידה טובה</option></select></Field>
        </div>
        <Field label="8. מקור נתונים" hint="מערכת ספציפית. העדפה למקורות מנהליים על פני סקרים"><input value={f.data_source} onChange={(e) => set('data_source', e.target.value)} /></Field>
        <div className="form-grid">
          <Field label="9. שיטת איסוף"><select value={f.collection_method} onChange={(e) => set('collection_method', e.target.value)}>{['אוטומטי', 'מנהלי', 'משולב'].map((x) => <option key={x}>{x}</option>)}</select></Field>
          <Field label="10. איכות נתונים"><select value={f.data_quality_level} onChange={(e) => { const l = e.target.value as 'high'; set('data_quality_level', l); set('data_quality', { high: 'גבוהה', medium: 'בינונית', low: 'נמוכה' }[l]); }}><option value="high">גבוהה</option><option value="medium">בינונית</option><option value="low">נמוכה</option></select></Field>
          <Field label="14. תדירות"><select value={f.frequency} onChange={(e) => set('frequency', e.target.value)}>{['חודשי', 'רבעוני', 'שנתי'].map((x) => <option key={x}>{x}</option>)}</select></Field>
        </div>
        <fieldset className="card flat" style={{ margin: 0 }}>
          <legend className="small"><b>11. <Term k="baseline">ערך בסיס</Term></b></legend>
          <label className="check"><input type="checkbox" checked={missingBaseline} onChange={(e) => setMissingBaseline(e.target.checked)} /> טרם נמדד — לסמן "יש למדוד" (לא ממציאים ערך)</label>
          {!missingBaseline && <div className="form-grid" style={{ marginTop: 10 }}>
            <Field label="ערך"><input type="number" step="any" value={typeof f.baseline === 'number' ? f.baseline : ''} onChange={(e) => set('baseline', num(e.target.value))} /></Field>
            <Field label="תאריך"><input type="date" value={f.baseline_date ?? ''} onChange={(e) => set('baseline_date', e.target.value)} /></Field>
            <Field label="מקור"><input value={f.baseline_source ?? ''} onChange={(e) => set('baseline_source', e.target.value)} /></Field>
          </div>}
        </fieldset>
        <fieldset className="card flat" style={{ margin: 0 }}>
          <legend className="small"><b>12. יעדים לשנים 1–4</b></legend>
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            {[0, 1, 2, 3].map((k) => <Field key={k} label={`שנה ${k + 1}`}><input type="number" step="any" value={Number.isFinite(f.targets[k]) ? f.targets[k] : ''} onChange={(e) => set('targets', f.targets.map((v, j) => (j === k ? num(e.target.value) : v)))} /></Field>)}
          </div>
        </fieldset>
        <fieldset className="card flat" style={{ margin: 0 }}>
          <legend className="small"><b>13. ספים (ירוק / צהוב / אדום)</b></legend>
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            {(['green', 'yellow', 'red'] as const).map((k) => <Field key={k} label={{ green: 'ירוק (תקין)', yellow: 'צהוב (מעקב)', red: 'אדום (חריגה)' }[k]}>
              <input type="number" step="any" value={thrSet(f.thresholds?.[k]) ? f.thresholds[k] : ''} onChange={(e) => set('thresholds', { ...f.thresholds, [k]: num(e.target.value) })} /></Field>)}
          </div>
          {typeof preview.baseline === 'number' && Number.isFinite(f.targets[1])
            ? <button type="button" className="link-btn small" onClick={() => { const b = preview.baseline as number, t2 = f.targets[1]; set('thresholds', { green: t2, yellow: Math.round(((b + t2) / 2) * 100) / 100, red: b }); }}>הצעה: ירוק = יעד שנה 2, אדום = ערך הבסיס, צהוב = האמצע</button>
            : <p className="small muted">אין ערך בסיס מדוד — הספים נקבעים ידנית או אחרי מדידת הבסיס.</p>}
        </fieldset>
        <div className="form-grid">
          <Field label="15. פילוחים" hint="מופרדים בפסיק"><input value={f.breakdowns.join(', ')} onChange={(e) => set('breakdowns', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} /></Field>
          <Field label="16. אחראי" hint="גוף + תפקיד"><input value={f.owner} onChange={(e) => set('owner', e.target.value)} /></Field>
        </div>
        <Field label={<>17. <Term k="limitations">מגבלות</Term> (חובה)</>} hint="מה המדד לא לוכד, הטיות אפשריות" error={!f.limitations.trim() ? 'שדה חובה' : undefined}><textarea value={f.limitations} onChange={(e) => set('limitations', e.target.value)} /></Field>
        <div className="form-grid">
          <Field label={<>19. <Term k="counter">מדד מאזן</Term></>} hint={f.core ? 'חובה במדד ליבה' : 'מומלץ'}><input value={f.balancing_indicator} onChange={(e) => set('balancing_indicator', e.target.value)} /></Field>
          <Field label="סיכון Goodhart" hint="איך אפשר 'לשחק' במדד"><input value={f.goodhart_risk ?? ''} onChange={(e) => set('goodhart_risk', e.target.value)} /></Field>
          <Field label="20. בסיס חוקי"><input value={f.legal_basis} onChange={(e) => set('legal_basis', e.target.value)} /></Field>
        </div>
        {problems.length > 0 && <p className="small" role="status"><b>חסר לשמירה:</b> {problems.join(' · ')}</p>}
        <div className="row end"><button type="button" className="ghost" onClick={onClose}>ביטול</button><button type="submit" disabled={problems.length > 0}>שמירה</button></div>
      </form>
    </Drawer>
  );
}

/* ---------------- observation ---------------- */
export function ObservationForm({ ind, onClose }: { ind: Indicator; onClose: () => void }) {
  const { me, repo, today } = useStore();
  const write = useWrite();
  const [v, setV] = useState('');
  const [d, setD] = useState(today);
  const [src, setSrc] = useState(ind.data_source);
  return (
    <Modal title={`תצפית חדשה: ${ind.name}`} onClose={onClose} submitLabel="שמירת התצפית"
      onSubmit={() => write(() => repo.create('observations', { indicator_id: ind.id, value: Number(v), date: d, source: src, entered_by: me.id }, me), 'התצפית נשמרה')}>
      <p className="small muted">כל ערך נשמר עם מקור ותאריך. תאריך עתידי לא יתקבל.</p>
      <div className="form-grid">
        <Field label={`ערך (${ind.unit})`}><input type="number" step="any" required value={v} onChange={(e) => setV(e.target.value)} autoFocus /></Field>
        <Field label="תאריך המדידה"><input type="date" required max={today} value={d} onChange={(e) => setD(e.target.value)} /></Field>
      </div>
      <Field label="מקור"><input required value={src} onChange={(e) => setSrc(e.target.value)} /></Field>
    </Modal>
  );
}

/** Indicators of an item, ordered tool → goal → efficiency, with add/edit where permitted. */
export function IndicatorList({ item }: { item: LegislativeItem }) {
  const { me } = useStore();
  const t = useTables();
  const ctx = ctxFromTables(t);
  const [edit, setEdit] = useState<Indicator | 'new' | null>(null);
  const [obs, setObs] = useState<Indicator | null>(null);
  const inds = t.indicators.filter((i) => i.item_id === item.id).sort((a, b) => INDICATOR_ORDER.indexOf(a.type) - INDICATOR_ORDER.indexOf(b.type));
  const canEdit = canWrite(me, 'indicators', 'name', { item_id: item.id }, undefined, ctx);
  const canObs = canWrite(me, 'observations', 'value', { indicator_id: inds[0]?.id }, undefined, ctx);
  return (
    <div>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="muted small spacer">{inds.length} מדדים · {inds.filter((i) => axisOf(i.type) === 'tool').length} כלי · {inds.filter((i) => axisOf(i.type) === 'goal').length} יעד · מקסימום 10 (5 ליבה + 5 משלימים)</span>
        {canEdit && inds.length < 10 && <button className="ghost sm" onClick={() => setEdit('new')}><Icon name="ruler" size={16} />הוספת מדד</button>}
      </div>
      {inds.length === 0 && <p className="muted">אין עדיין מדדים. שער 2 דורש לפחות מדד כלי אחד ומדד יעד אחד. <a href={`#/wizard?item=${item.id}`}>לאשף כרטיס המדידה</a></p>}
      {inds.map((i) => (
        <div key={i.id}>
          <IndicatorCard ind={i} commencement={item.commencement_date} onEdit={canEdit ? () => setEdit(i) : undefined} />
          {item.commencement_date && canObs && <button className="ghost sm" style={{ marginTop: -6, marginBottom: 14 }} onClick={() => setObs(i)}>הזנת תצפית</button>}
        </div>
      ))}
      {edit && <IndicatorEditor itemId={item.id} ind={edit === 'new' ? undefined : edit} count={inds.length} onClose={() => setEdit(null)} />}
      {obs && <ObservationForm ind={obs} onClose={() => setObs(null)} />}
    </div>
  );
}
