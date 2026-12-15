import { lazy, Suspense, useEffect, useMemo, useState, type ComponentType } from 'react';
import { gateEnabled, signOut } from '../auth/accessCode';
import { ROLE_LABELS } from '../core/permissions';
import { findExceptions } from '../core/rules';
import { pendingSuggestions } from '../core/ai';
import type { Role } from '../core/types';
import { Icon, Logo, fmtDate, type AnyIcon } from './kit';
import { useStore, useTables } from './store';
import { Feedback } from './Feedback';
import { Study } from './Study';
import { Welcome } from './Welcome';
const SyncStatus = lazy(() => import('./SyncStatus').then((m) => ({ default: m.SyncStatus })));
const ConflictDialog = lazy(() => import('./SyncStatus').then((m) => ({ default: m.ConflictDialog })));
import { Dashboard } from './screens/Dashboard';
import { MyWork } from './screens/MyWork';
import { Items } from './screens/Items';
import { ItemPage } from './screens/ItemPage';

const Coordination = lazy(() => import('./screens/Coordination'));
const Drafting = lazy(() => import('./screens/Drafting'));
const Timeline = lazy(() => import('./screens/Timeline'));
const Effectiveness = lazy(() => import('./screens/Effectiveness'));
const InForce = lazy(() => import('./screens/InForce'));
const Wizard = lazy(() => import('./screens/Wizard'));
const Glossary = lazy(() => import('./screens/Glossary'));
const Metrics = lazy(() => import('./screens/Metrics'));
const Intake = lazy(() => import('./screens/Intake'));
const AIQueue = lazy(() => import('./screens/AIQueue'));
const Admin = lazy(() => import('./screens/Admin'));
const Decisions = lazy(() => import('./screens/Decisions'));
const DecisionPage = lazy(() => import('./screens/DecisionPage'));
const DecisionAnalysis = lazy(() => import('./screens/DecisionAnalysis'));
const CardsDesk = lazy(() => import('./screens/CardsDesk'));
const Archive = lazy(() => import('./screens/Archive'));
import Guide from './screens/Guide';

type R = { key: string; label: string; icon: AnyIcon; C: ComponentType };
type Area = { key: string; label: string; q: string; icon: AnyIcon; routes: R[]; support?: boolean };
/**
 * Five task areas, each answering one question, plus help and admin at the end of the bar (docs/UX_REDESIGN.he.md).
 * The screens of the current area appear as a second row under the bar.
 */
const AREAS: Area[] = [
  { key: 'home', label: 'בית', q: 'מה דורש החלטה היום?', icon: 'home', routes: [
    { key: 'dashboard', label: 'לוח בקרה', icon: 'home', C: Dashboard },
  ] },
  { key: 'cycle', label: 'חוק ההסדרים 2027', q: 'איפה עומד כל פרק?', icon: 'list', routes: [
    { key: 'mine', label: 'העבודה שלי', icon: 'inbox', C: MyWork },
    { key: 'items', label: 'כל הפריטים', icon: 'list', C: Items },
    { key: 'coordination', label: 'תיאומים', icon: 'users', C: Coordination },
    { key: 'drafting', label: 'הבניית חקיקה', icon: 'pen', C: Drafting },
    { key: 'timeline', label: 'לוח זמנים', icon: 'calendar', C: Timeline },
  ] },
  { key: 'booklet', label: 'החלטות החוברת', q: 'מה האוצר ביקש, ומה ענינו?', icon: 'flag', routes: [
    { key: 'decisions', label: 'החלטות ושלבים', icon: 'flag', C: Decisions },
    { key: 'decisions-analysis', label: 'ניתוח התהליך', icon: 'chart', C: DecisionAnalysis },
  ] },
  { key: 'measure', label: 'מדידה', q: 'איך נדע שהחוק עבד?', icon: 'ruler', routes: [
    { key: 'cards', label: 'כרטיסי מדידה', icon: 'ruler', C: CardsDesk },
    { key: 'effectiveness', label: 'שערים ומדדים', icon: 'check', C: Effectiveness },
    { key: 'wizard', label: 'אשף כרטיס מדידה', icon: 'wand', C: Wizard },
    { key: 'in-force', label: 'חוקים בתוקף', icon: 'gavel', C: InForce },
  ] },
  { key: 'archive', label: 'ארכיון', q: 'מה עשינו בעבר?', icon: 'book', routes: [
    { key: 'archive', label: 'ארכיון חוקי ההסדרים', icon: 'book', C: Archive },
  ] },
  { key: 'help', label: 'עזרה', q: 'איך משתמשים?', icon: 'info', support: true, routes: [
    { key: 'guide', label: 'סרטון ומדריך', icon: 'play', C: Guide },
    { key: 'glossary', label: 'מילון מונחים', icon: 'book', C: Glossary },
    { key: 'metrics', label: 'מילון מדדים', icon: 'chart', C: Metrics },
  ] },
  { key: 'admin', label: 'ניהול', q: 'נתונים, הצעות והגדרות', icon: 'gear', support: true, routes: [
    { key: 'admin', label: 'ניהול', icon: 'gear', C: Admin },
    { key: 'intake', label: 'קליטת נתונים', icon: 'upload', C: Intake },
    { key: 'ai', label: 'הצעות לאישור', icon: 'sparkle', C: AIQueue },
  ] },
];
const GROUPS = AREAS;
/** Admin tools are shown to the roles that run the system; the Repository still checks every write. */
const ADMIN_ROLES = new Set<Role>(['admin', 'arrangements_lead', 'management', 'measurement_lead']);
const ALL = GROUPS.flatMap((g) => g.routes);
/** Users from the Ministry of Finance see the booklet decisions and the help pages only (least privilege; the server enforces it too). */
const TREASURY_ROUTES = new Set(['decisions', 'cards', 'archive', 'guide', 'glossary']);
const allowed = (role: Role, key: string) => role !== 'treasury' || TREASURY_ROUTES.has(key);
const showArea = (role: Role, a: Area) => (a.key !== 'admin' || ADMIN_ROLES.has(role)) && a.routes.some((r) => allowed(role, r.key));

