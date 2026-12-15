// End-to-end (Chromium) for the Supabase runtime against the LOCAL stack.
// Prerequisites: supabase start; npm run build:supabase (with the local URL/key); vite preview of dist-supabase on :4180.
// Usage: node qa/supabase/e2e.cjs   — resets the local DB and re-seeds it first.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE ?? 'http://127.0.0.1:4180/';
const OUT = path.join(__dirname, '..', 'evidence', 'supabase');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };

const env = { ...process.env, PATH: `${process.cwd()}/node_modules/.bin:${process.env.PATH}`, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' };
execSync('supabase db reset', { stdio: 'ignore', env });
execSync('node scripts/seed-demo.mjs', { stdio: 'ignore', env });
const users = JSON.parse(fs.readFileSync('.supabase-local/users.json', 'utf8'));
// After a reset the Realtime service restarts: wait until a signed-in user really receives a feed event.
for (let i = 0; ; i++) {
  try { execSync('node qa/supabase/realtime-probe.mjs', { stdio: 'ignore', env, timeout: 30000 }); break; }
  catch { if (i > 10) throw new Error('Realtime not ready'); }
}
const st = JSON.parse((s => s.slice(s.indexOf('{')))(execSync('supabase status -o json', { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'ignore'] })));
const API = st.API_URL, PK = st.PUBLISHABLE_KEY;

async function token(u) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: PK, 'content-type': 'application/json' }, body: JSON.stringify({ email: u.email, password: u.password }) });
  return (await r.json()).access_token;
}
async function api(tok, op) {
  const r = await fetch(`${API}/functions/v1/l360-api`, { method: 'POST', headers: { authorization: `Bearer ${tok}`, apikey: PK, 'content-type': 'application/json' }, body: JSON.stringify(op) });
  return r.json();
}
async function open(b, { blockRealtime = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'he-IL' });
  await ctx.addInitScript(() => localStorage.setItem('l360.welcome.done', 'true'));
  if (blockRealtime) await ctx.addInitScript(() => { window.WebSocket = class { constructor() { throw new Error('blocked for test'); } }; });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, p, errors };
}
async function login(p, u) {
  await p.goto(BASE);
  await p.fill('#sb-email', u.email);
  await p.fill('#sb-pass', u.password);
  await p.click('button[type=submit]');
}

