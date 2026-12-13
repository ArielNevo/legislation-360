// Past Arrangements Laws: a separate area with four tabs. Public information only, each line with its source.
// Built like the CDO portals (judges' ombudsman, land registry): search that forgives Hebrew prefixes,
// an extractive summary above the results (no generated text), topic insights computed from the data, and a timeline.
import { useMemo, useState } from 'react';
import data from '../../archive/arrangements.json';
import { ARCHIVE_TOPICS, CHAPTER_STATUS_TEXT, type ArchiveTopic } from '../../config/archive';
import { byYear, decisionsOnTopic, lawYear, norm, searchChapters, searchLaws, summarize, topicInsight, topicRanking, type Archive as A, type ArchiveChapter } from '../../core/archive';
import { Bar, Card, Empty, Field, Icon, PageHead, Tabs } from '../kit';
import { useStore, useTables } from '../store';
import { hashParams } from './Items';

const archive = data as unknown as A;
type Tab = 'laws' | 'topics' | 'search' | 'history';

const Src = ({ url, children = 'מקור' }: { url?: string; children?: string }) =>
  url ? <a className="small" href={url} target="_blank" rel="noreferrer noopener">{children}<span className="sr-only"> (נפתח בחלון חדש)</span></a> : null;

function ChapterLine({ c, showLaw = true }: { c: ArchiveChapter; showLaw?: boolean }) {
  const law = archive.laws.find((l) => l.id === c.law_id);
  return (
    <li>
      <div className="grow">
        <b>{c.title}</b>
        <div className="small">{c.summary}</div>
        <div className="meta">{showLaw && law && <>{law.short_title} · </>}{c.topic}{c.ministry && <> · {c.ministry}</>}{c.status && c.status !== 'נחקק' && <> · {CHAPTER_STATUS_TEXT[c.status] ?? c.status}</>} {c.source_url && <>· <Src url={c.source_url} /></>}</div>
      </div>
    </li>
  );
}

export default function Archive() {
  const p = hashParams();
  const [tab, setTab] = useState<Tab>((p.get('tab') as Tab) ?? 'laws');
  const laws = byYear(archive.laws).reverse();
  return (
    <>
      <PageHead eyebrow="מאגר ידע" title="חוקי ההסדרים לאורך השנים"
        lede={<>{archive.laws.length} חוקים ו-{archive.chapters.length} פרקים ממקורות פומביים. כל שורה מקושרת למקור שלה. הנוסח המחייב הוא החוק כפי שפורסם ברשומות.</>} />
      <Tabs label="מדורי המאגר" value={tab} onChange={(t) => { setTab(t); history.replaceState(null, '', `#/archive?tab=${t}`); }}
        tabs={[['laws', 'החוקים'], ['topics', 'נושאים ותובנות'], ['search', 'חיפוש'], ['history', 'ציר זמן ומחקרים']]} />
      {tab === 'laws' && <Laws laws={laws} />}
      {tab === 'topics' && <Topics initial={(p.get('topic') as ArchiveTopic) ?? undefined} />}
      {tab === 'search' && <Search />}
      {tab === 'history' && <History />}
      <p className="small muted" style={{ marginTop: 16 }}>איך נאסף המאגר: מתוצאות חיפוש ברשת בפרסומים פומביים (ויקיפדיה, ויקיטקסט, המכון הישראלי לדמוקרטיה, מרכז המחקר והמידע של הכנסת, כלי תקשורת), עודכן ב-{archive.generated.split('-').reverse().join('.')}. בשלב הזה דפי המקור עצמם לא נפתחו ונבדקו, ולכן כל שורה מקושרת למקור שלה ופריטים שיש בהם ספק מסומנים "לא אומת". המאגר אינו רשמי ואינו מלא; לפני שימוש רשמי יש לאמת מול ספר החוקים ורשומות.</p>
    </>
  );
}

