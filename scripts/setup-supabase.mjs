// Local Supabase environment in one command (zero cost: everything runs in Docker on this machine).
//   npm run setup:supabase        start the stack, apply migrations, build the function bundle, seed fictional data
//   npm run dev:supabase          the same, then serve functions + the web app against the local stack
// Never touches a remote project.
import { execSync, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { sbEnv } from './lib/sb-env.mjs';

const env = { ...process.env, PATH: `${process.cwd()}/node_modules/.bin:${process.env.PATH}`, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' };
const run = (c) => { console.log(`$ ${c}`); execSync(c, { stdio: 'inherit', env }); };
delete env.SUPABASE_URL; // local only

run('npm run build:edge'); // supabase start reads the (git-ignored) function bundle
run('supabase start -x logflare,vector,studio,mailpit,imgproxy,storage-api,supavisor,postgres-meta');
run('supabase db reset');
run('node scripts/seed-demo.mjs');
const s = sbEnv();
// .env.supabase.local is git-ignored (.env.*); it holds only the LOCAL URL and the local publishable key.
writeFileSync('.env.supabase.local', `VITE_RUNTIME=supabase\nVITE_SUPABASE_URL=${s.url}\nVITE_SUPABASE_PUBLISHABLE_KEY=${s.publishable}\n`);
console.log('\nLocal stack ready. Test users: .supabase-local/users.json. Web env: .env.supabase.local');

if (process.argv.includes('--dev')) {
  spawn('supabase', ['functions', 'serve', '--no-verify-jwt'], { stdio: 'inherit', env });
  spawn('npx', ['vite', '--mode', 'supabase.local', '--host', '127.0.0.1'], { stdio: 'inherit', env: { ...env, VITE_RUNTIME: 'supabase', VITE_SUPABASE_URL: s.url, VITE_SUPABASE_PUBLISHABLE_KEY: s.publishable } });
}
