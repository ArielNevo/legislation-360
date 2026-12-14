// The historical Arrangements-Law archive: search everything collected about past Arrangements Laws — laws, bills and
// chapters, splits and unions, amended laws, committee items, government decisions, documents and rulings.
// Built the way the CDO portals were built ("שאלו את הנציבות", "שאלו את הטאבו"): official open data as the base layer,
// a lexical engine that understands Hebrew forms and search operators, an extractive summary (no generated text),
// facets, computed "did you know" lines, and a sources-and-quality page. Public information only, every item linked.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import curatedJson from '../../archive/curated.json';
import researchJson from '../../archive/arrangements.json';
import { ARCHIVE_EXAMPLES, ARCHIVE_TOPICS, BILL_BUCKET, CHAPTER_STATUS_TEXT, DOC_KIND, SOURCE_STATUS, TIER_TONE, type ArchiveTopic, type BillBucket, type DocKind } from '../../config/archive';
import { amendedRanking, buildCorpus, classRanking, cycleLabel, cycles, didYouKnow, idLookup, KNESSET_BILL_URL, KNESSET_LAW_URL, lawIndex, quoteSentences, summarizeHits, type ADoc, type Curated, type KBill, type Knesset, type Research } from '../../core/arrangements';
import { decisionsOnTopic, lawYear, topicInsight, topicRanking, type Archive as A } from '../../core/archive';
import { Engine, hlRegex } from '../../core/searchEngine';
import { Bar, Card, Empty, Field, Icon, PageHead, Tabs } from '../kit';
import { useStore, useTables } from '../store';
import { hashParams } from './Items';

const curated = curatedJson as unknown as Curated;
const research = researchJson as unknown as Research;
type Tab = 'search' | 'cycles' | 'amended' | 'topics' | 'docs' | 'history' | 'sources';
const TABS: [Tab, string][] = [['search', 'חיפוש'], ['cycles', 'חוקים לפי שנים'], ['amended', 'חוקים שתוקנו'], ['topics', 'נושאים ותובנות'], ['docs', 'החלטות, מסמכים ופסיקה'], ['history', 'ציר זמן ונתונים'], ['sources', 'מקורות ואיכות']];

// The Knesset layer is ~1.2 MB of JSON: load it once, on first visit, in its own chunk.
let knessetP: Promise<Knesset> | null = null;
const loadKnesset = () => (knessetP ??= import('../../archive/knesset.json').then((m) => m.default as unknown as Knesset));
type Ctx = { k: Knesset; corpus: ADoc[]; engine: Engine<ADoc> };
let ctxCache: Ctx | null = null;

const fmt = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('.') : '');
const Src = ({ url, children = 'מקור' }: { url?: string; children?: ReactNode }) =>
  url ? <a className="small" href={url} target="_blank" rel="noreferrer noopener">{children}<span className="sr-only"> (נפתח בחלון חדש)</span></a> : null;
const TierBadge = ({ tier, verified }: { tier: string; verified?: boolean }) => (
  <span className={`badge ${TIER_TONE[tier] ?? 'tone-idle'}`} title={curated.tiers[tier as keyof Curated['tiers']]}>{tier === 'A2' && verified ? 'נתוני הכנסת' : `מקור ${tier}`}{verified === false && tier !== 'C1' ? ' · לא אומת' : ''}</span>
);
const KindBadge = ({ kind }: { kind: DocKind }) => <span className="badge tone-idle">{DOC_KIND[kind].label}</span>;

/** Text with the matched words marked. */
function Marked({ text, re }: { text: string; re: RegExp | null }) {
  if (!re || !text) return <>{text}</>;
  const parts = text.split(re);
  return <>{parts.map((p, i) => (i % 2 === 1 ? <mark key={i}>{p}</mark> : p))}</>;
}
/** The first line of a field that contains a match, cut around it. */
function snippet(text: string, re: RegExp | null, len = 180) {
  if (!text) return '';
  if (!re) return text.length > len ? `${text.slice(0, len)}…` : text;
  re.lastIndex = 0;
  const m = re.exec(text); re.lastIndex = 0;
  if (!m) return '';
  const start = Math.max(0, m.index - 60);
  return `${start > 0 ? '…' : ''}${text.slice(start, start + len)}${start + len < text.length ? '…' : ''}`;
}

export default function Archive() {
  const p = hashParams();
  const [tab, setTab] = useState<Tab>((p.get('tab') as Tab) ?? 'search');
  const [ctx, setCtx] = useState<Ctx | null>(ctxCache);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (ctx) return;
    loadKnesset().then((k) => { const corpus = buildCorpus(k, curated, research); ctxCache = { k, corpus, engine: new Engine(corpus) }; setCtx(ctxCache); }).catch(() => setErr(true));
  }, [ctx]);
  // A link to another archive address while the archive is open changes only the hash: read it again.
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    const on = () => { if (!location.hash.startsWith('#/archive')) return; setTab((hashParams().get('tab') as Tab) ?? 'search'); setVisit((v) => v + 1); };
    addEventListener('hashchange', on); return () => removeEventListener('hashchange', on);
  }, []);
  const go = (t: Tab, extra = '') => { setTab(t); history.replaceState(null, '', `#/archive?tab=${t}${extra}`); if (extra) setVisit((v) => v + 1); };
  const n = ctx ? { laws: ctx.k.laws.filter((l) => l.core).length, bills: ctx.k.bills.length, amended: ctx.corpus.filter((d) => d.kind === 'amended').length, docs: ctx.k.bills.reduce((s, b) => s + b.docs.length, 0) } : null;
  return (
    <>
      <PageHead eyebrow="מאגר ידע" title="ארכיון חוקי ההסדרים"
        lede={n ? <>חיפוש בכל מה שנאסף על חוקי ההסדרים מאז 1985: {n.laws} חוקים, {n.bills.toLocaleString('he-IL')} הצעות ופרקים, {n.amended} חוקים שתוקנו בהם ו-{n.docs.toLocaleString('he-IL')} מסמכים, מנתוני הכנסת הפתוחים ומהמחקר. כל פריט מקושר למקור שלו.</> : 'טוען את נתוני הכנסת…'} />
      <Tabs label="מדורי הארכיון" value={tab} onChange={(t) => go(t)} tabs={TABS} />
      {err && <div className="card"><Empty title="נתוני הכנסת לא נטענו">אפשר לרענן את הדף ולנסות שוב.</Empty></div>}
      {!ctx && !err && <div className="card" role="status"><p className="muted">טוען את נתוני הכנסת…</p></div>}
      {ctx && tab === 'search' && <Search key={visit} ctx={ctx} />}
      {ctx && tab === 'cycles' && <Cycles ctx={ctx} onSearch={(q) => go('search', `&q=${encodeURIComponent(q)}`)} />}
      {ctx && tab === 'amended' && <Amended ctx={ctx} />}
      {ctx && tab === 'topics' && <Topics key={visit} ctx={ctx} initial={(p.get('topic') as ArchiveTopic) ?? undefined} onSearch={(q) => go('search', `&q=${encodeURIComponent(q)}`)} />}
      {ctx && tab === 'docs' && <Docs ctx={ctx} />}
      {ctx && tab === 'history' && <History ctx={ctx} />}
      {ctx && tab === 'sources' && <Sources ctx={ctx} />}
      <p className="small muted" style={{ marginTop: 16 }}>הארכיון אינו רשמי. הנוסח המחייב הוא החוק כפי שפורסם ברשומות. נתוני הכנסת: <Src url="https://knesset.gov.il/OdataV4/ParliamentInfo">OData של הכנסת</Src>, דרך המאגר הפתוח <Src url="https://github.com/ZeAlenu/knesset-data">ZeAlenu/knesset-data</Src> (CC BY-SA 4.0){ctx && <>, תמונת מצב מ-{fmt(ctx.k.meta.snapshot)}</>}.</p>
    </>
  );
}

