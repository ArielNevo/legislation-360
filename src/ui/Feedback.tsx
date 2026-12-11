import { useState } from 'react';
import { readJSON, writeJSON } from '../core/storage';
import { Field, Icon, Modal } from './kit';
import { useStore } from './store';

export interface FeedbackEntry { t: string; role: string; screen: string; kind: string; text: string }
export const FEEDBACK_KEY = 'l360.feedback';

/** Feedback stays in this browser (no names); the admin can export it as CSV. */
export function Feedback({ screen }: { screen: string }) {
  const { me, notify, log } = useStore();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('לא ברור');
  const [text, setText] = useState('');
  return (
    <>
      <button className="ghost feedback-fab no-print" onClick={() => setOpen(true)} style={{ background: 'var(--card)' }}><Icon name="chat" />משוב</button>
      {open && (
        <Modal title="משוב על המסך הזה" submitLabel="שליחה" onClose={() => setOpen(false)} onSubmit={() => {
          if (!text.trim()) { notify('כתבו משפט אחד לפחות', { err: true }); return false; }
          const list = readJSON<FeedbackEntry[]>(FEEDBACK_KEY, []);
          list.push({ t: new Date().toISOString(), role: me.role, screen, kind, text: text.trim() });
          writeJSON(FEEDBACK_KEY, list.slice(-500));
          log(screen, 'feedback', kind);
          setText('');
          notify('תודה. המשוב נשמר בדפדפן הזה ויופיע במסך הניהול.');
        }}>
          <p className="muted small">המשוב נשמר עם התפקיד והמסך בלבד, בלי שם, ואינו נשלח לשום מקום.</p>
          <div className="chips" role="radiogroup" aria-label="סוג המשוב">
            {['לא ברור', 'חסר מידע', 'תקלה', 'רעיון'].map((k) => <button type="button" key={k} className="chip" role="radio" aria-checked={kind === k} aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}
          </div>
          <Field label="מה קרה?"><textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus /></Field>
        </Modal>
      )}
    </>
  );
}
