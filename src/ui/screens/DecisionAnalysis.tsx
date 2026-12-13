// Process analysis of booklet decisions for managers: where the time goes, SLA compliance, pages and effectiveness coverage.
import { useMemo } from 'react';
import { DECISION_COMPLEXITY, DECISION_SLA, DECISION_STAGE_TEXT, DECISION_STAGES, DECISION_TRACKS } from '../../config/decisions';
import { analysis, median, totalsByStage } from '../../core/decisions';
import type { DecisionComplexity } from '../../core/types';
import { Card, daysText, Empty, fmtDate, fmtNum, PageHead, StatusBadge, Term, workDaysText } from '../kit';
import { useStore, useTables } from '../store';
import { useDecisionRows } from './Decisions';

const pct = (v?: number) => (v === undefined ? '—' : `${v}%`);

export default function DecisionAnalysis() {
  const { today } = useStore();
  const t = useTables();
  const rows = useDecisionRows();
  const a = useMemo(() => analysis(rows.map((r) => r.d), t.anchor_cards, today), [rows, t.anchor_cards, today]);
  const people = (id?: string) => t.people.find((p) => p.id === id)?.name ?? 'לא שויך';
  // Time by complexity: median total days in the Legal Counsel stage ("distributed") per complexity level.
  const byCx = (Object.keys(DECISION_COMPLEXITY) as DecisionComplexity[]).map((cx) => {
    const ds = rows.filter((r) => r.d.complexity === cx);
    const med = median(ds.filter((r) => r.d.stage_log?.some((e) => e.stage === 'distributed')).map((r) => totalsByStage(r.d, today).distributed));
    return { cx, n: ds.length, done: ds.filter((r) => r.stage === 'done').length, med };
  });
  const byTrack = (['efficiency', 'program'] as const).map((k) => ({ k, n: rows.filter((r) => r.d.kind === k).length, done: rows.filter((r) => r.d.kind === k && r.stage === 'done').length }));
  // Referent load: open rounds per referent.
  const load = Object.entries(rows.filter((r) => r.open).reduce<Record<string, { n: number; overdue: number }>>((m, r) => {
    const k = r.d.referent_id ?? '';
    m[k] = m[k] ?? { n: 0, overdue: 0 }; m[k].n++; if (r.open!.status === 'overdue') m[k].overdue++;
    return m;
  }, {})).sort((x, y) => y[1].overdue - x[1].overdue || y[1].n - x[1].n);

  return (
    <>
      <PageHead eyebrow="החלטות החוברת" title="ניתוח תהליך ההחלטות"
        lede={<>איפה הזמן הולך, האם עומדים ב<Term k="sla">יעדי הזמן</Term>, מה קורה להיקף ההחלטות ואיזה חלק מהן מכוסה במדידת אפקטיביות. סבבי הערות נספרים בימים קלנדריים, וההפצה לרפרנט בימי עבודה.</>} />

      <div className="grid c4 rise" style={{ marginBottom: 18 }}>
        <div className="card kpi"><span className="label">החלטות בחוברות</span><span className="value">{a.total}</span><span className="ctx">{a.byStage.done} הסתיימו · {a.total - a.byStage.done} בטיפול</span></div>
        <div className="card kpi"><span className="label">סבב ראשון: נענה בזמן</span><span className="value">{pct(a.round1.onTimeRate)}</span><span className="ctx">יעד {DECISION_SLA.round1Days} ימים · {a.round1.closed} סבבים שנסגרו · חציון {fmtNum(a.round1.medianTook, 1)} ימים</span></div>
        <div className="card kpi"><span className="label">סבב שני ואילך: נענה בזמן</span><span className="value">{pct(a.round2.onTimeRate)}</span><span className="ctx">יעד {DECISION_SLA.round2Days} ימים · {a.round2.closed} סבבים שנסגרו</span></div>
        <div className="card kpi"><span className="label">מהתזכיר עד ההפצה לרפרנט</span><span className="value">{fmtNum(a.distribution.medianDays, 1)}<small>ימי עבודה</small></span><span className="ctx">חציון · {pct(a.distribution.onTimeRate)} בתוך היעד ({workDaysText(DECISION_SLA.distributionBusinessDays)})</span></div>
      </div>

      <div className="grid c2">
        <Card id="stages" title="כמה זמן בכל שלב" sub="חציון הימים בכל שלב, על פני כל הסבבים, וכמה החלטות נמצאות בו עכשיו">
          <div className="table-wrap" tabIndex={0} role="region" aria-label="זמן בכל שלב">
            <table className="t">
              <caption className="sr-only">זמן בכל שלב</caption>
              <thead><tr><th scope="col">שלב</th><th scope="col">עכשיו</th><th scope="col">חציון ימים בשלב</th><th scope="col">באחריות</th></tr></thead>
              <tbody>{DECISION_STAGES.map((s) => (
                <tr key={s}><td><StatusBadge domain="dstage" value={s} /></td><td className="num"><a href={`#/decisions?stage=${s}&scope=all`}>{a.byStage[s]}</a></td>
                  <td className="num">{s === 'done' ? '—' : fmtNum(a.medianDaysInStage[s], 1)}</td><td>{DECISION_STAGE_TEXT[s].who}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Card>

        <Card id="overdue" title="סבבים שעבר מועדם, ומועדים היום ומחר" sub="לטיפול עכשיו">
          {a.overdue.length + a.dueSoon.length === 0 ? <Empty title="אין סבבים באיחור" /> : (
            <ul className="list">
              {[...a.overdue, ...a.dueSoon].map(({ decision: d, round: r }) => (
                <li key={`${d.id}-${r.n}`}>
                  <StatusBadge domain="sla" value={r.status} label={r.daysLeft! < 0 ? `באיחור של ${daysText(-r.daysLeft!)}` : r.daysLeft === 0 ? 'המענה היום' : 'המענה מחר'} />
                  <div className="grow"><a href={`#/decision/${d.id}`}>{d.number}. {d.title}</a><div className="meta">סבב {r.n} · הופץ {fmtDate(r.distributed)} · {people(d.referent_id)}</div></div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card id="complexity" title="מורכבות וזמן הטיפול" sub="חציון הימים אצל הרפרנט (כל הסבבים) לפי רמת מורכבות">
          <div className="table-wrap" tabIndex={0} role="region" aria-label="זמן טיפול לפי מורכבות">
            <table className="t">
              <caption className="sr-only">זמן טיפול לפי מורכבות</caption>
              <thead><tr><th scope="col">מורכבות</th><th scope="col">החלטות</th><th scope="col">הסתיימו</th><th scope="col">חציון ימים אצל הרפרנט</th></tr></thead>
              <tbody>{byCx.map((x) => <tr key={x.cx}><td><StatusBadge domain="complexity" value={x.cx} /></td><td className="num">{x.n}</td><td className="num">{x.done}</td><td className="num">{fmtNum(x.med)}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="muted small">מסלולים: {byTrack.map((x) => `${DECISION_TRACKS[x.k].label} ${x.n} (${x.done} הסתיימו)`).join(' · ')}</p>
        </Card>

        <Card id="pages" title={<Term k="pages_effect">אפקטיביות בעמודים</Term>} sub="החלטות שהוגשו לממשלה: עמודים כפי שהתקבלו בייעוץ וחקיקה מול עמודים שהוגשו">
          {a.pages.measured === 0 ? <Empty title="עדיין אין החלטות שהוגשו עם מספר עמודים" /> : (
            <dl className="kv">
              <dt>החלטות שנמדדו</dt><dd className="num">{a.pages.measured}</dd>
              <dt>עמודים שהתקבלו</dt><dd className="num">{a.pages.received}</dd>
              <dt>עמודים שהוגשו</dt><dd className="num">{a.pages.submitted}</dd>
              <dt>שינוי חציוני להחלטה</dt><dd className="num">{a.pages.medianPct! > 0 ? '+' : ''}{a.pages.medianPct}%</dd>
            </dl>
          )}
        </Card>

        <Card id="load" title="עומס רפרנטים" sub="סבבים פתוחים לכל רפרנט, ומהם באיחור">
          {load.length === 0 ? <Empty title="אין סבבים פתוחים" /> : (
            <ul className="list">{load.map(([id, v]) => <li key={id}><div className="grow">{people(id)}</div><span>{v.n === 1 ? 'סבב פתוח אחד' : <><span className="num">{v.n}</span> סבבים פתוחים</>}</span>{v.overdue > 0 && <StatusBadge domain="sla" value="overdue" label={v.overdue === 1 ? 'אחד באיחור' : `${v.overdue} באיחור`} />}</li>)}</ul>
          )}
        </Card>

        <Card id="measure" title={<Term k="anchors">כיסוי מדידת האפקטיביות</Term>} sub="כרטיסי ארבעה עוגנים, באחריות יחידת ה-CDO">
          <dl className="kv">
            <dt><StatusBadge domain="acard" value="complete" /></dt><dd className="num">{a.measurement.complete}</dd>
            <dt><StatusBadge domain="acard" value="partial" /></dt><dd className="num">{a.measurement.partial}</dd>
            <dt><StatusBadge domain="acard" value="none" /></dt><dd className="num">{a.measurement.none}</dd>
            <dt>עם ציון אדום (0–1)</dt><dd className="num">{a.measurement.red}</dd>
          </dl>
        </Card>
      </div>
    </>
  );
}
