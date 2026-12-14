import { useEffect, useMemo, useState } from 'react';
import { computeAll, metric } from '../../config/metrics';
import { KEY_DATES, THRESHOLDS } from '../../config/settings';
import { canSeeWorkload, ROLE_LABELS } from '../../core/permissions';
import { activeUnits, approverBlockedIds, daysBetween, isApproverBlock, EXCEPTION_ACTION, EXCEPTION_LABELS, findExceptions, type ExceptionKind } from '../../core/rules';
import { loadSnapshots, yesterdayOf } from '../../core/snapshots';
import { readJSON, writeJSON } from '../../core/storage';
import { HBars, LineChart } from '../charts';
import { Card, Empty, fmtDate, Icon, ItemLink, Num, SeverityTag, Term } from '../kit';
import { useStore, useTables } from '../store';
import { morningBrief } from '../brief';
import { TutorialVideo } from './Guide';

const HERO_KEY = 'l360.hero.hidden';

export function Dashboard() {
  const { today, me, log } = useStore();
  const t = useTables();
  const m = useMemo(() => computeAll(t, today), [t, today]);
  const hits = useMemo(() => findExceptions(t, today), [t, today]);
  const snaps = useMemo(() => loadSnapshots(t, today), [t, today]);
  const y = yesterdayOf(snaps, today);
  const units = activeUnits(t);
  const item = (id: string) => t.legislative_items.find((i) => i.id === id);
  const person = (id?: string) => t.people.find((p) => p.id === id);
  const [hideHero, setHideHero] = useState(() => readJSON<boolean>(HERO_KEY, false));
  const bench = t.cycles.find((c) => c.closed)?.benchmark;

  const critical = hits.filter((h) => h.severity === 'critical');
  const warnings = hits.filter((h) => h.severity === 'warning');
  const decideToday = [...critical, ...warnings].slice(0, THRESHOLDS.decideTodayMax);
  const criticalShare = units.length ? m.critical_items.value / units.length : 0;

  const delta = (key: string, good: 'up' | 'down') => {
    if (!y || y.values[key] === undefined) return null;
    const d = m[key].value - y.values[key];
    if (d === 0) return <span className="delta">ללא שינוי מאתמול</span>;
    const better = good === 'up' ? d > 0 : d < 0;
    return <span className={`delta ${better ? 'good' : 'bad'}`}><Icon name={d > 0 ? 'up' : 'down'} size={16} />{d > 0 ? '+' : ''}{d} מאתמול</span>;
  };

  // funnel by stage group
  const groups: [string, string][] = [['decision', 'החלטה'], ['coordination', 'תיאום'], ['drafting', 'הבניה'], ['knesset', 'ממשלה וכנסת']];
  const funnel = groups.map(([g, label]) => ({ label, value: units.filter((u) => t.procedure_stages.find((s) => s.id === u.stage_id)?.group === g).length }));

  // approver concentration
  const blocks = new Map<string, Set<string>>();
  const blockedIds = new Set(approverBlockedIds(t)); // same population as the approver-blocks metric and the coordination screen
  for (const c of t.coordination_requests) if (!c.deleted_at && blockedIds.has(c.item_id) && isApproverBlock(c)) {
    const s = blocks.get(c.party) ?? new Set(); s.add(c.item_id); blocks.set(c.party, s);
  }
  const blockRows = [...blocks.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 6)
    .map(([party, s]) => ({ label: party, value: s.size, href: `#/coordination?party=${encodeURIComponent(party)}`, tone: 'late' as const }));

  // workload
  const load = new Map<string, number>();
  for (const u of units) if (u.lead_referent_id) load.set(u.lead_referent_id, (load.get(u.lead_referent_id) ?? 0) + 1);
  const loadRows = [...load.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([pid, n]) => ({ label: person(pid)?.name ?? pid, value: n, note: `${hits.filter((h) => h.owner_id === pid && h.severity === 'critical').length} קריטיים` }));

  // exceptions by type
  const byKind = new Map<ExceptionKind, number>();
  for (const h of hits) byKind.set(h.kind, (byKind.get(h.kind) ?? 0) + 1);
  const kindRows = [...byKind.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7)
    .map(([k, n]) => ({ label: EXCEPTION_LABELS[k], value: n, href: `#/items?ex=${k}`, tone: hits.find((h) => h.kind === k)?.severity === 'critical' ? 'critical' as const : undefined }));

  const pagesHist = snaps.slice(-45);
  const brief = morningBrief(t, today, me);

  // Drill-down telemetry: any in-app link clicked from the dashboard (destination route only, no personal data).
  const onDrill = (e: React.MouseEvent) => {
    const href = (e.target as HTMLElement).closest('a')?.getAttribute('href');
    if (href?.startsWith('#/')) log('dashboard', 'drilldown', href.slice(2).split('/')[0]);
  };
  const cycle = t.cycles.find((c) => !c.closed);
  const milestones = (cycle?.target_dates.length ? cycle.target_dates : Object.values(KEY_DATES)).map((d) => ({ ...d, days: daysBetween(today, d.date) })).filter((d) => d.days >= 0);
  const span = Math.max(1, ...milestones.map((d) => d.days));
  const spark = (key: string) => snaps.slice(-30).map((s) => s.values[key]).filter((v) => typeof v === 'number');
  const decisionsOpen = t.decisions.filter((d) => !d.deleted_at).length;
  const cardsCount = t.measurement_cards.filter((c) => !c.deleted_at).length;
  const [q, setQ] = useState('');
  useEffect(() => { document.title = `${cycle?.name ?? 'לוח בקרה'} · Legislation 360`; }, [cycle?.name]);

  return (
    <div onClickCapture={onDrill} style={{ display: 'contents' }}>
      {/* The cockpit: where the cycle stands, the next milestones, and a way into the archive */}
      <section className="cockpit rise" aria-labelledby="page-title">
        <div className="cockpit-main">
          <div className="eyebrow">לוח בקרה · {ROLE_LABELS[me.role]} · <span className="num">{fmtDate(today)}</span></div>
          <h1 id="page-title" tabIndex={-1}>{cycle?.name ?? 'חוק ההסדרים'}</h1>
          <p className="lede">ההחלטה היום: מה חוסם, מי צריך לפעול, ואיפה אנחנו מול המועד. כל מספר נלחץ ומוביל לפריטים שמאחוריו.</p>
          <ol className="track" aria-label="אבני דרך">
            <li className="now" style={{ insetInlineStart: 0 }}><span className="dot" aria-hidden /><b>היום</b></li>
            {milestones.map((d) => (
              <li key={d.label} style={{ insetInlineStart: `${(d.days / span) * 100}%` }}>
                <span className="dot" aria-hidden /><b>{d.label}</b><span>בעוד <span className="num">{d.days}</span> ימים · <span className="num">{fmtDate(d.date)}</span></span>
              </li>
            ))}
          </ol>
        </div>
        <form className="cockpit-side" role="search" onSubmit={(e) => { e.preventDefault(); location.hash = `#/archive?tab=search${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ''}`; }}>
          <label htmlFor="dash-archive-q">חיפוש בארכיון חוקי ההסדרים</label>
          <p className="small">חוקים, פרקים, החלטות ופסיקה מאז 1985. למשל: נמלים, ארנונה, "רשות מקרקעי ישראל".</p>
          <div className="searchbox">
            <input id="dash-archive-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="מה מחפשים?" />
            <button type="submit"><Icon name="search" />חיפוש</button>
          </div>
          {hideHero && <button type="button" className="ghost sm on-dark" onClick={() => { setHideHero(false); writeJSON(HERO_KEY, false); }}><Icon name="play" />סרטון הדרכה</button>}
        </form>
      </section>

      {/* Layer 1 — four numbers */}
      <div className="grid c4 kpis rise" style={{ marginBottom: 18 }}>
        <a className="card kpi accent-info" href="#/timeline">
          <span className="label"><Icon name="calendar" />{metric('days_to_tabling').name}</span>
          <span className="value">{m.days_to_tabling.value}<small>ימים</small></span>
          <span className="ctx">יעד: {KEY_DATES.tabling.label} · <span className="num">{fmtDate(KEY_DATES.tabling.date)}</span>{bench && <> · במחזור הקודם בנקודה זו: {bench.days_before_tabling} ימים (דמה)</>}</span>
        </a>
        <a className="card kpi accent-critical" href="#/items?sev=critical">
          <span className="label"><span className="sev-dot critical" aria-hidden />פריטים בחסימה <Term k="severity">קריטית</Term></span>
          <span className="value">{m.critical_items.value}<small>/ {units.length}</small></span>
          {delta('critical_items', 'down')}
          <Spark values={spark('critical_items')} />
          <span className="ctx">{bench && <>במחזור הקודם: {bench.critical} מתוך {bench.active} (דמה)</>}</span>
        </a>
        <a className="card kpi accent-done" href="#/mine">
          <span className="label"><Icon name="check" /><Term k="confirm">שיעור אשרור</Term> היום</span>
          <span className="value">{m.confirm_rate.value}<small>%</small></span>
          {delta('confirm_rate', 'up')}
          <Spark values={spark('confirm_rate')} />
          <span className="ctx">{m.confirm_rate.ids.length} מתוך {units.length} יחידות עבודה{bench && <> · במחזור הקודם: {bench.confirm_rate}% (דמה)</>}</span>
        </a>
        <a className="card kpi accent-late" href="#/drafting">
          <span className="label"><Icon name="pen" />{metric('pages_remaining').name}</span>
          <span className="value">{m.pages_remaining.value}<small>עמודים</small></span>
          {delta('pages_remaining', 'down')}
          <Spark values={spark('pages_remaining')} />
          <span className="ctx">{bench && <>במחזור הקודם: {bench.pages_remaining} (דמה)</>} · מגמה: היסטוריית דמה</span>
        </a>
      </div>

      {/* Quick start: where to go, and the tutorial for first-timers */}
      <div className={`grid ${hideHero ? '' : 'c2'} rise`} style={{ marginBottom: 6 }}>
        <section className="card" aria-labelledby="quick-h">
          <div className="card-h"><h2 id="quick-h">לאן ממשיכים</h2></div>
          <div className={`tiles ${hideHero ? 'wide' : ''}`}>
            <a className="tile" href="#/mine"><Icon name="inbox" /><b>העבודה שלי</b><span>מה מחכה לי לטיפול</span></a>
            <a className="tile" href="#/decisions"><Icon name="flag" /><b>החלטות ושלבים</b><span><span className="num">{decisionsOpen}</span> החלטות בחוברת</span></a>
            <a className="tile" href="#/cards"><Icon name="ruler" /><b>כרטיסי מדידה</b><span><span className="num">{cardsCount}</span> כרטיסים</span></a>
            <a className="tile" href="#/archive"><Icon name="book" /><b>ארכיון חוקי ההסדרים</b><span>מה עשינו בעבר, מאז 1985</span></a>
          </div>
        </section>
        {!hideHero && (
          <section className="card welcome" aria-labelledby="hero-h">
            <div className="card-h"><h2 id="hero-h">חדשים כאן? שתי דקות וחצי</h2>
              <button className="ghost sm" onClick={() => { setHideHero(true); writeJSON(HERO_KEY, true); }}>הסתרת הסרטון</button></div>
            <TutorialVideo onPlay={() => log('dashboard', 'video_play')} />
            <p className="small muted" style={{ margin: '10px 0 0' }}>Legislation 360 עוקבת אחרי כל פרק מההחלטה ועד הכנסת, מסמנת מה תקוע ואצל מי, ומוודאת שלכל חוק יש כרטיס מדידה. <a href="#/guide">למדריך המלא</a></p>
          </section>
        )}
      </div>

      {criticalShare > THRESHOLDS.criticalShareAlarm && (
        <p className="card flat small" role="note"><Icon name="info" size={16} /> {Math.round(criticalShare * 100)}% מהפריטים מסומנים כקריטיים — מעל סף ההתראה ({THRESHOLDS.criticalShareAlarm * 100}%).
          ייתכן שהספים דורשים כיול; הם מוגדרים בקובץ ההגדרות ואינם משתנים בלי אישור.</p>
      )}

      {/* Layer 2 — what requires a decision today */}
      <div className="grid c2">
        <Card id="decide" title="דורש החלטה היום" sub={`${critical.length} קריטיים · ${warnings.length} אזהרות · מוצגים ${decideToday.length}: קודם קריטיים, ואחריהם הוותיקים ביותר`}>
          {decideToday.length === 0 ? <Empty title="אין חריגים פתוחים">כל הפריטים מתקדמים בלי חסם קריטי או אזהרה.</Empty> : (
            <ul className="list">
              {decideToday.map((h, i) => (
                <li key={i}>
                  <SeverityTag s={h.severity} />
                  <div className="grow">
                    <ItemLink id={h.item_id} title={item(h.item_id)?.title ?? h.item_id} anchor={h.anchor} />
                    <div className="meta">{EXCEPTION_LABELS[h.kind]}{h.detail ? ` · ${h.detail}` : ''}</div>
                    <div className="meta"><b>לפעולה:</b> {EXCEPTION_ACTION[h.kind]} · אחראי: {person(h.owner_id)?.name ?? 'לא שויך'} · מאז <span className="num">{fmtDate(h.since)}</span> (<span className="num">{daysBetween(h.since, today)}</span> ימים)</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {critical.length > decideToday.length && <a href="#/items?sev=critical">כל {critical.length} החריגים הקריטיים</a>}
        </Card>
        <Card id="brief" title="תדריך הבוקר" sub="מחושב מהנתונים, בלי בינה מלאכותית · אפשר לקבל אותו גם כמייל (בפיילוט)">
          <ul className="brief">{brief.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          <a href="#/admin?tab=mail">תצוגה מקדימה של המייל</a>
        </Card>
      </div>

      {/* Layer 3 — context */}
      <h2 className="sr-only">הקשר ומגמות</h2>
      <div className="grid c2">
        <Card title="משפך הפריטים לפי שלב" sub="יחידות עבודה פעילות; פרק מפוצל נספר דרך הסימנים שלו">
          <HBars rows={funnel.map((f) => ({ ...f, href: '#/items' }))} max={units.length} />
        </Card>
        <Card title="עמודים שנותרו להבניה" sub={<>לאורך זמן · <b>היסטוריית דמה</b> עד אתמול, הנתון של היום אמיתי</>}>
          <LineChart title="עמודים שנותרו לאורך זמן" x={pagesHist.map((s) => fmtDate(s.date).slice(0, 5))} unit="עמודים"
            series={[{ label: 'עמודים שנותרו', color: 'var(--ink)', values: pagesHist.map((s) => s.values.pages_remaining), dots: false }]}
            markX={{ index: pagesHist.length - 1, label: 'היום' }} height={220} />
        </Card>
        <Card title="ריכוז אצל גורמים מאשרים" sub="פריטים שגורם מאשר מתנגד בהם או לא הגיב">
          {blockRows.length ? <HBars rows={blockRows} /> : <Empty title="אין חסימות של גורמים מאשרים" />}
        </Card>
        <Card title="חריגים לפי סוג" sub="לחיצה מסננת את רשימת הפריטים">
          <HBars rows={kindRows} />
        </Card>
        {canSeeWorkload(me.role) && (
          <Card title="עומס רפרנטים" sub="פריטים בהובלה וחריגים קריטיים אצל כל רפרנט · גלוי למתכללים ולהנהלה בלבד">
            <HBars rows={loadRows} />
          </Card>
        )}
        <Card title="מדידה" sub="שערי מדידה ונקודות מדידה קרובות">
          <dl className="kv">
            <dt><Term k="gate1">שער 1 אושר</Term></dt><dd><Num>{m.gate1_rate.display}</Num> ({m.gate1_rate.value}%)</dd>
            <dt><Term k="gate2">שער 2 אושר</Term></dt><dd><Num>{m.gate2_rate.display}</Num> ({m.gate2_rate.value}%)</dd>
            <dt>חוקים בתוקף במדידה</dt><dd><Num>{m.in_force.value}</Num> · <a href="#/in-force">לאבחנה</a></dd>
            <dt>נקודת מדידה קרובה</dt><dd>בעוד <Num>{m.next_measurement.value}</Num> ימים</dd>
          </dl>
        </Card>
      </div>
    </div>
  );
}

/** A small trend line under a KPI. Decorative: the number and the delta above it carry the meaning. */
function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 160, h = 28, min = Math.min(...values), max = Math.max(...values), r = max - min || 1;
  const pts = values.map((v, i) => `${((values.length - 1 - i) / (values.length - 1)) * w},${h - 2 - ((v - min) / r) * (h - 4)}`).join(' ');
  return <svg className="spark" viewBox={`0 0 ${w} ${h}`} width="100%" height={h} aria-hidden="true" preserveAspectRatio="none"><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" /></svg>;
}
