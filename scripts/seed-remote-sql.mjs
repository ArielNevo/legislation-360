// Load the fictional seed into a hosted project through the Supabase Management API (SQL), without any project key.
// Owner-approved step only. The access token is supplied by the environment's network proxy or by SUPABASE_ACCESS_TOKEN
// from the owner's shell — never pasted into code or chat.
//   L360_ALLOW_REMOTE=yes SUPABASE_PROJECT_REF=<ref> NODE_USE_ENV_PROXY=1 node scripts/seed-remote-sql.mjs
import { tsImport } from './lib/ts-import.mjs';
const R = process.env.SUPABASE_PROJECT_REF;
if (!R || process.env.L360_ALLOW_REMOTE !== 'yes') { console.error('Set SUPABASE_PROJECT_REF and L360_ALLOW_REMOTE=yes (owner-approved step).'); process.exit(1); }
const auth = `Bearer ${process.env.SUPABASE_ACCESS_TOKEN ?? 'proxy-injected'}`;
const q = async (query) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${R}/database/query`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: auth }, body: JSON.stringify({ query }) });
  const t = await r.text(); if (!r.ok) throw new Error(`${r.status} ${t.slice(0, 300)}`); return JSON.parse(t);
};
const [{ n }] = await q('select count(*)::int n from app.records');
if (n > 0) { console.log(`records already present (${n}); nothing loaded`); process.exit(0); }
const { buildSeed } = await tsImport('src/seed/seed.ts');
const changes = Object.entries(buildSeed()).flatMap(([tbl, rows]) => rows.map((row) => ({ tbl, id: row.id, expected: null, row })));
const lit = (s) => "'" + s.replace(/'/g, "''") + "'";
for (let i = 0; i < changes.length; i += 150)
  await q(`select public.l360_apply(${lit(JSON.stringify(changes.slice(i, i + 150)))}::jsonb, '[]'::jsonb, null, null, gen_random_uuid(), null, null, 'seed')`);
console.log(`loaded ${changes.length} fictional records`);
