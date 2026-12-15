// Read-only health check of the configured Supabase environment (local by default).
// Remote: SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY in the shell (both public values). Never needs a secret.
// Checks: API reachable, public signup disabled, anonymous access to service RPCs refused, Edge Function refuses
// unauthenticated calls, CORS refuses unknown origins.
import { execSync } from 'node:child_process';

let url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!url) {
  const out = execSync('supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, PATH: `${process.cwd()}/node_modules/.bin:${process.env.PATH}`, SUPABASE_TELEMETRY_DISABLED: '1' } });
  const j = JSON.parse(out.slice(out.indexOf('{'))); url = j.API_URL; key = j.PUBLISHABLE_KEY;
}
const res = [];
const check = (name, ok, detail = '') => { res.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };
const h = { apikey: key, 'content-type': 'application/json' };

const health = await fetch(`${url}/auth/v1/health`, { headers: h }).catch(() => null);
check('Auth API reachable', health?.ok, health ? health.status : 'no response');
const settings = await (await fetch(`${url}/auth/v1/settings`, { headers: h })).json().catch(() => ({}));
check('public signup disabled', settings.disable_signup === true, `disable_signup=${settings.disable_signup}`);
const rpc = await fetch(`${url}/rest/v1/rpc/l360_snapshot`, { method: 'POST', headers: h, body: '{}' });
check('anonymous call to l360_snapshot refused', rpc.status === 401 || rpc.status === 403 || rpc.status === 404, rpc.status);
const fn = await fetch(`${url}/functions/v1/l360-api`, { method: 'POST', headers: h, body: '{"kind":"snapshot"}' });
check('Edge Function refuses unauthenticated calls', fn.status === 401, fn.status);
// The API gateway may add its own permissive CORS header; the function itself refuses any foreign Origin with 403.
const foreign = await fetch(`${url}/functions/v1/l360-api`, { method: 'POST', headers: { ...h, origin: 'https://evil.example' }, body: '{}' });
check('Edge Function refuses a foreign Origin', foreign.status === 403, foreign.status);
const tbl = await fetch(`${url}/rest/v1/change_feed?select=*`, { headers: h });
const rows = tbl.ok ? await tbl.json() : [];
check('anonymous read of change_feed returns nothing', !tbl.ok || rows.length === 0, `${tbl.status} rows=${rows.length}`);
process.exit(res.every(Boolean) ? 0 : 1);
