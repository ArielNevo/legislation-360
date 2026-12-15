import { useEffect, useState } from 'react';
import { callApi } from '../../auth/supabase';
import { ROLE_LABELS } from '../../core/permissions';
import { useStore, useTables } from '../store';

interface Account { user_id: string; email: string; person_id: string; org_id: string; active: boolean; must_change_password: boolean; last_sign_in_at?: string }
interface Status { db_bytes: number; records: number; audit: number; users: number; active_users: number; feed: number; orgs: Record<string, string[]>; org_names: Record<string, string> }

// Supabase Free plan quotas the pilot must stay under (checked on supabase.com/pricing; see docs/COST_ESTIMATION.md).
const FREE_DB_BYTES = 500 * 1024 * 1024;
const FREE_MAU = 50_000;
const fmtDT = (iso?: string) => (iso ? new Date(iso).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' }) : 'עוד לא נכנס/ה');

/** Admin only (the Edge Function refuses everyone else): invite, deactivate, reset passwords, and watch free-tier usage. */
export default function Accounts() {
  const { notify } = useStore();
  const { people } = useTables();
  const [users, setUsers] = useState<Account[] | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [email, setEmail] = useState('');
  const [personId, setPersonId] = useState('');
  const [orgId, setOrgId] = useState('moj');
  const [secret, setSecret] = useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [u, s] = await Promise.all([callApi({ kind: 'admin_users' }), callApi({ kind: 'admin_status' })]);
    if (!u.body.ok) return notify(String((u.body.error as { message?: string })?.message ?? 'שגיאה'), { err: true });
    setUsers(u.body.users as Account[]);
    setStatus(s.body.status as Status);
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (op: Record<string, unknown>, ok: string) => {
    setBusy(true);
    const r = await callApi(op);
    setBusy(false);
    if (!r.body.ok) { notify(String((r.body.error as { message?: string })?.message ?? 'שגיאה'), { err: true }); return null; }
    notify(ok);
    await load();
    return r.body;
  };

  const linked = new Set((users ?? []).map((u) => u.person_id));
  const allowed = status?.orgs?.[orgId] ?? [];
  const candidates = people.filter((p) => !linked.has(p.id) && p.active !== false && allowed.includes(p.role));
  const nameOf = (id: string) => people.find((p) => p.id === id);

  return (
    <section aria-labelledby="acc-title">
      <h2 id="acc-title">חשבונות משתמשים</h2>
      <p className="muted">כניסה בהזמנה בלבד. מנהל המערכת יוצר חשבון ומקשר אותו לאדם ולארגון. התפקיד נקבע לפי רשומת האדם, והשרת מוודא שהוא מותר בארגון.</p>

      {status && (
        <div className="cards" role="list" aria-label="מדדי שימוש במסלול החינמי">
          <div className="card" role="listitem"><div className="muted">נפח מסד נתונים</div><strong>{(status.db_bytes / 1024 / 1024).toFixed(1)} MB</strong><div className="fine">מתוך 500 MB במסלול החינמי ({Math.round((status.db_bytes / FREE_DB_BYTES) * 100)}%)</div></div>
          <div className="card" role="listitem"><div className="muted">רשומות / שורות יומן</div><strong>{status.records.toLocaleString('he-IL')} / {status.audit.toLocaleString('he-IL')}</strong></div>
          <div className="card" role="listitem"><div className="muted">חשבונות פעילים</div><strong>{status.active_users} מתוך {status.users}</strong><div className="fine">מגבלת המסלול: {FREE_MAU.toLocaleString('he-IL')} משתמשים פעילים בחודש</div></div>
        </div>
      )}

      <form className="panel" onSubmit={async (e) => {
        e.preventDefault();
        const r = await run({ kind: 'admin_create_user', email, person_id: personId, org_id: orgId }, 'החשבון נוצר');
        if (r) { setSecret({ email, password: String(r.temp_password) }); setEmail(''); setPersonId(''); }
      }} aria-labelledby="inv-title">
        <h3 id="inv-title">הזמנת משתמש</h3>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <label>ארגון<select value={orgId} onChange={(e) => { setOrgId(e.target.value); setPersonId(''); }}>
            {Object.keys(status?.orgs ?? { moj: [] }).map((o) => <option key={o} value={o}>{status?.org_names?.[o] ?? o}</option>)}
          </select></label>
          <label>אדם<select value={personId} onChange={(e) => setPersonId(e.target.value)} required>
            <option value="">בחרו…</option>
            {candidates.map((p) => <option key={p.id} value={p.id}>{p.name} · {ROLE_LABELS[p.role]}</option>)}
          </select></label>
          <label>דוא"ל<input type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <button type="submit" disabled={busy || !personId || !email}>יצירת חשבון</button>
        </div>
      </form>

      {secret && (
        <div className="panel" role="alert">
          <h3>סיסמה זמנית – מוצגת פעם אחת בלבד</h3>
          <p>מסרו אותה ל-<span dir="ltr">{secret.email}</span> בערוץ נפרד (לא במייל עם שם המשתמש). בכניסה הראשונה תידרש החלפה.</p>
          <p><code dir="ltr" style={{ fontSize: '1.1em' }}>{secret.password}</code></p>
          <button className="ghost sm" onClick={() => setSecret(null)}>מסרתי – להסתיר</button>
        </div>
      )}

      <table className="tbl">
        <caption className="sr-only">חשבונות</caption>
        <thead><tr><th scope="col">אדם</th><th scope="col">תפקיד</th><th scope="col">ארגון</th><th scope="col">דוא"ל</th><th scope="col">מצב</th><th scope="col">כניסה אחרונה</th><th scope="col">פעולות</th></tr></thead>
        <tbody>
          {(users ?? []).map((u) => {
            const p = nameOf(u.person_id);
            return (
              <tr key={u.user_id}>
                <td>{p?.name ?? u.person_id}</td>
                <td>{p ? ROLE_LABELS[p.role] : '—'}</td>
                <td>{status?.org_names?.[u.org_id] ?? u.org_id}</td>
                <td dir="ltr">{u.email}</td>
                <td>{u.active ? (u.must_change_password ? 'פעיל · ממתין להחלפת סיסמה' : 'פעיל') : 'מושבת'}</td>
                <td>{fmtDT(u.last_sign_in_at)}</td>
                <td className="row" style={{ gap: 6 }}>
                  <button className="ghost sm" disabled={busy} onClick={() => run({ kind: 'admin_set_active', user_id: u.user_id, active: !u.active }, u.active ? 'החשבון הושבת' : 'החשבון הופעל')}>{u.active ? 'השבתה' : 'הפעלה'}</button>
                  <button className="ghost sm" disabled={busy || !u.active} onClick={async () => {
                    const r = await run({ kind: 'admin_reset_password', user_id: u.user_id }, 'הסיסמה אופסה');
                    if (r) setSecret({ email: u.email, password: String(r.temp_password) });
                  }}>איפוס סיסמה</button>
                </td>
              </tr>
            );
          })}
          {users && users.length === 0 && <tr><td colSpan={7}>אין חשבונות עדיין.</td></tr>}
        </tbody>
      </table>
      {!users && <p className="muted" role="status">טוען…</p>}
    </section>
  );
}
