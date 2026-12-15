// Load the FICTIONAL demo dataset (src/seed/seed.ts) into an empty Supabase database and create the four
// synthetic test accounts. Local stack by default. Run: npm run seed:supabase  (node scripts/seed-demo.mjs)
// Passwords are random per run and written only to .supabase-local/users.json (git-ignored), never printed in CI.
import { createClient } from '@supabase/supabase-js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { sbEnv } from './lib/sb-env.mjs';
import { tsImport } from './lib/ts-import.mjs';

export const SYNTHETIC_USERS = [
  { key: 'admin', email: 'l360-admin@example.com', person_id: 'p57', org_id: 'moj' },
  { key: 'moj_lead', email: 'l360-lead@example.com', person_id: 'p01', org_id: 'moj' },
  { key: 'moj_referent', email: 'l360-referent@example.com', person_id: 'p04', org_id: 'moj' },
  { key: 'treasury', email: 'l360-treasury@example.com', person_id: 'p61', org_id: 'treasury' },
];

export async function seed({ withUsers = true, quiet = false } = {}) {
  const env = sbEnv({ allowRemote: true });
  const sb = createClient(env.url, env.secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { buildSeed } = await tsImport('src/seed/seed.ts');
  // Right after `supabase db reset` the API restarts; wait for it (up to a minute).
  let st;
  for (let i = 0; i < 60; i++) {
    // A PostgREST builder is thenable but has no .catch(): await it inside try.
    try { st = await sb.rpc('l360_status'); } catch (e) { st = { error: e }; }
    if (!st.error) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (st.error) throw new Error(st.error.message);
  if (st.data.records > 0) { if (!quiet) console.log(`records already present (${st.data.records}); business data not re-seeded`); }
  else {
    const data = buildSeed();
    const changes = Object.entries(data).flatMap(([tbl, rows]) => rows.map((row) => ({ tbl, id: row.id, expected: null, row })));
    for (let i = 0; i < changes.length; i += 500) {
      const r = await sb.rpc('l360_apply', { p_changes: changes.slice(i, i + 500), p_audit: [], p_user: null, p_org: null, p_correlation: crypto.randomUUID(), p_source: 'seed' });
      if (r.error) throw new Error(r.error.message);
    }
    if (!quiet) console.log(`seeded ${changes.length} fictional records`);
  }
  const creds = {};
  if (withUsers) {
    const existing = await sb.auth.admin.listUsers({ perPage: 1000 });
    for (const u of SYNTHETIC_USERS) {
      const password = randomPassword();
      let id = existing.data?.users.find((x) => x.email === u.email)?.id;
      if (id) await sb.auth.admin.updateUserById(id, { password, ban_duration: 'none' });
      else {
        const c = await sb.auth.admin.createUser({ email: u.email, password, email_confirm: true });
        if (c.error) throw new Error(c.error.message);
        id = c.data.user.id;
      }
      const p = await sb.rpc('l360_admin_upsert_profile', { p_actor_user: null, p_actor_person: 'seed', p_user: id, p_person: u.person_id, p_org: u.org_id, p_active: true, p_must_change: false });
      if (p.error) throw new Error(p.error.message);
      creds[u.key] = { email: u.email, password, user_id: id, person_id: u.person_id };
    }
    if (!env.remote) {
      mkdirSync('.supabase-local', { recursive: true });
      writeFileSync('.supabase-local/users.json', JSON.stringify(creds, null, 2));
      if (!quiet) console.log('synthetic users ready; local passwords in .supabase-local/users.json (git-ignored)');
    }
  }
  return { env, creds };
}

export function randomPassword() {
  const b = new Uint8Array(18); crypto.getRandomValues(b);
  return 'Aa1' + Buffer.from(b).toString('base64url');
}

if (import.meta.url === `file://${process.argv[1]}`) seed().catch((e) => { console.error(e.message); process.exit(1); });
