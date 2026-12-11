import { useEffect, useState, type ReactNode } from 'react';
import { MAX_ATTEMPTS, SESSION_HOURS, hasValidSession, lockedForMs, tryCode } from './accessCode';

export function AccessGate({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(hasValidSession);
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [lockMs, setLockMs] = useState(lockedForMs);

  useEffect(() => {
    if (lockMs <= 0) return;
    const t = setInterval(() => setLockMs(lockedForMs()), 1000);
    return () => clearInterval(t);
  }, [lockMs > 0]);

  if (open) return <>{children}</>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    const r = await tryCode(code, remember);
    setBusy(false);
    if (r.ok) return setOpen(true);
    setCode('');
    setLockMs(r.lockedMs);
    setMsg(r.lockedMs > 0 ? 'יותר מדי ניסיונות שגויים.' : `קוד שגוי. נותרו ${r.remaining} ניסיונות לפני נעילה זמנית.`);
  };
  const secs = Math.ceil(lockMs / 1000);

  return (
    <div className="gate">
      <form className="gate-card" onSubmit={submit} aria-labelledby="gate-title">
        <div className="gate-logo" aria-hidden>360</div>
        <h1 id="gate-title">Legislation 360</h1>
        <p className="muted">סביבת הדגמה · נתוני דמה בלבד</p>
        <label htmlFor="gate-code">קוד כניסה</label>
        <input
          id="gate-code" type="password" autoComplete="current-password" autoFocus dir="ltr"
          value={code} onChange={(e) => setCode(e.target.value)} disabled={secs > 0}
          aria-invalid={!!msg} aria-describedby="gate-msg"
        />
        <label className="check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          לזכור אותי במכשיר זה ל-{SESSION_HOURS} שעות
        </label>
        <button type="submit" disabled={busy || secs > 0 || !code.trim()}>
          {secs > 0 ? `נעול – נסו שוב בעוד ${secs} שניות` : 'כניסה'}
        </button>
        <p id="gate-msg" role="alert" className="gate-msg">{msg}</p>
        <p className="fine">
          אחרי {MAX_ATTEMPTS} ניסיונות שגויים הכניסה ננעלת זמנית. הקוד מסנן כניסה מזדמנת להדגמה,
          ואינו מחליף הזדהות ארגונית: בפיילוט ובייצור הכניסה היא בחשבון Google של המשרד.
        </p>
      </form>
    </div>
  );
}
