import { canApproveGate, canWrite } from '../core/permissions';
import { diagnoseItem, DIAGNOSIS_LABELS, findExceptions, EXCEPTION_LABELS, gateLabel, measurementPoints } from '../core/rules';
import { isMissing } from '../core/types';
import { Badge, ItemLink, Section } from './common';
import { COORD, CR_ROLE, CR_STATUS, DRAFT, fmtDate, IND_TYPE, LEG_TYPE, POLICY, TASK_STATUS } from './labels';
import { useStore, useWrite } from './store';
import { ScenarioChart } from './ScenarioChart';

export function ItemCard({ id }: { id: string }) {
  const { repo, me, today } = useStore();
  const write = useWrite();
  const it = repo.get('legislative_items', id);
  if (!it) return <p>הפריט לא נמצא.</p>;
  const all = {
    ...Object.fromEntries((['legislative_items', 'procedure_stages', 'measurement_gates', 'indicators', 'observations', 'decisions_needed', 'milestones', 'tasks', 'coordination_requests'] as const).map((k) => [k, repo.list(k)])),
  } as never;
  const people = repo.list('people');
  const name = (pid?: string) => people.find((p) => p.id === pid)?.name ?? '—';
  const stages = repo.list('procedure_stages');
  const stage = stages.find((s) => s.id === it.stage_id);
  const children = repo.list('legislative_items').filter((x) => x.parent_id === id);
  const parent = it.parent_id ? repo.get('legislative_items', it.parent_id) : undefined;
  const gates = repo.list('measurement_gates').filter((g) => g.item_id === id).sort((a, b) => a.gate - b.gate);
  const inds = repo.list('indicators').filter((x) => x.item_id === id);
  const exc = findExceptions(all, today).filter((e) => e.item_id === id);
  const decision = repo.get('decisions', it.decision_id);
  const canEdit = (f: string) => canWrite(me, 'legislative_items', f, it as never);
  const audit = repo.audit().filter((a) => a.row_id === id || gates.some((g) => g.id === a.row_id)).reverse();
  const diag = it.commencement_date ? diagnoseItem(all, it) : undefined;

  const sel = (field: 'policy_status' | 'coordination_status' | 'drafting_status' | 'stage_id', opts: Record<string, string>) => (
    <select value={it[field]} disabled={!canEdit(field)} aria-label={field}
      onChange={(e) => write(() => repo.update('legislative_items', id, { [field]: e.target.value }, it.version, me), 'נשמר ונרשם ביומן')}>
      {Object.entries(opts).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  );

  return (
    <div className="card-page">
      <p className="crumbs"><a href="#/items">כל הפריטים</a> › {parent && <><ItemLink id={parent.id} title={parent.title} /> › </>}{it.title}</p>
      <div className="card-head">
        <div>
          <h1>{it.title}</h1>
          <p className="muted">
            {LEG_TYPE[it.legislation_type]} · נושא {decision?.number} בחוברת, עמ׳ {decision?.page} · {it.amended_laws.join(', ')}
            {it.criminal_aspect && ' · היבט פלילי'} · גרסה {it.version}
          </p>
        </div>
        {!it.commencement_date && canEdit('last_confirmed') && (
          <button className={it.last_confirmed === today ? 'ghost' : ''} onClick={() => write(() => repo.update('legislative_items', id, { last_confirmed: today }, it.version, me), 'אושרר: המידע עדכני')}>
            {it.last_confirmed === today ? '✓ אושרר היום' : 'המידע עדכני (אשרור)'}
          </button>
        )}
      </div>

      {exc.length > 0 && <ul className="exc-strip">{exc.map((e, i) => <li key={i}>⚠ {EXCEPTION_LABELS[e.kind]}{e.detail ? ` – ${e.detail}` : ''}</li>)}</ul>}

      <div className="lanes">
        <div className="lane"><h3>מדיניות</h3><Badge s={it.policy_status} label={POLICY[it.policy_status]} />{sel('policy_status', POLICY)}</div>
        <div className="lane"><h3>תיאום</h3><Badge s={it.coordination_status} label={COORD[it.coordination_status]} />{sel('coordination_status', COORD)}</div>
        <div className="lane"><h3>הבניה</h3><Badge s={it.drafting_status} label={DRAFT[it.drafting_status]} />{sel('drafting_status', DRAFT)}
          <small>{it.pages_done}/{it.pages_total} עמ׳ · נותרו {it.pages_total - it.pages_done} · מבנה: {name(it.drafter_id)}</small></div>
        <div className="lane"><h3>הליך חקיקה</h3><Badge s="neutral" label={`${stage?.order}/13 · ${stage?.name}`} />{sel('stage_id', Object.fromEntries(stages.map((s) => [s.id, `${s.order}. ${s.name}`])))}</div>
        <div className="lane wide measure">
          <h3>מדידה</h3>
          {gates.map((g) => (
            <span key={g.id} className="gate-chip">שער {g.gate}: <Badge s={g.state} label={gateLabel(g)} />{g.reason && <small> ({g.reason})</small>}</span>
          ))}
          {diag && <span className="gate-chip">אבחנה: <Badge s={diag.diagnosis} label={DIAGNOSIS_LABELS[diag.diagnosis]} /></span>}
        </div>
      </div>

      <div className="grid2">
        <Section title="אנשים">
          <dl className="kv"><dt>רפרנט מוביל</dt><dd>{name(it.lead_referent_id)}</dd><dt>מבנה</dt><dd>{name(it.drafter_id)}</dd>
            <dt>אחראי מדידה</dt><dd>{name(gates[0]?.measurement_owner_id)}</dd></dl>
        </Section>
        {children.length > 0 && (
          <Section title="סימנים (תתי-פריטים)">
            <table className="dense"><thead><tr><th>סימן</th><th>רפרנט</th><th>הבניה</th><th>עמ׳ נותרו</th></tr></thead>
              <tbody>{children.map((c) => <tr key={c.id}><td><ItemLink id={c.id} title={c.title} /></td><td>{name(c.lead_referent_id)}</td><td><Badge s={c.drafting_status} label={DRAFT[c.drafting_status]} /></td><td>{c.pages_total - c.pages_done}</td></tr>)}</tbody></table>
          </Section>
        )}
        <Section title="שערי מדידה">
          {gates.map((g) => (
            <div key={g.id} className="gate-box">
              <strong>שער {g.gate} – {g.gate === 1 ? 'לפני התזכיר והוועד"ש' : 'לפני ההנחה על שולחן הכנסת'}</strong> <Badge s={g.state} label={gateLabel(g)} />
              {g.gate === 1 && <dl className="kv small"><dt>מטרת השינוי</dt><dd>{g.goal ?? 'טרם מולא'}</dd><dt>מדד מוצע</dt><dd>{g.proposed_indicator ?? '—'}</dd><dt>מקור נתונים</dt><dd>{g.data_source ?? '—'}</dd></dl>}
              <div className="row-actions">
                {g.state !== 'approved' && g.state !== 'submitted' && canWrite(me, 'measurement_gates', 'state', g as never, 'submitted') &&
                  <button onClick={() => write(() => repo.update('measurement_gates', g.id, { state: 'submitted' }, g.version, me), 'הוגש לאישור אחראי מדידה')}>הגשה לאישור</button>}
                {g.state === 'submitted' && canApproveGate(me) && <>
                  <button onClick={() => write(() => repo.update('measurement_gates', g.id, { state: 'approved', approver_id: me.id, date: today }, g.version, me), 'השער אושר')}>אישור</button>
                  <button className="ghost" onClick={() => { const r = prompt('נימוק להחזרה'); if (r) write(() => repo.update('measurement_gates', g.id, { state: 'returned', reason: r, approver_id: me.id, date: today }, g.version, me), 'הוחזר עם הערה'); }}>החזרה עם הערה</button>
                </>}
              </div>
            </div>
          ))}
        </Section>
        <Section title="תיאומים">
          <table className="dense"><thead><tr><th>גורם</th><th>תפקיד</th><th>סטטוס</th><th>עמדה</th></tr></thead>
            <tbody>{repo.list('coordination_requests').filter((c) => c.item_id === id).map((c) => (
              <tr key={c.id}><td>{c.party}</td><td>{CR_ROLE[c.role]}</td><td><Badge s={c.status} label={CR_STATUS[c.status]} /></td><td>{c.position ?? ''}</td></tr>))}</tbody></table>
          {repo.list('decisions_needed').filter((d) => d.item_id === id).map((d) => (
            <p key={d.id} className="dn"><strong>להכרעה:</strong> {d.issue} · מעורבים: {d.involved.join(', ')} · יעד {fmtDate(d.due)} · {d.resolution ?? 'טרם הוכרע'}</p>))}
        </Section>
        <Section title="אבני דרך">
          <table className="dense"><thead><tr><th>אירוע</th><th>מקורי</th><th>עדכני</th><th>בפועל</th></tr></thead>
            <tbody>{repo.list('milestones').filter((m) => m.item_id === id).map((m) => (
              <tr key={m.id}><td>{m.label}</td><td>{fmtDate(m.planned_original)}</td><td className={m.planned_current > m.planned_original ? 'slip' : ''}>{fmtDate(m.planned_current)}{m.planned_current > m.planned_original && ' (נדחה)'}</td><td>{fmtDate(m.actual)}</td></tr>))}</tbody></table>
          {it.commencement_date && <p>מועד תחילה: {fmtDate(it.commencement_date)} · נקודות מדידה: {measurementPoints(it.commencement_date, it.expiry_date).map(fmtDate).join(' · ')}</p>}
        </Section>
        <Section title="משימות">
          <table className="dense"><thead><tr><th>משימה</th><th>באחריות</th><th>יעד</th><th>סטטוס</th><th></th></tr></thead>
            <tbody>{repo.list('tasks').filter((t) => t.item_id === id).map((t) => (
              <tr key={t.id}><td>{t.title}</td><td>{name(t.owner_id)}</td><td className={t.due < today && t.status !== 'done' ? 'slip' : ''}>{fmtDate(t.due)}</td><td><Badge s={t.status} label={TASK_STATUS[t.status]} /></td>
                <td>{t.status !== 'done' && canWrite(me, 'tasks', 'status', t as never) && <button className="mini" onClick={() => write(() => repo.update('tasks', t.id, { status: 'done' }, t.version, me), 'המשימה סומנה כבוצעה')}>בוצע</button>}</td></tr>))}</tbody></table>
        </Section>
      </div>

      {inds.length > 0 && (
        <Section title="כרטיסי מדד">
          {inds.map((ind) => (
            <details key={ind.id} className="ind" open={!!it.commencement_date}>
              <summary><strong>{ind.name}</strong> · {ind.code} · {ind.core ? 'ליבה' : 'משלים'}</summary>
              <ScenarioChart ind={ind} obs={repo.list('observations').filter((o) => o.indicator_id === ind.id)} start={it.commencement_date ?? '2027-03-01'} />
              <dl className="kv small cols">
                <dt>הגדרה</dt><dd>{ind.definition}</dd><dt>סוג</dt><dd>{IND_TYPE[ind.type]}</dd><dt>יחידה</dt><dd>{ind.unit}</dd>
                <dt>ערך בסיס</dt><dd>{isMissing(ind.baseline) ? `חסר: ${ind.baseline.missing === 'unknown' ? 'לא ידוע' : ind.baseline.missing}` : `${ind.baseline} (${fmtDate(ind.baseline_date)})`}</dd>
                <dt>יעדים 1–4</dt><dd>{ind.targets.join(' / ')}</dd><dt>מקור</dt><dd>{ind.data_source}</dd>
                <dt>מגבלות</dt><dd>{ind.limitations || <span className="slip">חסר – שדה חובה</span>}</dd><dt>מדד מאזן</dt><dd>{ind.balancing_indicator}</dd><dt>בסיס חוקי</dt><dd>{ind.legal_basis}</dd>
              </dl>
            </details>
          ))}
        </Section>
      )}

      <Section title="יומן שינויים">
        {audit.length === 0 ? <p className="muted">אין שינויים בהדגמה זו עדיין. כל שינוי שתבצעו יירשם כאן ברמת השדה.</p> : (
          <table className="dense"><thead><tr><th>מתי</th><th>מי</th><th>שדה</th><th>מ־</th><th>ל־</th><th>ערוץ</th></tr></thead>
            <tbody>{audit.map((a) => <tr key={a.id}><td>{a.at.slice(11, 19)}</td><td>{name(a.actor_id)}</td><td>{a.table}.{a.field}</td><td>{String(a.old_value ?? '')}</td><td>{String(a.new_value ?? '')}</td><td>{a.via === 'direct' ? 'ישיר' : a.via}</td></tr>)}</tbody></table>
        )}
      </Section>
    </div>
  );
}
