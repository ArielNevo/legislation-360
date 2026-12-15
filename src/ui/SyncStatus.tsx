import { useEffect, useRef } from 'react';
import { ROLE_LABELS } from '../core/permissions';
import type { Person } from '../core/types';
import { account, clearConflict, useStore, useSync, useWrite } from './store';
import { sb } from '../auth/supabase';
import { removeKey, SYNCED_PREF_KEYS } from '../core/storage';
import { fieldLabel, valueLabel } from '../config/fields';

const fmtTime = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' }) : '—');

/** Saving state as a word (never colour alone): saving / saved / waiting for network / failed / conflict. */
export function syncWord(s: ReturnType<typeof useSync>): { word: string; tone: 'ok' | 'busy' | 'warn' | 'err' } {
  if (s.conflict) return { word: 'התנגשות – נדרשת החלטה', tone: 'err' };
  if (!s.online) return { word: s.state.pending ? 'ממתין לרשת – לא נשמר' : 'אין חיבור לרשת', tone: 'warn' };
  if (s.state.pending > 0) return { word: `שומר… (${s.state.pending})`, tone: 'busy' };
  if (s.state.error?.type === 'network') return { word: 'השמירה נכשלה – אין חיבור', tone: 'err' };
  if (s.state.error && s.state.error.type !== 'conflict') return { word: 'השינוי האחרון נדחה', tone: 'warn' };
  return { word: 'נשמר', tone: 'ok' };
}

export function SyncStatus({ me }: { me: Person }) {
  const s = useSync();
  const { word, tone } = syncWord(s);
  return (
    <div className="sync-bar" role="group" aria-label="מצב חשבון ושמירה">
      <span className="acct">
        <span className="acct-who">{me.name} · {ROLE_LABELS[me.role]}</span>
        <span className="acct-meta muted" title="ארגון · סנכרון אחרון מול השרת (שעון ישראל)">{account.org_name ? `${account.org_name} · ` : ''}סונכרן {fmtTime(s.state.lastSyncAt)}</span>
      </span>
      <span className={`sync-chip sync-${tone}`} role="status" aria-live="polite">
        <span className="dot" aria-hidden />{word}
      </span>
      <button className="ghost sm" onClick={async () => {
        await sb().auth.signOut().catch(() => undefined);
        // The pilot shares its origin (and storage) with the public demo: remove only the pilot session's keys,
        // never the demo's local workspace (l360.db and friends).
        ['l360.auth', 'l360.snapshots', ...SYNCED_PREF_KEYS].forEach(removeKey);
        location.reload();
      }}>יציאה</button>
    </div>
  );
}


/** A write lost a race: show what the user started from, what the server now holds, and what they tried. */
export function ConflictDialog() {
  const { conflict } = useSync();
  const { repo, me } = useStore();
  const write = useWrite();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (conflict && !d.open) d.showModal?.();
    if (!conflict && d.open) d.close();
  }, [conflict]);
  if (!conflict) return null;
  const current = repo.get(conflict.table, conflict.id) as unknown as { version: number } | undefined;
  const reapply = () => {
    if (!current) return clearConflict();
    const ok = write(() => { repo.update(conflict.table, conflict.id, conflict.patch as never, current.version, me); }, 'השינוי שלך נשמר מעל הגרסה העדכנית');
    if (ok) clearConflict();
  };
  return (
    <dialog ref={ref} className="conflict-dialog" aria-labelledby="cf-title" onCancel={(e) => { e.preventDefault(); clearConflict(); }}>
      <h2 id="cf-title">מישהו אחר עדכן את הרשומה לפניך</h2>
      <p>השינוי שלך <strong>לא נשמר</strong>. הנתונים רועננו מהשרת. בדקו את ההבדלים ובחרו.</p>
      <table className="tbl">
        <thead><tr><th scope="col">שדה</th><th scope="col">כשהתחלת לערוך</th><th scope="col">בשרת עכשיו</th><th scope="col">מה ניסית לשמור</th></tr></thead>
        <tbody>
          {conflict.fields.map((f) => (
            <tr key={f.field}><th scope="row">{fieldLabel(f.field)}</th><td>{valueLabel(conflict.table, f.field, f.original)}</td><td>{valueLabel(conflict.table, f.field, f.server)}</td><td>{valueLabel(conflict.table, f.field, f.attempted)}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button onClick={() => clearConflict()}>להשאיר את הגרסה שבשרת</button>
        <button className="ghost" onClick={reapply} disabled={!current}>לשמור את הערכים שלי מעל הגרסה העדכנית</button>
      </div>
      <p className="fine">"לשמור את הערכים שלי" כותב רק את השדות שניסית לשנות, על גבי הגרסה העדכנית, ונרשם ביומן השינויים.</p>
    </dialog>
  );
}
