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
const GROUPS: { label: string; routes: R[] }[] = [
  { label: 'היום', routes: [
    { key: 'dashboard', label: 'לוח בקרה', icon: 'home', C: Dashboard },
    { key: 'mine', label: 'העבודה שלי', icon: 'inbox', C: MyWork },
    { key: 'coordination', label: 'תיאומים', icon: 'users', C: Coordination },
  ] },
  { label: 'החלטות החוברת', routes: [
    { key: 'decisions', label: 'החלטות ושלבים', icon: 'flag', C: Decisions },
    { key: 'cards', label: 'כרטיסי מדידה (CDO)', icon: 'ruler', C: CardsDesk },
    { key: 'decisions-analysis', label: 'ניתוח תהליך ההחלטות', icon: 'chart', C: DecisionAnalysis },
  ] },
  { label: 'מאגר ידע', routes: [
    { key: 'archive', label: 'חוקי ההסדרים לאורך השנים', icon: 'book', C: Archive },
  ] },
  { label: 'פריטים', routes: [
    { key: 'items', label: 'כל הפריטים', icon: 'list', C: Items },
    { key: 'drafting', label: 'הבניית חקיקה', icon: 'pen', C: Drafting },
    { key: 'timeline', label: 'לוח זמנים', icon: 'calendar', C: Timeline },
  ] },
  { label: 'מדידה', routes: [
    { key: 'effectiveness', label: 'שערים ומדדים', icon: 'ruler', C: Effectiveness },
    { key: 'wizard', label: 'אשף כרטיס מדידה', icon: 'wand', C: Wizard },
    { key: 'in-force', label: 'חוקים שנכנסו לתוקף', icon: 'gavel', C: InForce },
  ] },
  { label: 'עזרה וניהול', routes: [
    { key: 'guide', label: 'סרטון ומדריך', icon: 'play', C: Guide },
    { key: 'glossary', label: 'מילון מונחים', icon: 'book', C: Glossary },
    { key: 'metrics', label: 'מילון מדדים', icon: 'chart', C: Metrics },
    { key: 'intake', label: 'קליטת נתונים', icon: 'upload', C: Intake },
    { key: 'ai', label: 'הצעות לאישור', icon: 'sparkle', C: AIQueue },
    { key: 'admin', label: 'ניהול', icon: 'gear', C: Admin },
  ] },
];
const ALL = GROUPS.flatMap((g) => g.routes);
/** Users from the Ministry of Finance see the booklet decisions and the help pages only (least privilege; the server enforces it too). */
const TREASURY_ROUTES = new Set(['decisions', 'cards', 'archive', 'guide', 'glossary']);
const allowed = (role: Role, key: string) => role !== 'treasury' || TREASURY_ROUTES.has(key);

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
  useEffect(() => { log(isItem ? 'item' : isDecision ? 'decision' : match.key, 'screen_view'); setMenu(false); }, [route]); // eslint-disable-line react-hooks/exhaustive-deps
  const study = new URLSearchParams(location.search).get('study') === '1';

  return (
    <div className="app">
      <a href="#main" className="skip" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>דילוג לתוכן הראשי</a>
      <header className="top">
        <button className="ghost icon-only menu-btn" aria-label="תפריט" aria-expanded={menu} aria-controls="side-nav" onClick={() => setMenu((m) => !m)}><Icon name="menu" /></button>
        <a href={`#/${LANDING[me.role]}`} className="brand" aria-label="Legislation 360 — דף הבית"><Logo /><b>Legislation 360</b></a>
        <span className="env">סביבת הדגמה · נתוני דמה</span>
        <span className="today-chip">היום בהדגמה: <span className="num">{fmtDate(today)}</span></span>
        <span className="spacer" />
        {runtime === 'memory' ? (
        <label className="who">
          <span className="sr-only">צפייה בתור</span>
          <select value={me.id} onChange={(e) => { const p = people.find((x) => x.id === e.target.value)!; setMe(p); location.hash = `#/${LANDING[p.role]}`; }}>
            {roles.map((r) => <optgroup key={r} label={ROLE_LABELS[r]}>
              {people.filter((p) => p.role === r).slice(0, r === 'referent' ? 8 : 3).map((p) => <option key={p.id} value={p.id}>{p.name} · {ROLE_LABELS[r]}</option>)}
            </optgroup>)}
          </select>
        </label>
        ) : <span className="who-static">{me.name} · {ROLE_LABELS[me.role]}</span>}
        {gateEnabled() && <button className="ghost sm" onClick={() => { signOut(); location.reload(); }}>יציאה</button>}
      </header>
      {menu && <div className="scrim" style={{ zIndex: 54 }} onClick={() => setMenu(false)} />}
      <nav id="side-nav" className={`side${menu ? ' open' : ''}`} aria-label="ניווט ראשי">
        {GROUPS.map((g) => ({ ...g, routes: g.routes.filter((r) => allowed(me.role, r.key)) })).filter((g) => g.routes.length).map((g) => (
          <div className="group" key={g.label}>
            <div className="group-h" id={`g-${g.label}`}>{g.label}</div>
            <ul className="list" style={{ display: 'block' }} aria-labelledby={`g-${g.label}`}>
              {g.routes.map((r) => (
                <li key={r.key} style={{ display: 'block', padding: 0, border: 0 }}>
                  <a href={`#/${r.key}`} aria-current={!isItem && !isDecision && match.key === r.key ? 'page' : undefined}>
                    <Icon name={r.icon} />{r.label}
                    {counts[r.key] ? <span className="count" aria-label={`${counts[r.key]} ${COUNT_LABEL[r.key] ?? 'פריטים'}`} title={`${counts[r.key]} ${COUNT_LABEL[r.key] ?? 'פריטים'}`}>{counts[r.key]}</span> : null}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="side-foot">
          שינויים נשמרים בדפדפן הזה בלבד (Local-first). אפשר לאפס את נתוני הדמה במסך הניהול.
        </div>
      </nav>
      <main className="main" id="main" tabIndex={-1}>
        {study && <Study />}
        <Suspense fallback={<p className="muted">טוען…</p>}>
          {isItem ? <ItemPage key={rest[0]} id={rest[0]} anchor={rest[1]} /> : isDecision ? <DecisionPage key={rest[0]} id={rest[0]} anchor={rest[1]} /> : <Screen key={match.key} />}
        </Suspense>
      </main>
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