/** Where each role lands. */
export const LANDING: Record<Role, string> = {
  arrangements_lead: 'dashboard', management: 'dashboard', referent: 'mine', drafter: 'mine',
  drafting_lead: 'drafting', measurement_lead: 'effectiveness', admin: 'admin', ministry_viewer: 'dashboard', treasury: 'decisions',
};

function useRoute() {
  const [h, setH] = useState(location.hash);
  useEffect(() => {
    const f = () => {
      setH(location.hash);
      window.scrollTo(0, 0);
      requestAnimationFrame(() => document.getElementById('page-title')?.focus({ preventScroll: true }));
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h.replace(/^#\/?/, '').split('?')[0];
}

export function App() {
  const { me, setMe, today, toasts, dismiss, repo, notify, log, runtime } = useStore();
  const t = useTables();
  const raw = useRoute();
  const route = raw || LANDING[me.role];
  const [menu, setMenu] = useState(false);
  const people = t.people.filter((p) => p.role !== 'ministry_viewer');
  const roles = [...new Set(people.map((p) => p.role))] as Role[];
  const hits = useMemo(() => findExceptions(t, today), [t, today]);
  const mine = hits.filter((h) => h.owner_id === me.id).length;
  // Brief 4.3: the badge counts only the current user's critical exceptions (owned by them, or on units they lead or draft).
  const isMineUnit = (id: string) => { const i = t.legislative_items.find((x) => x.id === id); return !!i && (i.lead_referent_id === me.id || i.drafter_id === me.id); };
  const critical = hits.filter((h) => h.severity === 'critical' && (h.owner_id === me.id || isMineUnit(h.item_id))).length;
  const pending = pendingSuggestions(t).length;
  const counts: Record<string, number> = { dashboard: critical, mine, ai: pending };
  const COUNT_LABEL: Record<string, string> = { dashboard: 'חריגים קריטיים באחריותך', mine: 'חריגים באחריותך', ai: 'הצעות ממתינות לאישור' };

  const [base, ...rest] = route.split('/');
  const isDecision = base === 'decision';
  const isItem = base === 'item' && allowed(me.role, 'items');
  const match = ALL.find((r) => r.key === base && allowed(me.role, r.key)) ?? ALL.find((r) => r.key === LANDING[me.role]) ?? ALL[0];
  const Screen = match.C;
  const areas = AREAS.filter((a) => showArea(me.role, a));
  const current = isItem ? 'items' : isDecision ? 'decisions' : match.key;
  const area = areas.find((a) => a.routes.some((r) => r.key === current));
  const areaSub = area ? area.routes.filter((r) => allowed(me.role, r.key)) : [];
  useEffect(() => { log(isItem ? 'item' : isDecision ? 'decision' : match.key, 'screen_view'); setMenu(false); }, [route]); // eslint-disable-line react-hooks/exhaustive-deps
  const study = new URLSearchParams(location.search).get('study') === '1';

  return (
    <div className="app">
      <a href="#main" className="skip" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>דילוג לתוכן הראשי</a>
      <header className="top">
        <div className="top-in">
          <button className="ghost icon-only menu-btn" aria-label="תפריט" aria-expanded={menu} aria-controls="side-nav" onClick={() => setMenu((m) => !m)}><Icon name="menu" /></button>
          <a href={`#/${LANDING[me.role]}`} className="brand" aria-label="Legislation 360 — דף הבית"><Logo /><span><b>Legislation 360</b><small>מעקב חקיקה ומדידה · משרד המשפטים</small></span></a>
          {menu && <div className="scrim" onClick={() => setMenu(false)} />}
          <nav id="side-nav" className={`areas${menu ? ' open' : ''}`} aria-label="ניווט ראשי">
            {areas.map((a) => {
              const first = a.routes.find((r) => allowed(me.role, r.key))!;
              const sub = a.routes.filter((r) => allowed(me.role, r.key));
              const n = a.key === 'home' ? counts.dashboard : 0;
              return (
                <div key={a.key} className={`area${a.support ? ' support' : ''}`}>
                  <a href={`#/${first.key}`} className="area-link" aria-current={area?.key === a.key ? 'true' : undefined}>
                    <Icon name={a.icon} size={18} /><span>{a.label}</span>
                    {n ? <span className="count" title={`${n} ${COUNT_LABEL.dashboard}`} aria-label={`${n} ${COUNT_LABEL.dashboard}`}>{n}</span> : null}
                  </a>
                  {sub.length > 1 && (
                    <ul className="area-sub">
                      <li className="area-q">{a.q}</li>
                      {sub.map((r) => <li key={r.key}><a href={`#/${r.key}`} aria-current={current === r.key ? 'page' : undefined}><Icon name={r.icon} size={16} />{r.label}{counts[r.key] ? <span className="count" aria-label={`${counts[r.key]} ${COUNT_LABEL[r.key] ?? 'פריטים'}`}>{counts[r.key]}</span> : null}</a></li>)}
                    </ul>
                  )}
                </div>
              );
            })}
            <p className="side-foot">{runtime === 'memory' ? 'שינויים נשמרים בדפדפן הזה בלבד. אפשר לאפס את נתוני הדמה במסך הניהול.' : 'שינויים נשמרים בשרת המשותף. כל פעולה נבדקת בשרת ונרשמת ביומן השינויים.'}</p>
          </nav>
          <span className="spacer" />
          <span className="today-chip" title="סביבת הדגמה עם נתוני דמה"><span className="env-dot" aria-hidden /><span className="lbl">{runtime === 'memory' ? 'הדגמה' : 'פיילוט'} · </span><span className="num">{fmtDate(today)}</span></span>
          {runtime === 'memory' ? (
          <label className="who">
            <span className="sr-only">צפייה בתור</span>
            <Icon name="users" size={16} />
            <select value={me.id} onChange={(e) => { const p = people.find((x) => x.id === e.target.value)!; setMe(p); location.hash = `#/${LANDING[p.role]}`; }}>
              {roles.map((r) => <optgroup key={r} label={ROLE_LABELS[r]}>
                {people.filter((p) => p.role === r).slice(0, r === 'referent' ? 8 : 3).map((p) => <option key={p.id} value={p.id}>{p.name} · {ROLE_LABELS[r]}</option>)}
              </optgroup>)}
            </select>
          </label>
          ) : runtime === 'supabase' ? <Suspense fallback={null}><SyncStatus me={me} /></Suspense> : <span className="who-static">{me.name} · {ROLE_LABELS[me.role]}</span>}
          {gateEnabled() && <button className="ghost sm" onClick={() => { signOut(); location.reload(); }}>יציאה</button>}
        </div>
        {area && areaSub.length > 1 && (
          <nav className="subnav" aria-label={`מסכי ${area.label}`}>
            <div className="subnav-in">
              {areaSub.map((r) => (
                <a key={r.key} href={`#/${r.key}`} aria-current={current === r.key ? 'page' : undefined}>
                  {r.label}{counts[r.key] ? <span className="count" aria-label={`${counts[r.key]} ${COUNT_LABEL[r.key] ?? 'פריטים'}`} title={`${counts[r.key]} ${COUNT_LABEL[r.key] ?? 'פריטים'}`}>{counts[r.key]}</span> : null}
                </a>
              ))}
            </div>
          </nav>
        )}
      </header>
      <main className="main" id="main" tabIndex={-1}><div className="wrap">
        {study && <Study />}
        <Suspense fallback={<p className="muted">טוען…</p>}>
          {isItem ? <ItemPage key={rest[0]} id={rest[0]} anchor={rest[1]} /> : isDecision ? <DecisionPage key={rest[0]} id={rest[0]} anchor={rest[1]} /> : <Screen key={match.key} />}
        </Suspense>
      </div></main>
      {!study && <Welcome landing={LANDING} />}
      {runtime === 'supabase' && <Suspense fallback={null}><ConflictDialog /></Suspense>}
      <Feedback screen={isItem ? 'item' : isDecision ? 'decision' : match.key} />
      <div className="toasts" aria-live="polite">
        {toasts.map((x) => (
          <div key={x.id} className={`toast${x.err ? ' err' : ''}`} role={x.err ? 'alert' : 'status'}>
            <span style={{ flex: 1 }}>{x.text}</span>
            {x.undo && x.undo.length > 0 && <button onClick={() => {
              try { repo.undo(x.undo!, me); log('shell', 'undo'); notify('השינוי בוטל'); } catch (e) { notify((e as Error).message, { err: true }); }
              dismiss(x.id);
            }}><Icon name="undo" size={16} />ביטול</button>}
            <button className="icon-only" style={{ width: 32 }} aria-label="סגירת ההודעה" onClick={() => dismiss(x.id)}><Icon name="x" size={16} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