// ---------------------------------------------------------------- search

const PAGE = 30;
function Search({ ctx }: { ctx: Ctx }) {
  const p = hashParams();
  const [q, setQ] = useState(p.get('q') ?? '');
  const [kind, setKind] = useState<DocKind | ''>((p.get('kind') as DocKind) ?? '');
  const [bucket, setBucket] = useState<BillBucket | ''>('');
  const [from, setFrom] = useState(1985), [to, setTo] = useState(2027);
  const [titleOnly, setTitleOnly] = useState(false);
  const [sort, setSort] = useState<'score' | 'new' | 'old'>('score');
  const [shown, setShown] = useState(PAGE);
  const { log } = useStore();
  useEffect(() => { setShown(PAGE); const t = setTimeout(() => history.replaceState(null, '', `#/archive?tab=search${q ? `&q=${encodeURIComponent(q)}` : ''}`), 300); return () => clearTimeout(t); }, [q, kind, bucket, from, to, titleOnly, sort]);

  const res = useMemo(() => {
    if (q.trim().length < 2) return null;
    const opt = { field: titleOnly ? 'title' as const : 'all' as const };
    let r = ctx.engine.run(q, opt), fuzzy = false;
    if (!r.scores.size) { const r2 = ctx.engine.run(q, { ...opt, fuzzy: true }); if (r2.scores.size) { r = r2; fuzzy = true; } }
    const all = [...r.scores.entries()].map(([d, s]) => ({ doc: ctx.corpus[d], s })).filter(({ doc }) => !doc.year || (doc.year >= from && doc.year <= to));
    const kinds = new Map<DocKind, number>();
    for (const { doc } of all) kinds.set(doc.kind, (kinds.get(doc.kind) ?? 0) + 1);
    let list = all.filter(({ doc }) => (!kind || doc.kind === kind) && (!bucket || doc.bucket === bucket));
    list = sort === 'score' ? list.sort((a, b) => b.s - a.s) : list.sort((a, b) => ((sort === 'new' ? -1 : 1) * ((a.doc.year ?? 0) - (b.doc.year ?? 0))) || b.s - a.s);
    // A bare number is a Knesset id or a bill number: those items come first.
    const byId = idLookup(ctx.corpus, ctx.k, q).filter((d) => !kind || d.kind === kind);
    const docs = [...byId, ...list.map((x) => x.doc).filter((d) => !byId.includes(d))];
    for (const d of byId) if (!all.some((x) => x.doc === d)) kinds.set(d.kind, (kinds.get(d.kind) ?? 0) + 1);
    return { list: docs, byId: byId.length, kinds, hl: r.hl, fuzzy: fuzzy && !byId.length, suggest: byId.length ? null : ctx.engine.didYouMean(q) };
  }, [q, kind, bucket, from, to, titleOnly, sort, ctx]);
  const re = res ? hlRegex(res.hl) : null;
  const sum = res ? summarizeHits(res.list) : null;
  const quotes = useMemo(() => (res ? quoteSentences(res.list, re) : []), [res]); // eslint-disable-line react-hooks/exhaustive-deps
  const openResult = (i: number) => { if (i >= shown) setShown(i + 1); setTimeout(() => { const el = document.getElementById(`res-${i}`); el?.scrollIntoView({ block: 'center' }); el?.focus(); }, 0); };
  const years = Array.from({ length: 2027 - 1985 + 1 }, (_, i) => 1985 + i);

  return (
    <>
      <form className="card" role="search" onSubmit={(e) => { e.preventDefault(); log('archive', 'filter', q); }} style={{ marginBottom: 16 }}>
        <Field label="מה מחפשים?" hint="מילה, כמה מילים או צירוף במירכאות. החיפוש מוצא גם צורות עם ה׳, ו׳, ב׳, ל׳ בתחילת המילה ובסופה (נמל ← הנמלים).">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="למשל: רפורמה בנמלים, ארנונה, ביטוח לאומי" />
        </Field>
        {!q && <p className="small" style={{ margin: '8px 0 0' }}>דוגמאות: {ARCHIVE_EXAMPLES.map((x, i) => <span key={x}>{i > 0 && ' · '}<button type="button" className="quiet sm" onClick={() => setQ(x)}>{x}</button></span>)}</p>}
        <details className="small" style={{ marginTop: 8 }}>
          <summary>איך לחפש</summary>
          <ul style={{ margin: '6px 0 0' }}>
            <li><b>"…"</b> צירוף מדויק, למשל <span className="mono">"רשות מקרקעי ישראל"</span></li>
            <li><b>או</b> אחת מכמה מילים, למשל <span className="mono">רכבת או מטרו</span></li>
            <li><b>-מילה</b> בלי המילה, למשל <span className="mono">בנקאות -ערבויות</span></li>
            <li><b>מילה*</b> כל מילה שמתחילה כך; <b>=מילה</b> רק הצורה המדויקת; <b>כותרת:מילה</b> רק בכותרת</li>
          </ul>
        </details>
        <div className="grid c4" style={{ marginTop: 12, alignItems: 'end' }}>
          <Field label="שנים"><span style={{ display: 'flex', gap: 6 }}>
            <select aria-label="משנה" value={from} onChange={(e) => setFrom(Number(e.target.value))}>{years.map((y) => <option key={y}>{y}</option>)}</select>
            <select aria-label="עד שנה" value={to} onChange={(e) => setTo(Number(e.target.value))}>{years.map((y) => <option key={y}>{y}</option>)}</select>
          </span></Field>
          <Field label="סטטוס ההצעה (האחרון שנרשם)"><select value={bucket} onChange={(e) => setBucket(e.target.value as BillBucket | '')}><option value="">הכול</option>{Object.entries(BILL_BUCKET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="מיון"><select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="score">לפי התאמה</option><option value="new">מהחדש לישן</option><option value="old">מהישן לחדש</option></select></Field>
          <label className="check"><input type="checkbox" checked={titleOnly} onChange={(e) => setTitleOnly(e.target.checked)} /> רק בכותרות</label>
        </div>
      </form>

      {res && (
        <>
          <div className="chips" role="radiogroup" aria-label="סוג פריט" style={{ marginBottom: 12 }}>
            <button className="chip" role="radio" aria-checked={!kind} onClick={() => setKind('')}>הכול <span className="num">({[...res.kinds.values()].reduce((a, b) => a + b, 0)})</span></button>
            {(Object.keys(DOC_KIND) as DocKind[]).filter((k) => res.kinds.get(k)).map((k) => <button key={k} className="chip" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{DOC_KIND[k].plural} <span className="num">({res.kinds.get(k)})</span></button>)}
          </div>
          {(res.fuzzy || (res.suggest && res.list.length < 5)) && (
            <p className="small card" role="status" style={{ marginBottom: 12 }}>
              {res.fuzzy ? <>לא נמצאו התאמות מדויקות ל"{q}", ולכן מוצגות תוצאות עם סבילות לשגיאות הקלדה. </> : <>נמצאו מעט תוצאות. </>}
              {res.suggest && <>האם התכוונתם ל<button type="button" className="link-btn" onClick={() => setQ(res.suggest!)}>{res.suggest}</button>?</>}
            </p>
          )}
          {res.list.length === 0 ? <div className="card"><Empty title="לא נמצאו תוצאות">נסו מילה אחרת, הרחיבו את טווח השנים או בטלו את הסינון.</Empty></div> : (
            <>
              <div className="card" role="status" style={{ marginBottom: 12 }}>
                <b>בקצרה:</b> {sum!.total === 1 ? 'פריט אחד' : <><span className="num">{sum!.total}</span> פריטים</>}{sum!.first && <>, בין <span className="num">{sum!.first}</span> ל-<span className="num">{sum!.last}</span></>}
                {sum!.byKind.length > 1 && <>: {sum!.byKind.slice(0, 4).map(([k, v]) => `${v} ${DOC_KIND[k].plural}`).join(', ')}</>}.
                {sum!.cycles.length > 0 && <> המחזורים שחוזרים הכי הרבה: {sum!.cycles.map(([c, v]) => `${c} (${v})`).join(', ')}.</>}
                {sum!.committees.length > 0 && <> הוועדות המטפלות העיקריות: {sum!.committees.map(([c]) => c).join(' ו')}.</>}
              </div>
              {res.byId > 0 && <p className="small muted" style={{ margin: '0 0 8px' }}>{res.byId === 1 ? 'פריט אחד תואם' : `${res.byId} פריטים תואמים`} את המספר במאגר הכנסת (מזהה חוק, מזהה הצעה או מספר הצעה), והם מוצגים ראשונים.</p>}
              {quotes.length > 0 && (
                <section className="card extract" aria-labelledby="extract-h" style={{ marginBottom: 12 }}>
                  <h2 id="extract-h" className="small">המשפטים הקרובים ביותר לחיפוש</h2>
                  {quotes.map((c) => <p key={c.s}>"<Marked text={c.s} re={re} />"<button type="button" className="cite" onClick={() => openResult(c.i)} aria-label={`פתיחת תוצאה ${c.i + 1}: ${res.list[c.i].title}`} title={res.list[c.i].title}>{c.i + 1}</button></p>)}
                  <p className="small muted" style={{ margin: 0 }}>המשפטים מועתקים כלשונם מהפריטים, בלי ניסוח של מודל שפה. המספר מפנה לתוצאה ברשימה.{quotes.some((c) => res.list[c.i].tier !== 'A2') && ' חלק מהמשפטים לקוחים מתקציר מחקר, שאינו מקור רשמי, ולכן כדאי לפתוח את המקור.'}</p>
                </section>
              )}
              <ol className="list results" aria-label="תוצאות החיפוש">
                {res.list.slice(0, shown).map((d, i) => <Result key={d.id} d={d} n={i + 1} re={re} ctx={ctx} />)}
              </ol>
              {res.list.length > shown && <p style={{ textAlign: 'center' }}><button className="ghost" onClick={() => setShown(shown + PAGE)}>עוד {Math.min(PAGE, res.list.length - shown)} תוצאות (מתוך {res.list.length})</button></p>}
            </>
          )}
        </>
      )}
      {!res && <Intro ctx={ctx} onPick={setQ} />}
    </>
  );
}

function Intro({ ctx, onPick }: { ctx: Ctx; onPick: (q: string) => void }) {
  const top = useMemo(() => amendedRanking(ctx.k).slice(0, 8), [ctx]);
  const facts = useMemo(() => didYouKnow(ctx.k, curated).slice(0, 3), [ctx]);
  return (
    <div className="grid c2">
      <Card title="מה אפשר למצוא כאן" sub="כל פריט מקושר למקור שלו, ורוב הפריטים לדף שלהם במאגר החקיקה של הכנסת.">
        <ul className="list">
          <li><Icon name="book" /><div className="grow small"><b>תקדימים.</b> האם רפורמה דומה כבר הוצעה בחוק הסדרים קודם, ומה עלה בגורלה: התקבלה, מוזגה, פוצלה או נעצרה.</div></li>
          <li><Icon name="flag" /><div className="grow small"><b>פרקים ופיצולים.</b> כל פרק שיצא מחוק ההסדרים למסלול נפרד, עם הוועדה המטפלת, תאריכי הדיונים והמסמכים.</div></li>
          <li><Icon name="pen" /><div className="grow small"><b>חוקים שתוקנו.</b> כמה פעמים חוק מסוים תוקן דרך חוקי ההסדרים, ובאילו שנים.</div></li>
          <li><Icon name="sparkle" /><div className="grow small"><b>החלטות, מסמכים ופסיקה.</b> החלטות ממשלה, תוכניות כלכליות, עמדות הייעוץ המשפטי לכנסת ופסקי הדין המרכזיים.</div></li>
        </ul>
      </Card>
      <Card title="החוקים שתוקנו הכי הרבה פעמים" sub="לחיצה מחפשת את החוק בארכיון">
        <ul className="list">{top.map((a) => { const short = a.law.name.replace(/,\s*ה?תש.*$/, ''); return <li key={a.law.id}><div className="grow small"><button type="button" className="link-btn" onClick={() => onPick(`"${short.replace(/["״]/g, '').slice(0, 40)}"`)}>{short}</button></div><span className="num small">{a.bills}</span></li>; })}</ul>
      </Card>
      <Card title="הידעת?" className="span2">
        <ul className="list">{facts.map((f, i) => <li key={i}><Icon name="sparkle" /><div className="grow small">{f}</div></li>)}</ul>
      </Card>
    </div>
  );
}

function Result({ d, n, re, ctx }: { d: ADoc; n: number; re: RegExp | null; ctx: Ctx }) {
  const [open, setOpen] = useState(false);
  const { notify } = useStore();
  const copy = (text: string, done: string) => navigator.clipboard?.writeText(text).then(() => notify(done), () => notify('ההעתקה לא הצליחה', { err: true }));
  const citation = `${d.title}${d.cycle ? ` (${d.cycle})` : d.year ? ` (${d.year})` : ''}. ${DOC_KIND[d.kind].label}, ${d.tier === 'A2' ? 'מאגר החקיקה של הכנסת' : `מקור ${d.tier}`}${d.url ? `. ${d.url}` : ''}`;
  const sn = snippet(d.head, re) || snippet(d.body, re);
  const hasDetail = d.kind === 'law' || d.kind === 'bill' || d.kind === 'private' || d.kind === 'amended';
  return (
    <li className="result" id={`res-${n - 1}`} tabIndex={-1}>
      <span className="rnum num" aria-hidden="true">{n}</span>
      <div className="grow">
        <div className="meta" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <KindBadge kind={d.kind} /><TierBadge tier={d.tier} verified={d.verified} />
          {d.cycle && <span>{d.cycle}</span>}{!d.cycle && d.year && <span className="num">{d.year}</span>}
          {d.status && <span>· {d.status}</span>}
        </div>
        <b className="rtitle"><Marked text={d.title} re={re} /></b>
        {sn && sn !== d.title && <div className="small muted"><Marked text={sn} re={re} /></div>}
        <div className="meta">
          {d.url && <Src url={d.url}>{d.kind === 'law' || d.kind === 'bill' || d.kind === 'private' || d.kind === 'amended' ? 'הדף במאגר החקיקה של הכנסת' : 'מקור'}</Src>}
          {hasDetail && <> · <button type="button" className="link-btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'הסתרת הפרטים' : 'פרטים'}</button></>}
          {' · '}<button type="button" className="link-btn" onClick={() => copy(citation, 'הציטוט הועתק')}>העתקת ציטוט</button>
          {d.url && <>{' · '}<button type="button" className="link-btn" onClick={() => copy(d.url!, 'הקישור הועתק')}>העתקת קישור</button></>}
        </div>
        {open && <Detail d={d} ctx={ctx} />}
      </div>
    </li>
  );
}

function Detail({ d, ctx }: { d: ADoc; ctx: Ctx }) {
  const L = useMemo(() => lawIndex(ctx.k), [ctx]);
  const billById = useMemo(() => new Map(ctx.k.bills.map((b) => [b.id, b])), [ctx]);
  if (d.kind === 'amended') {
    const bills = ctx.k.bills.filter((b) => b.amends.some(([id]) => id === d.ref));
    return <div className="detail"><p className="small"><b>{bills.length} הצעות מהמשפחה תיקנו את החוק:</b></p><ul className="small">{bills.sort((a, b) => (b.cycle?.[0] ?? 0) - (a.cycle?.[0] ?? 0)).slice(0, 25).map((b) => <li key={b.id}>{cycleLabel(b.cycle) && <span className="num">{cycleLabel(b.cycle)}</span>} {b.chapterTitle ?? b.name} <Src url={KNESSET_BILL_URL(b.id)} /></li>)}</ul></div>;
  }
  if (d.kind === 'law') {
    const law = L.get(d.ref as number)!; const bill = law.bill ? billById.get(law.bill) : undefined;
    const parts = bill ? ctx.k.bills.filter((b) => b.parent === bill.id) : [];
    return (
      <div className="detail small">
        <p><b>פורסם:</b> {fmt(law.pub)}{law.latest && law.latest !== law.pub && <> · עדכון אחרון ברשומות: {fmt(law.latest)}</>} · {law.valid}</p>
        {law.classes.length > 0 && <p><b>סיווג הכנסת:</b> {law.classes.join(' · ')}</p>}
        {bill && <BillFacts b={bill} L={L} billById={billById} />}
        {parts.length > 0 && <><p><b>{parts.length} הצעות פוצלו מהצעת החוק:</b></p><ul>{parts.slice(0, 30).map((b) => <li key={b.id}>{b.chapterTitle ?? b.name} — <span className="muted">{b.status}</span> <Src url={KNESSET_BILL_URL(b.id)} /></li>)}</ul></>}
      </div>
    );
  }
  const b = billById.get(d.ref as number);
  return b ? <div className="detail small"><BillFacts b={b} L={L} billById={billById} /></div> : null;
}

function BillFacts({ b, L, billById }: { b: KBill; L: Map<number, Knesset['laws'][number]>; billById: Map<number, KBill> }) {
  const parent = b.parent ? billById.get(b.parent) : undefined;
  const unions = b.unions.map((id) => billById.get(id)).filter(Boolean) as KBill[];
  return (
    <>
      {b.chapterTitle && <p className="muted">{b.name}</p>}
      <p><b>סטטוס אחרון שנרשם:</b> {b.status} {b.knesset && <span className="muted">· הכנסת ה-{b.knesset}</span>}{b.committee && <> · <b>ועדה:</b> {b.committee}</>}</p>
      {(b.gazette || b.first) && <p>{b.gazette && <><b>פרסום:</b> {b.gazette}{b.pub && ` (${fmt(b.pub)})`}</>}{b.first && <> · <b>קריאה ראשונה:</b> {b.first.replace(/ ,מיום.*$/, '')}</>}</p>}
      {(b.cmt.length > 0 || b.plenum.length > 0) && <p><b>דיונים:</b> {b.cmt.length > 0 && <>{b.cmt.length} ישיבות ועדה ({fmt(b.cmt[0])}{b.cmt.length > 1 && `–${fmt(b.cmt.at(-1))}`})</>}{b.plenum.length > 0 && <>{b.cmt.length > 0 && ' · '}{b.plenum.length} ישיבות מליאה</>}</p>}
      {parent && <p><b>פוצלה מתוך:</b> {parent.name} <Src url={KNESSET_BILL_URL(parent.id)} /></p>}
      {unions.length > 0 && <p><b>מוזגו אליה:</b> {unions.slice(0, 6).map((u) => u.name).join(' · ')}{unions.length > 6 && ` ועוד ${unions.length - 6}`}</p>}
      {b.law && L.get(b.law) && <p><b>נחקקה כ:</b> {L.get(b.law)!.name} <Src url={KNESSET_LAW_URL(b.law)} /></p>}
      {b.amends.length > 0 && <><p><b>תיקנה {b.amends.length} חוקים:</b></p><p className="muted">{b.amends.slice(0, 20).map(([id, t, direct]) => `${L.get(id)?.name.replace(/,\s*ה?תש.*$/, '') ?? id}${t === 'r' ? ' (ביטול)' : direct ? '' : ' (עקיף)'}`).join(' · ')}{b.amends.length > 20 && ` ועוד ${b.amends.length - 20}`}</p></>}
      {b.docs.length > 0 && <><p><b>מסמכים בכנסת:</b></p><ul>{b.docs.slice(0, 10).map(([g, url, app], i) => <li key={i}><Src url={url}>{g}{app ? ` (${app})` : ''}</Src></li>)}</ul>{b.docs.length > 10 && <p className="muted">ועוד {b.docs.length - 10} מסמכים בדף ההצעה בכנסת.</p>}</>}
    </>
  );
}

// ---------------------------------------------------------------- cycles

function Cycles({ ctx, onSearch }: { ctx: Ctx; onSearch: (q: string) => void }) {
  const rows = useMemo(() => cycles(ctx.k, curated), [ctx]);
  const [open, setOpen] = useState<string | null>(rows[0]?.label ?? null);
  return (
    <div className="grid" style={{ gap: 12 }}>
      <p className="small muted">חוקי ההסדרים לפי מחזורי התקציב, מהחדש לישן. מחזור שאין לו שנות תקציב בשם החוק מוצג לפי שנת הפרסום. הנושאים והיקפי העמודים מבוססים על מסמך המחקר.</p>
      {rows.map((c) => {
        const isOpen = open === c.label;
        const gov = c.bills.filter((b) => b.parent || b.chapter);
        return (
          <section key={c.label} className="card" aria-labelledby={`cy-${c.label}`}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
              <h2 id={`cy-${c.label}`} style={{ margin: 0, fontSize: 22 }} className="num">{c.label}</h2>
              <span className="muted small">{c.laws.length ? `${c.laws.length} ${c.laws.length === 1 ? 'חוק' : 'חוקים'}` : c.curated?.pending ? 'בתהליך' : 'לא נמצא חוק'}{c.bills.length > 0 && ` · ${c.bills.length} הצעות ממשלתיות ופרקים`}</span>
              <span style={{ flex: 1 }} />
              {(gov.length > 0 || c.curated?.chapters) && <button className="ghost sm" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.label)}>{isOpen ? 'הסתרה' : 'פרקים והצעות'}</button>}
            </div>
            <ul className="list" style={{ marginTop: 6 }}>
              {c.laws.map((l) => <li key={l.id}><div className="grow small"><b>{l.name}</b><div className="meta">פורסם {fmt(l.pub)}{l.companion && ' · חוק נלווה שנחקק עם התקציב'} · <Src url={KNESSET_LAW_URL(l.id)}>הדף בכנסת</Src></div></div></li>)}
            </ul>
            {c.curated?.note && <p className="small">{c.curated.note}</p>}
            {(c.curated?.topics.length ?? 0) > 0 && <div className="chips" style={{ marginTop: 6 }}>{c.curated!.topics.map((t) => <button key={t} className="chip" onClick={() => onSearch(t)}>{t}</button>)}</div>}
            {c.curated?.pages && (
              <div className="small" style={{ marginTop: 8, maxWidth: 520 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr 50px', gap: 8, alignItems: 'center' }}>
                  <span>עמודים בהצעות</span><Bar value={c.curated.pages.proposal} max={620} label={`${c.curated.pages.proposal} עמודים בהצעות`} /><span className="num">{c.curated.pages.proposal}</span>
                  <span>עמודים בחוק</span><Bar value={c.curated.pages.final} max={620} label={`${c.curated.pages.final} עמודים בחוק הסופי`} /><span className="num">{c.curated.pages.final}</span>
                </div>
              </div>
            )}
            {c.bills.length > 0 && <p className="small" style={{ marginTop: 6 }}>{Object.entries(c.buckets).filter(([, v]) => v).map(([k, v]) => `${BILL_BUCKET[k as BillBucket]}: ${v}`).join(' · ')} <span className="muted">(הסטטוס האחרון שנרשם בכנסת)</span></p>}
            {isOpen && (
              <div style={{ marginTop: 8 }}>
                {c.curated?.chapters && <><h3 style={{ fontSize: 16 }}>פרקים עיקריים (לפי מסמך המחקר)</h3><p className="small">{c.curated.chapters.join(' · ')}</p></>}
                {gov.length > 0 && <><h3 style={{ fontSize: 16 }}>פרקים והצעות שפוצלו ({gov.length})</h3>
                  <ul className="list">{gov.slice(0, 60).map((b) => <li key={b.id}><div className="grow small"><b>{b.chapterTitle ? `${b.chapter} – ${b.chapterTitle}` : b.name}</b><div className="meta">{b.status}{b.committee && ` · ${b.committee}`} · <Src url={KNESSET_BILL_URL(b.id)}>הדף בכנסת</Src></div></div></li>)}</ul>
                  {gov.length > 60 && <p className="small muted">מוצגות 60 הראשונות. בלשונית החיפוש אפשר לסנן לפי שנים.</p>}</>}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- amended laws

function Amended({ ctx }: { ctx: Ctx }) {
  const all = useMemo(() => amendedRanking(ctx.k), [ctx]);
  const classes = useMemo(() => classRanking(ctx.k), [ctx]);
  const [cls, setCls] = useState('');
  const [text, setText] = useState('');
  const rows = all.filter((a) => (!cls || a.law.classes.includes(cls)) && (!text || a.law.name.includes(text.trim())));
  const max = rows[0]?.bills ?? 1;
  return (
    <div className="grid c2" style={{ alignItems: 'start' }}>
      <Card title="החוקים שתוקנו דרך חוקי ההסדרים" sub="כמה הצעות מהמשפחה (כולל פרקים שפוצלו) תיקנו כל חוק, לפי טבלת הקשרים של הכנסת. תיקון של חוק הסדרים קודם אינו נספר כאן.">
        <div className="grid c2" style={{ marginBottom: 8 }}>
          <Field label="סינון לפי שם"><input value={text} onChange={(e) => setText(e.target.value)} placeholder="למשל: ביטוח" /></Field>
          <Field label="תחום (סיווג הכנסת)"><select value={cls} onChange={(e) => setCls(e.target.value)}><option value="">כל התחומים</option>{classes.map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
        </div>
        <div className="tablewrap" tabIndex={0} role="region" aria-label="חוקים שתוקנו">
          <table className="t"><thead><tr><th scope="col">חוק</th><th scope="col">הצעות</th><th scope="col">שנים</th><th scope="col"><span className="sr-only">תרשים</span></th></tr></thead>
            <tbody>{rows.slice(0, 80).map((a) => <tr key={a.law.id}><td><Src url={KNESSET_LAW_URL(a.law.id)}>{a.law.name.replace(/,\s*ה?תש.*$/, '')}</Src></td><td className="num">{a.bills}</td><td className="num">{a.first && (a.first === a.last ? a.first : `${a.first}–${a.last}`)}</td><td style={{ width: '25%' }}><Bar value={a.bills} max={max} label={`${a.bills} הצעות`} /></td></tr>)}</tbody></table>
        </div>
        {rows.length > 80 && <p className="small muted">מוצגים 80 מתוך {rows.length}. אפשר לצמצם לפי שם או תחום.</p>}
      </Card>
      <Card title="תחומים" sub="סיווגי הכנסת של החוקים שתוקנו, לפי מספר ההצעות שנגעו בהם. לחיצה מסננת את הטבלה.">
        <ul className="list">{classes.slice(0, 20).map((c) => <li key={c.name}><div className="grow small"><button type="button" className="link-btn" aria-pressed={cls === c.name} onClick={() => setCls(cls === c.name ? '' : c.name)}>{c.name}</button></div><span className="num small" style={{ minWidth: 36 }}>{c.bills}</span><div style={{ width: '40%' }}><Bar value={c.bills} max={classes[0].bills} label={`${c.bills} הצעות`} /></div></li>)}</ul>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- topics (research layer + Knesset classifications)

function Topics({ ctx, initial, onSearch }: { ctx: Ctx; initial?: ArchiveTopic; onSearch: (q: string) => void }) {
  const ra = research as unknown as A;
  const ranking = topicRanking(ra);
  const [topic, setTopic] = useState<ArchiveTopic>(initial && ARCHIVE_TOPICS.includes(initial) ? initial : ranking[0]?.topic ?? ARCHIVE_TOPICS[0]);
  const t = useTables();
  const ins = useMemo(() => topicInsight(ra, topic), [topic, ra]);
  const current = decisionsOnTopic(t.decisions.filter((d) => !d.deleted_at), topic);
  const classes = useMemo(() => classRanking(ctx.k).slice(0, 12), [ctx]);
  return (
    <>
      <div className="chips" role="radiogroup" aria-label="נושא" style={{ marginBottom: 16 }}>
        {ranking.map((r) => <button key={r.topic} className="chip" role="radio" aria-checked={topic === r.topic} onClick={() => setTopic(r.topic)}>{r.topic} <span className="num">({r.chapters})</span></button>)}
      </div>
      <div className="grid c2">
        <Card title={`${topic}: מה נמצא במחקר`} sub={`${ins.chapters.length} תקצירי פרקים ב-${ins.lawsWith} חוקים. התקצירים נאספו מתוצאות חיפוש ואינם רשימה מלאה.`}>
          {ins.chapters.length === 0 ? <Empty title="אין תקצירים בנושא" /> : <ul className="list">{[...ins.chapters].sort((a, b) => lawYear(ra.laws.find((l) => l.id === b.law_id)!) - lawYear(ra.laws.find((l) => l.id === a.law_id)!)).slice(0, 12).map((c, i) => (
            <li key={i}><div className="grow small"><b>{c.title}</b> — {c.summary}<div className="meta">{ra.laws.find((l) => l.id === c.law_id)?.short_title}{c.status && c.status !== 'נחקק' && ` · ${CHAPTER_STATUS_TEXT[c.status] ?? c.status}`} <Src url={c.source_url} /></div></div></li>))}</ul>}
          <p className="small"><button type="button" className="link-btn" onClick={() => onSearch(topic.split(' ')[0])}>חיפוש "{topic.split(' ')[0]}" בכל הארכיון</button></p>
        </Card>
        <div className="grid" style={{ gap: 16, alignContent: 'start' }}>
          <Card title="בחוברת הנוכחית" sub="החלטות בחוברת (נתוני דמה) שהכותרת שלהן נוגעת בנושא">
            {current.length === 0 ? <p className="small muted">אין כרגע החלטות בחוברת שנוגעות בנושא.</p> : <ul className="list">{current.map((d) => <li key={d.id}><div className="grow small"><a href={`#/decision/${d.id}`}><span className="num">{d.number}</span> · {d.title}</a></div></li>)}</ul>}
          </Card>
          <Card title="תחומים לפי נתוני הכנסת" sub="סיווג החוקים שתוקנו בחוקי ההסדרים. לחיצה מחפשת בארכיון.">
            <ul className="list">{classes.map((c) => <li key={c.name}><div className="grow small"><button type="button" className="link-btn" onClick={() => onSearch(c.name)}>{c.name}</button></div><span className="num small">{c.bills}</span></li>)}</ul>
          </Card>
        </div>
      </div>
      {(ins.facts.length > 0 || ins.studies.length > 0) && (
        <Card title="מה ידוע מהמחקר">
          <ul className="list">
            {ins.facts.map((f, i) => <li key={`f${i}`}><Icon name="sparkle" /><div className="grow small">{f.text} <Src url={f.source_url} /></div></li>)}
            {ins.studies.map((s, i) => <li key={`s${i}`}><Icon name="book" /><div className="grow small"><b>{s.title}</b> ({s.org}) — {s.findings[0]} <Src url={s.url} /></div></li>)}
          </ul>
        </Card>
      )}
    </>
  );
}

// ---------------------------------------------------------------- decisions, documents, rulings, committee items

function Docs({ ctx }: { ctx: Ctx }) {
  const [f, setF] = useState('');
  const disc = ctx.k.discussions.filter((d) => !f || d.name.includes(f.trim()) || (d.committee ?? '').includes(f.trim()));
  return (
    <div className="grid c2" style={{ alignItems: 'start' }}>
      <div className="grid" style={{ gap: 16 }}>
        <Card title="החלטות ממשלה" sub="מתוך מסמך המחקר. מספרי ההחלטות לא נבדקו מול מאגר ההחלטות.">
          <ul className="list">{curated.decisions.map((d) => <li key={d.id}><div className="grow small"><b>החלטה <span className="num">{d.number}</span> ({d.year}):</b> {d.title}<div className="meta">{d.topic} · <Src url="https://www.gov.il/he/departments/dynamiccollectors/gov_decisions">מאגר החלטות הממשלה</Src></div></div></li>)}</ul>
        </Card>
        <Card title="פסיקה">
          <ul className="list">{curated.cases.map((c) => <li key={c.id}><div className="grow small"><b>{c.number} – {c.name}</b><div>{c.summary}</div></div></li>)}</ul>
        </Card>
        <Card title="מסמכים">
          <ul className="list">{[...curated.documents].sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).map((d) => <li key={d.id}><div className="grow small"><b>{d.title}</b>{d.pending && <span className="badge tone-late" style={{ marginInlineStart: 6 }}>בגיבוש</span>}<div className="meta">{[d.org, d.kind, d.date ? fmt(d.date) : d.year].filter(Boolean).join(' · ')} <TierBadge tier={d.tier} /> {(d.url || d.bill) && <Src url={d.url ?? KNESSET_BILL_URL(d.bill!)} />}</div>{d.note && <div className="muted">{d.note}</div>}</div></li>)}</ul>
        </Card>
      </div>
      <Card title="דיונים בוועדות" sub={`${ctx.k.discussions.length} נושאים בסדר היום של ועדות הכנסת שעסקו בחוקי ההסדרים ולא שויכו להצעה מסוימת. הדיונים על ההצעות עצמן מופיעים בפרטי כל הצעה.`}>
        <Field label="סינון"><input value={f} onChange={(e) => setF(e.target.value)} placeholder="נושא או ועדה" /></Field>
        <ul className="list">{disc.slice(-60).reverse().map((d, i) => <li key={i}><div className="grow small"><b>{d.name}</b><div className="meta">{d.committee} · {d.dates.length} ישיבות · {fmt(d.dates[0])}{d.dates.length > 1 && `–${fmt(d.dates.at(-1))}`}</div></div></li>)}</ul>
        {disc.length > 60 && <p className="small muted">מוצגים 60 האחרונים מתוך {disc.length}.</p>}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- timeline and data

function History({ ctx }: { ctx: Ctx }) {
  const facts = useMemo(() => didYouKnow(ctx.k, curated), [ctx]);
  const pages = curated.cycles.filter((c) => c.pages);
  const perYear = useMemo(() => {
    const m = new Map<number, number>();
    for (const b of ctx.k.bills) if (b.type === 'ממשלתית') { const y = Number((b.cmt[0] ?? b.pub ?? '').slice(0, 4)); if (y >= 1990) m.set(y, (m.get(y) ?? 0) + 1); }
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [ctx]);
  const maxY = Math.max(1, ...perYear.map(([, v]) => v));
  const events = [...research.timeline].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <div className="grid c2" style={{ alignItems: 'start' }}>
      <div className="grid" style={{ gap: 16 }}>
        <Card title="הידעת?" sub="מחושב מנתוני הכנסת וממסמך המחקר">
          <ul className="list">{facts.map((f, i) => <li key={i}><Icon name="sparkle" /><div className="grow small">{f}</div></li>)}</ul>
        </Card>
        <Card title="עמודים בהצעה מול החוק שהתקבל" sub={curated.pagesSource.title}>
          <div className="tablewrap" tabIndex={0} role="region" aria-label="עמודים בהצעה ובחוק">
            <table className="t"><thead><tr><th scope="col">מחזור</th><th scope="col">בהצעות</th><th scope="col">בחוק</th><th scope="col">צמצום</th></tr></thead>
              <tbody>{pages.map((c) => <tr key={c.id}><td className="num">{c.label}</td><td className="num">{c.pages!.proposal}</td><td className="num">{c.pages!.final}</td><td className="num">{Math.round((1 - c.pages!.final / c.pages!.proposal) * 100)}%</td></tr>)}</tbody></table>
          </div>
          <p className="small muted">{curated.pagesSource.note}</p>
        </Card>
        <Card title="הצעות ממשלתיות לפי שנת הדיון הראשון" sub="כולל פרקים שפוצלו. שנים שבהן מספר גבוה הן לרוב שנים שבהן ההצעה חולקה לפרקים רבים.">
          <ul className="list">{perYear.map(([y, v]) => <li key={y}><span className="num small" style={{ minWidth: 44 }}>{y}</span><div className="grow"><Bar value={v} max={maxY} label={`${v} הצעות ב-${y}`} /></div><span className="num small" style={{ minWidth: 32 }}>{v}</span></li>)}</ul>
        </Card>
      </div>
      <Card title="ציר זמן" sub="מהמחקר המוקדם; כל שורה מקושרת למקור">
        <ol className="list">{events.map((e, i) => <li key={i}><span className="num" style={{ minWidth: 48, fontWeight: 700 }}>{e.date.slice(0, 4)}</span><div className="grow small">{e.event} <Src url={e.source_url} /></div></li>)}</ol>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- sources and data quality

function Sources({ ctx }: { ctx: Ctx }) {
  const k = ctx.k;
  const cov = (n: number, d: number) => `${Math.round((100 * n) / Math.max(1, d))}%`;
  const bills = k.bills;
  return (
    <div className="grid c2" style={{ alignItems: 'start' }}>
      <div className="grid" style={{ gap: 16 }}>
        <Card title="מקורות" sub="רמת המקור (A1 עד E1) לפי היררכיית המקורות במפרט האיסוף. A1 רשומות, A2 הכנסת, A3 ממשלה, A4 פסיקה, B משרדים ומחקר רשמי, C מאגרים משניים, D תקשורת.">
          <ul className="list">{curated.sources.map((s) => <li key={s.name}><div className="grow small"><b><Src url={s.url}>{s.name}</Src></b><div>{s.what}</div><div className="meta"><TierBadge tier={s.tier} /> · {SOURCE_STATUS[s.status]}</div></div></li>)}</ul>
        </Card>
        <Card title="מה נאסף ומה בהמשך">
          <ol className="list">{curated.roadmap.map((r) => <li key={r.stage}><span className={`badge ${r.status === 'done' ? 'tone-done' : r.status === 'next' ? 'tone-info' : 'tone-idle'}`}>{r.status === 'done' ? 'נאסף' : r.status === 'next' ? 'השלב הבא' : 'בהמשך'}</span><div className="grow small"><b>{r.stage}:</b> {r.scope}</div></li>)}</ol>
        </Card>
      </div>
      <div className="grid" style={{ gap: 16 }}>
        <Card title="איכות הנתונים" sub={`תמונת מצב של נתוני הכנסת מ-${fmt(k.meta.snapshot)}`}>
          <div className="tablewrap" tabIndex={0} role="region" aria-label="כיסוי שדות">
            <table className="t"><thead><tr><th scope="col">שדה</th><th scope="col">כיסוי</th></tr></thead><tbody>
              <tr><td>מחזור תקציב בהצעות</td><td className="num">{cov(bills.filter((b) => b.cycle).length, bills.length)}</td></tr>
              <tr><td>ועדה מטפלת</td><td className="num">{cov(bills.filter((b) => b.committee).length, bills.length)}</td></tr>
              <tr><td>מסמכים מקושרים</td><td className="num">{cov(bills.filter((b) => b.docs.length).length, bills.length)}</td></tr>
              <tr><td>סטטוס</td><td className="num">{cov(bills.filter((b) => b.status).length, bills.length)}</td></tr>
              <tr><td>סיווג החוקים שתוקנו</td><td className="num">{cov(k.laws.filter((l) => l.classes.length).length, k.laws.length)}</td></tr>
            </tbody></table>
          </div>
          <p className="small">הצעות פרטיות שמתקנות חוק הסדרים קיים (למשל הנחות בארנונה) אינן שייכות למחזור תקציב, ולכן אין להן שנות תקציב. סטטוס של פרק שפוצל הוא הסטטוס האחרון שנרשם לו; פרק שאושר כחלק מהחוק כולו יכול להיות רשום עדיין "הכנה לקריאה שנייה ושלישית".</p>
        </Card>
        <Card title="איך נבנה הארכיון">
          <ul className="small">{Object.entries(k.meta.rules).map(([key, v]) => <li key={key}>{v}</li>)}</ul>
          <p className="small">הקוד שבונה את הנתונים: <span className="mono">scripts/arrangements/build_knesset.py</span>. אפשר להריץ אותו שוב על עותק עדכני של נתוני הכנסת. לא נשמרו פרטים אישיים (יוזמים ודוברים).</p>
          <p className="small">{curated.basis}</p>
          <p className="small muted">שכבת המחקר המוקדמת (תקצירי פרקים, מחקרים ועובדות) נאספה מתקצירי תוצאות חיפוש ב-{fmt(research.generated)}, בלי לפתוח את דפי המקור. היא מסומנת "מקור C1".</p>
        </Card>
      </div>
    </div>
  );
}