(async () => {
  const b = await chromium.launch();
  const leadTok = await token(users.moj_lead);
  const snap = await api(leadTok, { kind: 'snapshot' });
  const cr = snap.data.coordination_requests.find((c) => c.status !== 'agreed');
  const other = cr.status === 'objects' ? 'agreed' : 'objects';

  // 1. Login screen: invite-only, no signup; wrong password is refused.
  {
    const { ctx, p } = await open(b);
    await p.goto(BASE);
    await p.waitForSelector('#sb-email');
    check('login screen has no sign-up', !(await p.content()).includes('הרשמה') || (await p.content()).includes('אין הרשמה עצמית'));
    await p.fill('#sb-email', users.moj_lead.email); await p.fill('#sb-pass', 'Wrong-password-123');
    await p.click('button[type=submit]');
    await p.waitForSelector('#sb-msg:has-text("שגויים")');
    check('wrong password refused with a Hebrew message', true);
    await p.screenshot({ path: path.join(OUT, '01-login.png') });
    await ctx.close();
  }

  // 2. Lead signs in: identity, organisation, saving state as a word; storage keys stay under l360.
  const A = await open(b, { blockRealtime: true });
  await login(A.p, users.moj_lead);
  await A.p.waitForSelector('.sync-chip');
  const bar = await A.p.textContent('.sync-bar');
  check('header shows person, role and organisation', bar.includes('מתכלל') && bar.includes('משרד המשפטים'), bar.slice(0, 80));
  check('saving state shown as the word "נשמר"', (await A.p.textContent('.sync-chip')).includes('נשמר'));
  check('no role switcher in the shared runtime', (await A.p.$('.who select')) === null);
  const keys = await A.p.evaluate(() => Object.keys(localStorage));
  check('every localStorage key starts with l360.', keys.every((k) => k.startsWith('l360.')), keys.join(','));
  await A.p.screenshot({ path: path.join(OUT, '02-signed-in.png') });

  // 3. Conflict: A holds the old version; another user changes the same row first.
  await A.p.goto(`${BASE}#/item/${cr.item_id}`);
  await A.p.waitForSelector('label:has(span.sr-only:has-text("עדכון סטטוס")) select');
  const crSelect = A.p.locator(`label:has(span.sr-only:has-text("${cr.party}")) select`).first();
  await api(leadTok, { kind: 'update', table: 'coordination_requests', id: cr.id, patch: { status: other }, expectedVersion: cr.version });
  const opts = await crSelect.locator('option').evaluateAll((os) => os.map((o) => o.value));
  const mine = opts.find((v) => v !== cr.status && v !== other);
  await crSelect.selectOption(mine);
  const dlg = await A.p.waitForSelector('.conflict-dialog[open]', { timeout: 10000 }).catch(() => null);
  check('conflict dialog opens with original / server / attempted values', !!dlg && (await dlg.textContent()).includes('בשרת עכשיו'));
  await A.p.screenshot({ path: path.join(OUT, '03-conflict.png') });
  if (dlg) await A.p.click('.conflict-dialog >> text=להשאיר את הגרסה שבשרת');
  check('after "keep server", the server value is shown', (await crSelect.inputValue()) === other, await crSelect.inputValue());

  // 4. Realtime: C sees another user's change without reloading.
  const C = await open(b);
  await login(C.p, users.admin);
  await C.p.waitForSelector('.sync-chip');
  await C.p.goto(`${BASE}#/item/${cr.item_id}`);
  const cSel = C.p.locator(`label:has(span.sr-only:has-text("${cr.party}")) select`).first();
  await cSel.waitFor();
  const before = await cSel.inputValue();
  const fresh = (await api(leadTok, { kind: 'snapshot' })).data.coordination_requests.find((x) => x.id === cr.id);
  const target = opts.find((v) => v !== before);
  const up = await api(leadTok, { kind: 'update', table: 'coordination_requests', id: cr.id, patch: { status: target }, expectedVersion: fresh.version });
  let seen = false;
  for (let i = 0; i < 30 && !seen; i++) { await C.p.waitForTimeout(500); seen = (await cSel.inputValue()) === target; }
  check('Realtime: another user\'s change appears without reload (no polling)', seen, `ok=${up.ok} before=${before} target=${target}`);

  // 5. Admin invites a user in the UI → temporary password → forced change → access.
  await C.p.goto(`${BASE}#/admin?tab=accounts`);
  await C.p.waitForSelector('#acc-title');
  await C.p.screenshot({ path: path.join(OUT, '04-accounts.png') });
  const selects = C.p.locator('form[aria-labelledby="inv-title"] select');
  await selects.nth(1).selectOption({ index: 1 });
  const email = `invitee-${Date.now()}@example.com`;
  await C.p.fill('form[aria-labelledby="inv-title"] input[type=email]', email);
  await C.p.click('form[aria-labelledby="inv-title"] button[type=submit]');
  const code = await C.p.waitForSelector('code[dir=ltr]', { timeout: 10000 }).catch(() => null);
  const temp = code ? await code.textContent() : '';
  check('admin creates an account and sees a one-time temporary password', temp.length >= 12);
  const D = await open(b);
  await login(D.p, { email, password: temp });
  const cp = await D.p.waitForSelector('#cp-title', { timeout: 10000 }).catch(() => null);
  check('first sign-in requires a new password', !!cp);
  const np = 'Newpass' + Date.now() + 'Ab';
  await D.p.fill('#cp1', np); await D.p.fill('#cp2', np);
  await D.p.click('button[type=submit]');
  const inApp = await D.p.waitForSelector('.sync-chip', { timeout: 15000 }).catch(() => null);
  check('after changing the password the invitee reaches the app', !!inApp);

  // 6. Deactivation locks the invitee out.
  await C.p.goto(`${BASE}#/admin?tab=accounts`);
  await C.p.waitForSelector(`tr:has-text("${email}")`);
  await C.p.click(`tr:has-text("${email}") >> text=השבתה`);
  await C.p.waitForSelector(`tr:has-text("${email}") >> text=מושבת`);
  const E = await open(b);
  await login(E.p, { email, password: np });
  const blocked = await E.p.waitForSelector('#sb-msg:has-text("הושבת"), #sb-msg:has-text("שגויים")', { timeout: 10000 }).catch(() => null);
  check('a deactivated account cannot sign in', !!blocked);

  // 7. Treasury: least privilege in the UI as well.
  const T = await open(b);
  await login(T.p, users.treasury);
  await T.p.waitForSelector('.sync-chip');
  const tBar = await T.p.textContent('.sync-bar');
  check('Treasury user is shown with the Treasury organisation', tBar.includes('האוצר'), tBar.slice(0, 80));
  await T.p.goto(`${BASE}#/item/${cr.item_id}`);
  await T.p.waitForTimeout(800);
  check('Treasury cannot open a legislative item', (await T.p.locator(`label:has(span.sr-only:has-text("${cr.party}")) select`).count()) === 0);

  // 8. Sign out clears the session, but not the public demo's local workspace (same origin).
  await A.p.evaluate(() => localStorage.setItem('l360.db', '{"demo":true}'));
  await A.p.click('.sync-bar >> text=יציאה');
  await A.p.waitForSelector('#sb-email', { timeout: 10000 });
  const left = await A.p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('l360.auth')));
  check('sign-out removes the stored session', left.length === 0, left.join(','));
  check('sign-out keeps the demo workspace of the same origin', (await A.p.evaluate(() => localStorage.getItem('l360.db'))) === '{"demo":true}');

  const errs = [...A.errors, ...C.errors, ...D.errors, ...T.errors];
  check('no uncaught page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close();
  fs.writeFileSync(path.join(OUT, 'e2e-results.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
