// Performance sample on the LOCAL stack: 1,000 decisions, ~10,000 records, 100,000 audit rows.
// Measures snapshot and write latency through the Edge Function, payload size and DB size. Writes qa/evidence/supabase/perf.json.
// Usage: node qa/supabase/perf.mjs   (resets and re-seeds the local DB first)
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { sbEnv } from '../../scripts/lib/sb-env.mjs';

const env0 = { ...process.env, PATH: `${process.cwd()}/node_modules/.bin:${process.env.PATH}`, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' };
execSync('supabase db reset', { stdio: 'ignore', env: env0 });
execSync('node scripts/seed-demo.mjs', { stdio: 'ignore', env: env0 });
const env = sbEnv();
const psql = (sql) => execSync(`psql "${env.dbUrl}" -v ON_ERROR_STOP=1 -At`, { input: sql, encoding: 'utf8' }).trim();

const AUDIT_LIMIT = Number(process.env.AUDIT_LIMIT ?? 0);
// Bulk synthetic rows cloned from fictional seed rows.
psql(`insert into app.records (tbl,id,version,row)
  select 'decisions', 'perf_d'||g, 1, jsonb_set(jsonb_set(r.row,'{id}',to_jsonb('perf_d'||g)),'{number}',to_jsonb(10000+g))
  from generate_series(1, 1000 - (select count(*) from app.records where tbl='decisions')::int) g,
       (select row from app.records where tbl='decisions' limit 1) r`);
psql(`insert into app.records (tbl,id,version,row)
  select 'tasks', 'perf_t'||g, 1, jsonb_set(r.row,'{id}',to_jsonb('perf_t'||g))
  from generate_series(1, 10000 - (select count(*) from app.records)::int) g,
       (select row from app.records where tbl='tasks' limit 1) r`);
psql(`insert into app.audit_log (id,at,actor_id,tbl,row_id,field,old_value,new_value,via)
  select 'perf_a'||g, now() - (g||' seconds')::interval, 'p01', 'tasks', 'perf_t'||(1+g%8000), 'status', '"open"', '"done"', 'direct'
  from generate_series(1, 100000) g`);
const counts = JSON.parse(psql(`select json_build_object('records',(select count(*) from app.records),'decisions',(select count(*) from app.records where tbl='decisions'),'audit',(select count(*) from app.audit_log),'db_mb',round(pg_database_size(current_database())/1048576.0,1))`));

const users = JSON.parse(readFileSync('.supabase-local/users.json', 'utf8'));
const c = createClient(env.url, env.publishable, { auth: { persistSession: false } });
const { data } = await c.auth.signInWithPassword({ email: users.moj_lead.email, password: users.moj_lead.password });
const tok = data.session.access_token;
async function call(op) {
  const t = performance.now();
  const r = await fetch(`${env.url}/functions/v1/l360-api`, { method: 'POST', headers: { authorization: `Bearer ${tok}`, apikey: env.publishable, 'content-type': 'application/json' }, body: JSON.stringify(op) });
  const text = await r.text();
  return { ms: performance.now() - t, status: r.status, bytes: text.length, body: JSON.parse(text) };
}
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]); };

await call({ kind: 'whoami' }); // warm-up
const snaps = []; let last;
for (let i = 0; i < 8; i++) { last = await call({ kind: 'snapshot' }); snaps.push(last.ms); }
const item = last.body.data.legislative_items[0];
const writes = []; let v = item.version;
for (let i = 0; i < 8; i++) { const r = await call({ kind: 'update', table: 'legislative_items', id: item.id, patch: { title: `${item.title} ·${i}` }, expectedVersion: v }); writes.push(r.ms); if (r.status === 200) v++; else throw new Error(JSON.stringify(r.body)); }
const out = {
  at: new Date().toISOString(), dataset: counts,
  snapshot_ms: { p50: pct(snaps, 50), p95: pct(snaps, 95) }, snapshot_kb: Math.round(last.bytes / 1024),
  audit_rows_in_snapshot: last.body.audit.length,
  write_ms: { p50: pct(writes, 50), p95: pct(writes, 95) },
  note: 'Local stack on a 4-vCPU container; hosted Free plan latency will differ (network + shared compute). Edge Function CPU limit is 2 s per request.',
};
mkdirSync('qa/evidence/supabase', { recursive: true });
writeFileSync('qa/evidence/supabase/perf.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
