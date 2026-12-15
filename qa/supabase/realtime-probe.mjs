// Probe: does a signed-in user receive a change_feed event through Realtime? (local stack)
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { sbEnv } from '../../scripts/lib/sb-env.mjs';
const env = sbEnv(); const u = JSON.parse(readFileSync('.supabase-local/users.json', 'utf8'));
const c = createClient(env.url, env.publishable, { auth: { persistSession: false } });
await c.auth.signInWithPassword({ email: u.moj_lead.email, password: u.moj_lead.password });
const admin = createClient(env.url, env.secret, { auth: { persistSession: false } });
let got = null;
const status = await new Promise((res) => c.channel('probe').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'change_feed' }, (p) => { got = p.new; }).subscribe((s, err) => { if (s !== 'JOINING') res(`${s}${err ? ' ' + err.message : ''}`); }));
console.log('subscribe:', status);
await new Promise((r) => setTimeout(r, 1500));
await admin.rpc('l360_apply', { p_changes: [], p_audit: [], p_user: null, p_org: null, p_correlation: crypto.randomUUID() });
// An empty apply writes no feed row; write one feed row through a real change instead:
const snap = (await admin.rpc('l360_snapshot')).data;
const cy = snap.records.cycles[0];
await admin.rpc('l360_apply', { p_changes: [{ tbl: 'cycles', id: cy.id, expected: cy.version, row: { ...cy, version: cy.version + 1 } }], p_audit: [], p_user: null, p_org: null, p_correlation: crypto.randomUUID() });
for (let i = 0; i < 20 && !got; i++) await new Promise((r) => setTimeout(r, 250));
console.log('event:', got ? JSON.stringify(got) : 'none');
process.exit(got ? 0 : 1);
