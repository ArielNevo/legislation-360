// First visit: what this is, in three questions, and "who are you?" — the answer only picks the starting screen and
// the demo persona (permissions are still enforced by the Repository). Shown once; reopen with #/...?welcome=1 or from the guide.
import { useEffect, useRef, useState } from 'react';
import { ROLE_LABELS } from '../core/permissions';
import { readJSON, writeJSON } from '../core/storage';
import type { Person, Role } from '../core/types';
import { Icon, Logo, type AnyIcon } from './kit';
import { useStore, useTables } from './store';

const KEY = 'l360.welcome.done';
export const reopenWelcome = () => { writeJSON(KEY, false); location.reload(); };

const ROLES: { role: Role; icon: AnyIcon; text: string }[] = [
  { role: 'arrangements_lead', icon: 'home', text: 'כל הפרקים: מה תקוע, אצל מי, ומה צריך החלטה היום' },
  { role: 'referent', icon: 'inbox', text: 'הפרקים וההחלטות שהוקצו לי, ומה הצעד הבא בכל אחד' },
  { role: 'drafter', icon: 'pen', text: 'הבניית הנוסח, העמודים שנותרו והמועדים' },
  { role: 'measurement_lead', icon: 'ruler', text: 'כרטיסי מדידה ושערים: איך נדע שהחוק עבד' },
  { role: 'management', icon: 'chart', text: 'תמונת מצב, מגמות ועומסים' },
  { role: 'treasury', icon: 'flag', text: 'החלטות החוברת שהועברו, ומה ענו עליהן' },
];

export function Welcome({ landing }: { landing: Record<Role, string> }) {
  const { me, setMe, runtime } = useStore();
  const t = useTables();
  const force = new URLSearchParams(location.hash.split('?')[1] ?? '').get('welcome') === '1';
  const [open, setOpen] = useState(() => force || !readJSON<boolean>(KEY, false));
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open && ref.current && !ref.current.open) ref.current.showModal?.(); }, [open]);
  if (!open) return null;
  const close = (to?: string) => { writeJSON(KEY, true); ref.current?.close?.(); setOpen(false); if (to) location.hash = to; else document.getElementById('page-title')?.focus(); };
  const pick = (role: Role) => {
    const p = t.people.find((x) => x.role === role && x.active !== false) as Person | undefined;
    if (p && p.id !== me.id) setMe(p);
    close(`#/${landing[role]}`);
  };
  const canSwitch = runtime === 'memory';
  return (
    <dialog className="modal welcome-dlg" ref={ref} aria-labelledby="welcome-h" onCancel={(e) => { e.preventDefault(); close(); }}>
      <div className="modal-b">
        <Logo lg />
        <h2 id="welcome-h">ברוכים הבאים ל-Legislation 360</h2>
        <p className="lede">מקום אחד לחוק ההסדרים: מההחלטה ועד הכנסת, ומה החוק השיג בפועל. האתר עונה על שלוש שאלות:</p>
        <ol className="welcome-q">
          <li><b>מה דורש החלטה היום?</b><span>חריגים, חסימות ומועדים, לפי סדר דחיפות</span></li>
          <li><b>איפה עומד כל פרק?</b><span>שלב, תיאומים, הבניה והחלטות החוברת</span></li>
          <li><b>איך נדע שהחוק עבד?</b><span>כרטיסי מדידה, ומה עשינו בחוקים קודמים</span></li>
        </ol>
        {canSwitch ? <>
          <h3 className="small" style={{ margin: '4px 0 0' }}>מה התפקיד שלכם? זה קובע רק את מסך הפתיחה ואת נקודת המבט בהדגמה.</h3>
          <div className="welcome-roles">
            {ROLES.filter((r) => t.people.some((p) => p.role === r.role)).map((r) => (
              <button key={r.role} type="button" className="role-card" onClick={() => pick(r.role)}>
                <Icon name={r.icon} /><b>{ROLE_LABELS[r.role]}</b><span>{r.text}</span>
              </button>
            ))}
          </div>
        </> : null}
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="ghost" onClick={() => close('#/guide')}><Icon name="play" />סרטון של שתי דקות וחצי</button>
          <button type="button" className={canSwitch ? 'quiet' : ''} onClick={() => close()}>{canSwitch ? 'דילוג, אמשיך כמו שאני' : 'התחלה'}</button>
        </div>
      </div>
    </dialog>
  );
}
