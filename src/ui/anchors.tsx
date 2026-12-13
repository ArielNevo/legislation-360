// "Four anchors with guards": the effectiveness card of a booklet decision (CDO unit).
import { useState } from 'react';
import { ANCHOR_SOURCE, ANCHORS, ATTRIBUTION, CERTAINTY, EXPLAIN_AXES, GUARD_TEXT, GUARDS, MECHANISMS, NOT_MEASURED } from '../config/anchors';
import { statusDef } from '../config/statuses';
import { aggregate, cardStatus, effective, gateOpen, gateShare, newCard, tree } from '../core/anchors';
import { canCreate, ctxFromTables } from '../core/permissions';
import type { AnchorCard, AnchorEntry, AnchorKey, Certainty, Decision, GaugeStatus, Mechanism, PublicIndicator } from '../core/types';
import { Bar, Card, Drawer, Empty, Field, fmtDate, Icon, StatusBadge, Term } from './kit';
import { useStore, useTables, useWrite } from './store';

const CAP_TEXT = { gate: 'שער יישום', balancing: 'מד איזון אדום', certainty: 'ודאות D (אומדן)' };
const mayEdit = (role: string) => role === 'measurement_lead' || role === 'admin';

export function AnchorPanel({ decision }: { decision: Decision }) {
  const { me, repo } = useStore();
  const t = useTables();
  const write = useWrite();
  const [edit, setEdit] = useState(false);
  const card = t.anchor_cards.find((c) => c.decision_id === decision.id && !c.deleted_at);
  const editable = mayEdit(me.role);
  const title = <><Term k="anchors">מדידת אפקטיביות — ארבעה עוגנים</Term></>;

  if (!card) {
    const can = canCreate(me, 'anchor_cards', { decision_id: decision.id }, ctxFromTables(t));
    return (
      <Card id="anchors" title={title} sub="באחריות יחידת ה-CDO: מדד אחד לכל עוגן, ציון 0–4 ורמת ודאות, עם שומרים שמונעים ציון מטעה.">
        <Empty title="עדיין אין כרטיס עוגנים להחלטה">
          {can ? <button onClick={() => write(() => repo.create('anchor_cards', newCard(decision.id, me.id) as never, me), 'נפתח כרטיס עוגנים')}><Icon name="ruler" />פתיחת כרטיס עוגנים</button>
            : 'יחידת ה-CDO תפתח את הכרטיס ותגדיר את המדדים.'}
        </Empty>
      </Card>
    );
  }

  const mech = MECHANISMS[card.mechanism];
  const share = gateShare(card);
  const agg = aggregate(card);
  const st = cardStatus(card);
  const reds = ANCHORS.map((a) => ({ a, e: effective(card, a.key), x: card.anchors[a.key] })).filter(({ e }) => e.needsExplain);
  return (
    <Card id="anchors" title={title} aside={editable && <button className="ghost" onClick={() => setEdit(true)}><Icon name="pen" />עריכת הכרטיס</button>}
      sub={<>סוג מנגנון: <b>{mech.label}</b> · מקבל השירות: {card.recipient || mech.recipient} · עודכן <span className="num">{fmtDate(card.updated)}</span></>}>
      <div className="row" style={{ marginBottom: 14 }}>
        <StatusBadge domain="acard" value={st.state} />
        <span className="small">שער יישום: {share === undefined ? <span className="muted">לא הוגדרו אבני דרך — היישום לא ידוע</span> : <><b><span className="num">{card.gate_done}</span> מתוך <span className="num">{card.gate_total}</span></b> אבני דרך ({Math.round(share * 100)}%)</>}</span>
        {share !== undefined && <span style={{ width: 120 }}><Bar value={card.gate_done} max={card.gate_total} label={`${card.gate_done} מתוך ${card.gate_total} אבני דרך`} /></span>}
        {<StatusBadge domain="gauge" value={gateOpen(card) ? 'green' : 'red'} label={gateOpen(card) ? 'השער פתוח' : `השער סגור: אימפקט ומדיניות עד ${GUARDS.gateCap}`} />}
        <span className="spacer" />
        <span className="small">ציון מצרפי: {agg.value !== undefined ? <b><span className="num">{agg.value}</span> מתוך 4</b> : <span className="muted">{agg.reason}</span>}</span>
      </div>

      <div className="anchors">
        {ANCHORS.map((a) => {
          const x = card.anchors[a.key] ?? { indicator: '' };
          const e = effective(card, a.key);
          return (
            <section className="anchor" key={a.key} aria-labelledby={`an-${a.key}`}>
              <h3 id={`an-${a.key}`}>{a.label} <span className="code">{a.code}</span></h3>
              <p className="q">{a.question}</p>
              {x.indicator ? <p className="ind">{x.indicator}</p> : <p className="muted">טרם הוגדר מדד</p>}
              <div className="row" style={{ gap: 6 }}>
                <StatusBadge domain="ascore" value={e.score === undefined ? 'na' : String(e.score)} />
                {x.certainty && <span className="badge tone-idle" title={CERTAINTY[x.certainty].label}>ודאות {x.certainty} · {CERTAINTY[x.certainty].plain}</span>}
              </div>
              {e.capped.length > 0 && <p className="note">הציון הוגבל מ-{e.raw} ל-{e.score}: {e.capped.map((c) => CAP_TEXT[c]).join(', ')}</p>}
              {x.balancing && <div className="small"><StatusBadge domain="gauge" value={x.balancing_status ?? 'unknown'} /> {x.balancing}</div>}
              {(x.baseline || x.target) && <div className="small muted">בסיס: {x.baseline || 'יש למדוד'}{x.target ? ` · יעד: ${x.target}` : ''}</div>}
              {x.source && <div className="small muted">מקור: {x.source}</div>}
            </section>
          );
        })}
      </div>
      <p className="muted small">{NOT_MEASURED.short} = {NOT_MEASURED.label}. עוגן לא יורד מהכרטיס ולא מקבל אפס כשאין לו נתון.</p>

      {reds.length > 0 && <>
        <h3 style={{ marginTop: 18 }}>כרטיסי הסבר לציון אדום</h3>
        {reds.map(({ a, e, x }) => (
          <div className="explain" key={a.key} style={{ marginBottom: 10 }}>
            <b>{a.label} · ציון {e.score}</b>
            {e.explained ? <>
              <p><b>ציר ההסבר:</b> {x.explain_axis} · <b>שיטה:</b> {x.explain_method || '—'}</p>
              <p><b>ממצא:</b> {x.explain_finding}</p>
              <p><b>החלטה שנדרשת מההנהלה:</b> {x.explain_decision}</p>
            </> : <p>חסר כרטיס הסבר: ציר, שיטה, ממצא והחלטה שנדרשת. ציון 0 או 1 בלי הסבר לא מוצג להנהלה כממצא.</p>}
          </div>
        ))}
      </>}

      <div className="grid c2" style={{ marginTop: 18 }}>
        <div>
          <h3>עץ המדדים (עד 10)</h3>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="עץ המדדים">
            <table className="t">
              <caption className="sr-only">עץ המדדים: מדד מוביל ומד איזון לכל עוגן, ושני מדדי שער יישום</caption>
              <thead><tr><th scope="col">מזהה</th><th scope="col">עוגן</th><th scope="col">תפקיד</th><th scope="col">מדד</th></tr></thead>
              <tbody>{tree(card).map((r) => <tr key={r.id}><td className="num">{r.id}</td><td>{r.anchor}</td><td>{r.role}</td><td>{r.text || <span className="muted">יש להגדיר</span>}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
        <div>
          <h3>מדדים לציבור</h3>
          {card.public_indicators.length === 0 ? <p className="muted">טרם הוגדרו. מומלץ 3–4 מדדים בשפה פשוטה.</p> : (
            <ul className="list">{card.public_indicators.map((p, i) => <li key={i}><div className="grow"><b>{p.question}</b><div className="meta">{p.indicator} · {p.source}</div></div></li>)}</ul>
          )}
          {st.open.length > 0 && <>
            <h3 style={{ marginTop: 14 }}>מה חסר לכרטיס שלם</h3>
            <ul className="small">{st.open.map((o) => <li key={o}>{o}</li>)}</ul>
          </>}
        </div>
      </div>

      <details style={{ marginTop: 14 }}>
        <summary>ארבעת השומרים</summary>
        <ul className="small">{GUARD_TEXT.map((g) => <li key={g.key}><b>{g.label}:</b> {g.rule}</li>)}</ul>
        <p className="muted small">משקלות הציון המצרפי לפי סוג המנגנון הם הצעה לדיון [הצעה]. משווים ציון מצרפי רק בתוך אותו סוג מנגנון. מקור: {ANCHOR_SOURCE}.</p>
      </details>
      {edit && <AnchorEditor card={card} onClose={() => setEdit(false)} />}
    </Card>
  );
}

function AnchorEditor({ card, onClose }: { card: AnchorCard; onClose: () => void }) {
  const { me, repo, today } = useStore();
  const write = useWrite();
  const cur = repo.get('anchor_cards', card.id) ?? card;
  const [f, setF] = useState<AnchorCard>(() => JSON.parse(JSON.stringify(cur)));
  const setA = (k: AnchorKey, patch: Partial<AnchorEntry>) => setF({ ...f, anchors: { ...f.anchors, [k]: { ...f.anchors[k], ...patch } } });
  const setP = (i: number, patch: Partial<PublicIndicator>) => setF({ ...f, public_indicators: f.public_indicators.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const save = () => {
    const clean = (a: AnchorEntry): AnchorEntry => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== '' && v !== undefined && v !== null)) as unknown as AnchorEntry;
    const anchors = Object.fromEntries(ANCHORS.map((a) => [a.key, { ...clean(f.anchors[a.key]), indicator: f.anchors[a.key]?.indicator ?? '' }])) as AnchorCard['anchors'];
    const patch: Partial<AnchorCard> = { mechanism: f.mechanism, recipient: f.recipient || undefined, anchors, gate_done: Number(f.gate_done) || 0, gate_total: Number(f.gate_total) || 0, gate_second: f.gate_second || undefined,
      public_indicators: f.public_indicators.filter((p) => p.indicator.trim() || p.question.trim()), updated: today };
    if (write(() => repo.update('anchor_cards', cur.id, patch, cur.version, me), 'כרטיס העוגנים נשמר')) onClose();
  };
  const mech = MECHANISMS[f.mechanism];
  return (
    <Drawer title="עריכת כרטיס העוגנים" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="muted small">אין להמציא ערכים: כשאין נתון כתבו "יש למדוד", וכשיש אומדן סמנו ודאות D ("אומדן, דרוש אימות"). מקור אמת אחד לכל מדד.</p>
        <div className="form-grid">
          <Field label={<Term k="mechanism">סוג המנגנון</Term>} hint={`משקלות [הצעה]: ${ANCHORS.map((a) => `${a.label} ${mech.weights[a.key]}%`).join(' · ')}`}>
            <select value={f.mechanism} onChange={(e) => setF({ ...f, mechanism: e.target.value as Mechanism })}>{Object.entries(MECHANISMS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          </Field>
          <Field label="מקבל השירות" hint={`ברירת מחדל: ${mech.recipient}`}><input value={f.recipient ?? ''} onChange={(e) => setF({ ...f, recipient: e.target.value })} /></Field>
          <Field label="אבני דרך סטטוטוריות שהושלמו (י-1)"><input type="number" min={0} value={f.gate_done} onChange={(e) => setF({ ...f, gate_done: Number(e.target.value) })} /></Field>
          <Field label="סך אבני הדרך" hint={`השער סגור מתחת ל-${GUARDS.gateThreshold * 100}%`}><input type="number" min={0} value={f.gate_total} onChange={(e) => setF({ ...f, gate_total: Number(e.target.value) })} /></Field>
          <Field label="מדד יישום שני (י-2)"><input value={f.gate_second ?? ''} onChange={(e) => setF({ ...f, gate_second: e.target.value })} /></Field>
        </div>

        {ANCHORS.map((a) => {
          const x = f.anchors[a.key] ?? { indicator: '' };
          const red = x.score === 0 || x.score === 1;
          return (
            <fieldset className="anchor-edit" key={a.key} style={{ marginTop: 14 }}>
              <legend>{a.label} ({a.code}) — {a.question}</legend>
              <p className="muted small">{a.measures}</p>
              <div className="form-grid">
                <Field label="מדד העוגן"><input value={x.indicator} onChange={(e) => setA(a.key, { indicator: e.target.value })} /></Field>
                <Field label="מקור אמת יחיד"><input value={x.source ?? ''} onChange={(e) => setA(a.key, { source: e.target.value })} /></Field>
                <Field label="ערך בסיס ותאריך" hint='אם חסר: "יש למדוד"'><input value={x.baseline ?? ''} onChange={(e) => setA(a.key, { baseline: e.target.value })} /></Field>
                <Field label="יעד"><input value={x.target ?? ''} onChange={(e) => setA(a.key, { target: e.target.value })} /></Field>
                <Field label="ציון (0–4)" hint="ריק = טרם נמדד, לא אפס">
                  <select value={x.score ?? ''} onChange={(e) => setA(a.key, { score: e.target.value === '' ? null : (Number(e.target.value) as AnchorEntry['score']) })}>
                    <option value="">{NOT_MEASURED.short} — טרם נמדד</option>{[4, 3, 2, 1, 0].map((n) => <option key={n} value={n}>{statusDef('ascore', String(n)).label}</option>)}
                  </select>
                </Field>
                <Field label={<Term k="certainty">רמת ודאות</Term>}>
                  <select value={x.certainty ?? ''} onChange={(e) => setA(a.key, { certainty: (e.target.value || undefined) as Certainty })}>
                    <option value="">לא סומנה</option>{(Object.keys(CERTAINTY) as Certainty[]).map((c) => <option key={c} value={c}>{c} — {CERTAINTY[c].label}</option>)}
                  </select>
                </Field>
                <Field label="מדד מוביל (עץ)"><input value={x.leading ?? ''} onChange={(e) => setA(a.key, { leading: e.target.value })} /></Field>
                <Field label="מד איזון (Goodhart, זליגה, הוגנות)"><input value={x.balancing ?? ''} onChange={(e) => setA(a.key, { balancing: e.target.value })} /></Field>
                <Field label="מצב מד האיזון">
                  <select value={x.balancing_status ?? 'unknown'} onChange={(e) => setA(a.key, { balancing_status: e.target.value as GaugeStatus })}>{(['green', 'yellow', 'red', 'unknown'] as GaugeStatus[]).map((g) => <option key={g} value={g}>{statusDef('gauge', g).label}</option>)}</select>
                </Field>
              </div>
              {red && <div className="form-grid" style={{ marginTop: 10 }}>
                <p className="guard-note" style={{ gridColumn: '1 / -1' }}>ציון {x.score} מחייב כרטיס הסבר.</p>
                <Field label="ציר ההסבר"><select value={x.explain_axis ?? ''} onChange={(e) => setA(a.key, { explain_axis: e.target.value })}><option value="">— בחירה —</option>{EXPLAIN_AXES.map((v) => <option key={v}>{v}</option>)}</select></Field>
                <Field label="שיטת הניתוח"><select value={x.explain_method ?? ''} onChange={(e) => setA(a.key, { explain_method: e.target.value })}><option value="">— בחירה —</option>{ATTRIBUTION.map((v) => <option key={v}>{v}</option>)}</select></Field>
                <Field label="הממצא"><textarea value={x.explain_finding ?? ''} onChange={(e) => setA(a.key, { explain_finding: e.target.value })} /></Field>
                <Field label="ההחלטה שנדרשת מההנהלה"><textarea value={x.explain_decision ?? ''} onChange={(e) => setA(a.key, { explain_decision: e.target.value })} /></Field>
              </div>}
            </fieldset>
          );
        })}

        <fieldset className="anchor-edit" style={{ marginTop: 14 }}>
          <legend>מדדים לציבור (עד {GUARDS.publicMax}, בשפה פשוטה)</legend>
          {mech.survey && <p className="guard-note">במנגנון "{mech.label}" נדרש מדד סקר חוזר (פריזמה ציבורית): סמנו "סקר ציבור חוזר" ליד המדד.</p>}
          {f.public_indicators.map((p, i) => (
            <div className="form-grid" key={i} style={{ marginBottom: 8 }}>
              <Field label={`שאלה לציבור ${i + 1}`}><input value={p.question} onChange={(e) => setP(i, { question: e.target.value })} /></Field>
              <Field label="מדד"><input value={p.indicator} onChange={(e) => setP(i, { indicator: e.target.value })} /></Field>
              <Field label="מקור"><input value={p.source} onChange={(e) => setP(i, { source: e.target.value })} /></Field>
              <label className="check"><input type="checkbox" checked={!!p.survey} onChange={(e) => setP(i, { survey: e.target.checked })} />סקר ציבור חוזר (ודאות B ומעלה)</label>
              <div className="row" style={{ alignItems: 'end' }}><button type="button" className="quiet sm" onClick={() => setF({ ...f, public_indicators: f.public_indicators.filter((_, j) => j !== i) })}>הסרה</button></div>
            </div>
          ))}
          {f.public_indicators.length < GUARDS.publicMax && <button type="button" className="ghost sm" onClick={() => setF({ ...f, public_indicators: [...f.public_indicators, { question: '', indicator: '', source: '' }] })}>הוספת מדד לציבור</button>}
        </fieldset>

        <div className="row end" style={{ marginTop: 14 }}>
          <button type="button" className="ghost" onClick={onClose}>ביטול</button>
          <button type="submit">שמירה</button>
        </div>
      </form>
    </Drawer>
  );
}
