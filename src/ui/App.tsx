import { useEffect, useState } from 'react';
import { gateEnabled, signOut } from '../auth/accessCode';
import { ROLE_LABELS } from '../core/permissions';
import { findExceptions } from '../core/rules';
import type { Role } from '../core/types';
import { ItemCard } from './ItemCard';
import { AllItems, Coordination, Dashboard, Drafting, Effectiveness, InForce, MyWork, Timeline } from './screens';
import { useStore } from './store';

const SPACES = [
  ['dashboard', 'תמונת מצב', Dashboard],
  ['items', 'כל הפריטים', AllItems],
  ['mine', 'העבודה שלי', MyWork],
  ['coordination', 'תיאומים', Coordination],
  ['drafting', 'הבניית חקיקה', Drafting],
  ['timeline', 'לוח זמנים', Timeline],
  ['effectiveness', 'אפקטיביות', Effectiveness],
  ['in-force', 'חוקים שנכנסו לתוקף', InForce],
] as const;

const useRoute = () => {
  const [h, setH] = useState(location.hash);
  useEffect(() => { const f = () => { setH(location.hash); window.scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return h.replace(/^#\/?/, '') || 'dashboard';
};

export function App() {
  const { repo, me, setMe, toast, today } = useStore();
  const route = useRoute();
  const people = repo.list('people').filter((p) => p.role !== 'ministry_viewer');
  const roles = [...new Set(people.map((p) => p.role))] as Role[];
  const exCount = new Set(findExceptions(
    Object.fromEntries((['legislative_items', 'procedure_stages', 'measurement_gates', 'indicators', 'observations', 'decisions_needed', 'milestones', 'tasks', 'coordination_requests'] as const).map((k) => [k, repo.list(k)])) as never, today,
  ).map((e) => e.item_id)).size;
  const [, id] = route.split('/');
  const Screen = SPACES.find(([k]) => k === route)?.[2] ?? Dashboard;

  return (
    <div className="app">
      <header className="top">
        <a href="#/dashboard" className="brand"><span className="logo">360</span> Legislation 360</a>
        <span className="env">סביבת הדגמה · נתוני דמה</span>
        <span className="spacer" />
        <label className="who">משתמש:
          <select value={me.id} onChange={(e) => setMe(people.find((p) => p.id === e.target.value)!)}>
            {roles.map((r) => <optgroup key={r} label={ROLE_LABELS[r]}>
              {people.filter((p) => p.role === r).slice(0, r === 'referent' ? 8 : 4).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </optgroup>)}
          </select>
          <span className="role">{ROLE_LABELS[me.role]}</span>
        </label>
        {gateEnabled() && <button className="ghost" onClick={() => { signOut(); location.reload(); }}>יציאה</button>}
      </header>
      <nav className="side" aria-label="מרחבים">
        {SPACES.map(([k, label]) => (
          <a key={k} href={`#/${k}`} className={route.startsWith(k) ? 'on' : ''}>{label}{k === 'dashboard' && exCount > 0 && <span className="pill">{exCount}</span>}</a>
        ))}
        <p className="side-note">היום בהדגמה: {today.split('-').reverse().join('.')}<br />שינויים נשמרים בזיכרון הדפדפן עד רענון.</p>
      </nav>
      <main className="main">{route.startsWith('item/') ? <ItemCard id={id} /> : <Screen />}</main>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