function Laws({ laws }: { laws: A['laws'] }) {
  const [open, setOpen] = useState<string | null>(laws[0]?.id ?? null);
  return (
    <div className="grid" style={{ gap: 12 }}>
      {laws.map((l) => {
        const chs = archive.chapters.filter((c) => c.law_id === l.id);
        const isOpen = open === l.id;
        return (
          <section key={l.id} className="card" aria-labelledby={`law-${l.id}`}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
              <h2 id={`law-${l.id}`} style={{ margin: 0, fontSize: 20 }}>{l.short_title}</h2>
              <span className="muted small">{[l.enacted && `נחקק ${l.enacted.split('-').reverse().join('.')}`, l.government].filter(Boolean).join(' · ')}</span>
              <span className="spacer" style={{ flex: 1 }} />
              <button className="ghost sm" aria-expanded={isOpen} aria-controls={`law-body-${l.id}`} onClick={() => setOpen(isOpen ? null : l.id)}>{isOpen ? 'הסתרה' : `פרטים${chs.length ? ` ו-${chs.length} פרקים` : ''}`}</button>
            </div>
            <p className="small muted" style={{ margin: '4px 0 0' }}>{l.official_title}</p>
            {(l.verified === false || l.note) && <p className="small" style={{ margin: '4px 0 0' }}>{l.verified === false && <span className="badge tone-late" style={{ marginInlineEnd: 6 }}>לא אומת</span>}{l.note}</p>}
            {isOpen && (
              <div id={`law-body-${l.id}`} style={{ marginTop: 12 }}>
                {l.size && (l.size.sections || l.size.pages || l.size.chapters) && (
                  <p className="small"><b>היקף:</b> {[l.size.chapters && `${l.size.chapters} פרקים`, l.size.sections && `${l.size.sections} סעיפים`, l.size.pages && `${l.size.pages} עמודים`].filter(Boolean).join(' · ')}{l.size.note && <span className="muted"> ({l.size.note})</span>}</p>
                )}
                {l.highlights.length > 0 && <ul className="small" style={{ marginTop: 6 }}>{l.highlights.map((h, i) => <li key={i}>{h}</li>)}</ul>}
                {l.split_out && <p className="small"><b>מה פוצל או הוסר:</b> {l.split_out}</p>}
                {chs.length > 0 && <><h3 style={{ fontSize: 16, marginBottom: 4 }}>פרקים</h3><ul className="list">{chs.map((c, i) => <ChapterLine key={i} c={c} showLaw={false} />)}</ul></>}
                <p className="small">מקורות: {l.sources.map((s, i) => <span key={i}>{i > 0 && ' · '}<Src url={s.url}>{s.title}</Src></span>)}</p>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Topics({ initial }: { initial?: ArchiveTopic }) {
  const ranking = topicRanking(archive);
  const [topic, setTopic] = useState<ArchiveTopic>(initial && ARCHIVE_TOPICS.includes(initial) ? initial : ranking[0]?.topic ?? ARCHIVE_TOPICS[0]);
  const t = useTables();
  const ins = useMemo(() => topicInsight(archive, topic), [topic]);
  const current = decisionsOnTopic(t.decisions.filter((d) => !d.deleted_at), topic);
  const max = Math.max(1, ...ins.perLaw.map((x) => x.n));
  return (
    <>
      <div className="chips" role="radiogroup" aria-label="נושא" style={{ marginBottom: 16 }}>
        {ranking.map((r) => <button key={r.topic} className="chip" role="radio" aria-checked={topic === r.topic} onClick={() => setTopic(r.topic)}>{r.topic} <span className="num">({r.chapters})</span></button>)}
      </div>
      <div className="grid c4" style={{ marginBottom: 16 }}>
        <div className="card kpi"><span className="label">פרקים בנושא</span><span className="value">{ins.chapters.length}</span><span className="ctx">{ins.share}% מכל הפרקים במאגר</span></div>
        <div className="card kpi"><span className="label">חוקים שבהם נמצאו פרקים בנושא</span><span className="value">{ins.lawsWith}</span><span className="ctx">מתוך {ins.lawsAll} חוקים במאגר</span></div>
        <div className="card kpi"><span className="label">טווח השנים שנמצא</span><span className="value" style={{ fontSize: 30 }}>{ins.first ? <><span className="num">{lawYear(ins.first)}</span>–<span className="num">{lawYear(ins.last!)}</span></> : '—'}</span></div>
        <div className="card kpi"><span className="label">פוצלו או הוסרו</span><span className="value">{ins.split}</span><span className="ctx">פרקים בנושא שלא נחקקו בחוק עצמו</span></div>
      </div>
      <div className="grid c2">
        <Card title="לאורך השנים" sub="חוקי ההסדרים שבהם נמצאו פרקים בנושא. במאגר יש פרקים בעיקר מהחוקים האחרונים, ולכן היעדר שנה אינו אומר שהנושא לא נכלל בה.">
          <div className="tablewrap" tabIndex={0} role="region" aria-label="פרקים לפי חוק">
            <table className="t"><thead><tr><th scope="col">חוק</th><th scope="col">פרקים</th><th scope="col"><span className="sr-only">תרשים</span></th></tr></thead>
              <tbody>{ins.perLaw.filter((x) => x.n > 0).map(({ law, n }) => <tr key={law.id}><td>{law.budget_years}</td><td className="num">{n}</td><td style={{ width: '45%' }}><Bar value={n} max={max} label={`${n} פרקים ב-${law.budget_years}`} /></td></tr>)}</tbody></table>
          </div>
        </Card>
        <Card title="בחוברת הנוכחית" sub="החלטות בחוברת 2027–2028 (נתוני דמה) שהכותרת שלהן נוגעת בנושא">
          {current.length === 0 ? <p className="small muted">אין כרגע החלטות בחוברת שנוגעות בנושא.</p> : (
            <ul className="list">{current.map((d) => <li key={d.id}><div className="grow"><a href={`#/decision/${d.id}`}><span className="num">{d.number}</span> · {d.title}</a></div></li>)}</ul>
          )}
          {ins.ministries.length > 0 && <><h3 style={{ fontSize: 16, marginBottom: 4 }}>משרדים מובילים בנושא בעבר</h3><p className="small">{ins.ministries.slice(0, 5).map(([m, n]) => `${m} (${n})`).join(' · ')}</p></>}
        </Card>
      </div>
      {(ins.facts.length > 0 || ins.studies.length > 0) && (
        <Card title="מה ידוע מהמחקר" sub="ממצאים ממחקרים ומקורות שמזכירים את הנושא">
          <ul className="list">
            {ins.facts.map((f, i) => <li key={`f${i}`}><Icon name="sparkle" /><div className="grow small">{f.text} <Src url={f.source_url} /></div></li>)}
            {ins.studies.map((s, i) => <li key={`s${i}`}><Icon name="book" /><div className="grow small"><b>{s.title}</b> ({s.org}{s.year ? <>, <span className="num">{s.year}</span></> : null}) — {s.findings[0]} <Src url={s.url} /></div></li>)}
          </ul>
        </Card>
      )}
      <Card title={`כל הפרקים בנושא ${topic}`}>
        {ins.chapters.length === 0 ? <Empty title="אין פרקים בנושא הזה במאגר" /> : <ul className="list">{[...ins.chapters].sort((a, b) => lawYear(archive.laws.find((l) => l.id === b.law_id)!) - lawYear(archive.laws.find((l) => l.id === a.law_id)!)).map((c, i) => <ChapterLine key={i} c={c} />)}</ul>}
      </Card>
    </>
  );
}

const EXAMPLES = ['נמלים', 'ארנונה', 'דיור', 'בנקים', '"רשויות מקומיות"'];

function Search() {
  const [q, setQ] = useState(hashParams().get('q') ?? '');
  const [topic, setTopic] = useState('');
  const years = byYear(archive.laws).map(lawYear);
  const [from, setFrom] = useState(years[0] ?? 0);
  const [to, setTo] = useState(years.at(-1) ?? 0);
  const { log } = useStore();
  const hits = useMemo(() => (q.trim().length >= 2 || topic ? searchChapters(archive, q, { topic: topic || undefined, from, to }) : []), [q, topic, from, to]);
  const sum = summarize(hits);
  const lawHits = useMemo(() => (q.trim().length >= 2 && !topic ? searchLaws(archive, q, { from, to }) : []), [q, topic, from, to]);
  return (
    <>
      <form className="card" role="search" onSubmit={(e) => { e.preventDefault(); log('archive', 'filter', q); }} style={{ marginBottom: 16 }}>
        <div className="grid c2" style={{ alignItems: 'end' }}>
          <Field label="מה מחפשים?" hint="אפשר לכתוב מילה, צירוף במירכאות או כמה מילים. החיפוש מוצא גם צורות עם ה׳, ו׳, ב׳, ל׳ בתחילת המילה.">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="למשל: רפורמה בנמלים" />
          </Field>
          <div className="grid c2">
            <Field label="נושא"><select value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">כל הנושאים</option>{ARCHIVE_TOPICS.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="שנים"><span style={{ display: 'flex', gap: 6 }}>
              <select aria-label="משנה" value={from} onChange={(e) => setFrom(Number(e.target.value))}>{[...new Set(years)].map((y) => <option key={y}>{y}</option>)}</select>
              <select aria-label="עד שנה" value={to} onChange={(e) => setTo(Number(e.target.value))}>{[...new Set(years)].map((y) => <option key={y}>{y}</option>)}</select>
            </span></Field>
          </div>
        </div>
        {!q && !topic && <p className="small" style={{ marginTop: 8 }}>דוגמאות: {EXAMPLES.map((x, i) => <span key={x}>{i > 0 && ' · '}<button type="button" className="quiet sm" onClick={() => setQ(x)}>{x}</button></span>)}</p>}
      </form>
      {(q.trim().length >= 2 || topic) && (hits.length === 0 && lawHits.length === 0 ? <div className="card"><Empty title="לא נמצאו פרקים">נסו מילה אחרת, או הרחיבו את טווח השנים.</Empty></div> : (
        <>
          <div className="card" role="status" style={{ marginBottom: 12 }}>
            <b>בקצרה:</b> {sum.chapters} פרקים ב-{sum.laws} חוקי הסדרים{sum.first && <>, בין <span className="num">{sum.first}</span> ל-<span className="num">{sum.last}</span></>}{lawHits.length > 0 && <>, ועוד אזכורים בעיקרי {lawHits.length} חוקים</>}.
            {sum.topics.length > 0 && <> הנושאים הבולטים: {sum.topics.slice(0, 3).map(([t, n]) => `${t} (${n})`).join(', ')}.</>}
          </div>
          {lawHits.length > 0 && <Card title="בעיקרי החוקים">
            <ul className="list">{lawHits.slice(0, 12).map((l) => <li key={l.id}><div className="grow"><b>{l.short_title}</b><div className="small">{l.highlights.filter((h) => q.trim().split(/\s+/).some((w) => norm(h).includes(norm(w).slice(0, 3)))).slice(0, 3).join(' · ') || l.highlights.slice(0, 2).join(' · ')}</div><div className="meta">{l.sources[0] && <Src url={l.sources[0].url}>{l.sources[0].title}</Src>}</div></div></li>)}</ul>
          </Card>}
          {hits.length > 0 && <div className="card"><ul className="list">{hits.slice(0, 60).map((h, i) => <ChapterLine key={i} c={h.chapter} />)}</ul>{hits.length > 60 && <p className="small muted">מוצגות 60 התוצאות הראשונות. צמצמו את החיפוש כדי לראות את השאר.</p>}</div>}
        </>
      ))}
    </>
  );
}

function History() {
  const events = [...archive.timeline].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <div className="grid c2">
      <Card title="ציר זמן">
        <ol className="list">{events.map((e, i) => <li key={i}><span className="num" style={{ minWidth: 48, fontWeight: 700 }}>{e.date.slice(0, 4)}</span><div className="grow small">{e.event} <Src url={e.source_url} /></div></li>)}</ol>
      </Card>
      <div className="grid" style={{ gap: 16, alignContent: 'start' }}>
        <Card title="הידעת?">
          <ul className="list">{archive.facts.map((f, i) => <li key={i}><Icon name="sparkle" /><div className="grow small">{f.text}{f.verified === false && <span className="badge tone-late" style={{ marginInlineStart: 6 }}>לא אומת</span>} <Src url={f.source_url} /></div></li>)}</ul>
        </Card>
        <Card title="מחקרים ודוחות">
          <ul className="list">{archive.studies.map((s, i) => (
            <li key={i}><div className="grow"><a href={s.url} target="_blank" rel="noreferrer noopener"><b>{s.title}</b><span className="sr-only"> (נפתח בחלון חדש)</span></a><div className="meta">{s.org}{s.year ? <> · <span className="num">{s.year}</span></> : s.year_note ? <> · {s.year_note}</> : null}</div>
              <ul className="small" style={{ margin: '4px 0 0' }}>{s.findings.map((f, j) => <li key={j}>{f}</li>)}</ul></div></li>
          ))}</ul>
        </Card>
      </div>
    </div>
  );
}
