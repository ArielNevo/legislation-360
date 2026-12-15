import { useEffect, useState, type ReactNode } from 'react';
import { callApi, sb, setOnAuthLost, supabaseConfigured } from './supabase';

type Phase = 'loading' | 'login' | 'change' | 'denied' | 'ready' | 'error';

/**
 * Sign-in for the Supabase runtime. Invite-only: there is no sign-up form and no self-chosen role.
 * Who the user is, which organisation and role, and whether the account is active are decided on the server.
 */
export function SupabaseGate({ init, children }: { init: () => Promise<void>; children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [msg, setMsg] = useState('');

  const check = async () => {
    try {
      const { data } = await sb().auth.getSession();
      if (!data.session) return setPhase('login');
      const r = await callApi({ kind: 'whoami' });
      if (r.status === 401) { await sb().auth.signOut({ scope: 'local' }); return setPhase('login'); }
      const err = (r.body.error as { type?: string; message?: string } | undefined);
      if (!r.body.ok) { setMsg(err?.message ?? 'אין גישה'); return setPhase('denied'); }
      if (r.body.must_change_password) return setPhase('change');
      await init();
      setPhase('ready');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
      setPhase('error');
    }
  };

  useEffect(() => {
    if (!supabaseConfigured()) { setMsg('האתר לא הוגדר להתחברות (חסרות הגדרות Supabase).'); setPhase('error'); return; }
    setOnAuthLost(() => { setMsg('פג תוקף ההתחברות. יש להתחבר מחדש.'); setPhase('login'); });
    void check();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (phase === 'ready') return <>{children}</>;
  if (phase === 'loading') return <div className="gate"><div className="gate-card" role="status"><p>מתחברים…</p></div></div>;
  if (phase === 'login') return <Login note={msg} onDone={() => { setMsg(''); setPhase('loading'); void check(); }} />;
  if (phase === 'change') return <ChangePassword onDone={() => { setPhase('loading'); void check(); }} />;
  return (
    <div className="gate">
      <div className="gate-card" role="alert">
        <div className="gate-logo" aria-hidden>360</div>
        <h1>{phase === 'denied' ? 'אין גישה למערכת' : 'אי אפשר להתחבר'}</h1>
        <p>{msg}</p>
        {phase === 'denied' && <p className="fine">הגישה ניתנת בהזמנה בלבד, על ידי מנהל המערכת. אם קיבלתם הזמנה וההודעה חוזרת, פנו אליו.</p>}
        <button onClick={async () => { await sb().auth.signOut({ scope: 'local' }).catch(() => undefined); setMsg(''); setPhase('login'); }}>חזרה למסך הכניסה</button>
      </div>
    </div>
  );
}

function Login({ note, onDone }: { note: string; onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(note);
  const [forgot, setForgot] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) { setPassword(''); setMsg(/ban/i.test(error.message) ? 'החשבון הושבת. פנו למנהל המערכת.' : 'דוא"ל או סיסמה שגויים.'); return; }
    onDone();
  };
  return (
    <div className="gate">
      <form className="gate-card" onSubmit={submit} aria-labelledby="sb-title">
        <div className="gate-logo" aria-hidden>360</div>
        <h1 id="sb-title">Legislation 360</h1>
        <p className="muted">סביבת פיילוט משותפת · כניסה בהזמנה בלבד</p>
        <label htmlFor="sb-email">דוא"ל</label>
        <input id="sb-email" type="email" autoComplete="username" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        <label htmlFor="sb-pass">סיסמה</label>
        <input id="sb-pass" type="password" autoComplete="current-password" dir="ltr" required value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="sb-msg" aria-invalid={!!msg} />
        <button type="submit" disabled={busy || !email || !password}>{busy ? 'מתחברים…' : 'כניסה'}</button>
        <p id="sb-msg" role="alert" className="gate-msg">{msg}</p>
        <button type="button" className="ghost sm" onClick={() => setForgot((f) => !f)} aria-expanded={forgot}>שכחתי סיסמה</button>
        {forgot && <p className="fine">איפוס סיסמה נעשה על ידי מנהל המערכת (מסך ניהול ← חשבונות משתמשים). תקבלו סיסמה זמנית ותתבקשו להחליף אותה בכניסה הבאה.</p>}
        <p className="fine">אין הרשמה עצמית. החשבון, הארגון והתפקיד נקבעים על ידי מנהל המערכת, והשרת בודק כל פעולה.</p>
      </form>
    </div>
  );
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const strong = p1.length >= 12 && /[a-z]/.test(p1) && /[A-Z]/.test(p1) && /\d/.test(p1);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!strong) return setMsg('לפחות 12 תווים, עם אות קטנה, אות גדולה וספרה.');
    if (p1 !== p2) return setMsg('הסיסמאות אינן זהות.');
    setBusy(true);
    const { error } = await sb().auth.updateUser({ password: p1 });
    if (error) { setBusy(false); return setMsg('לא הצלחנו לעדכן את הסיסמה. נסו סיסמה אחרת.'); }
    const r = await callApi({ kind: 'password_changed' });
    setBusy(false);
    if (!r.body.ok) return setMsg('הסיסמה עודכנה, אבל לא הצלחנו לסמן זאת בשרת. נסו להתחבר מחדש.');
    onDone();
  };
  return (
    <div className="gate">
      <form className="gate-card" onSubmit={submit} aria-labelledby="cp-title">
        <div className="gate-logo" aria-hidden>360</div>
        <h1 id="cp-title">החלפת סיסמה זמנית</h1>
        <p className="muted">לפני הכניסה הראשונה יש לבחור סיסמה אישית.</p>
        <label htmlFor="cp1">סיסמה חדשה</label>
        <input id="cp1" type="password" autoComplete="new-password" dir="ltr" value={p1} onChange={(e) => setP1(e.target.value)} autoFocus aria-describedby="cp-hint" />
        <p id="cp-hint" className="fine">לפחות 12 תווים, עם אות קטנה, אות גדולה וספרה. {p1 && (strong ? 'עומדת בדרישות.' : 'עדיין לא עומדת בדרישות.')}</p>
        <label htmlFor="cp2">אימות הסיסמה</label>
        <input id="cp2" type="password" autoComplete="new-password" dir="ltr" value={p2} onChange={(e) => setP2(e.target.value)} />
        <button type="submit" disabled={busy}>{busy ? 'שומרים…' : 'שמירה וכניסה'}</button>
        <p role="alert" className="gate-msg">{msg}</p>
      </form>
    </div>
  );
}
