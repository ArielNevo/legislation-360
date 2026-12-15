// Logical backup with the Supabase CLI (pg_dump). Free plan has no automatic backups, so run this on a schedule.
//   Local:  node scripts/backup.mjs
//   Remote: supabase link --project-ref <ref> first (owner, interactive login), then  node scripts/backup.mjs --linked
// Output goes to backups/<timestamp>/ (git-ignored). Business data must NEVER be committed or pushed to GitHub.
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const linked = process.argv.includes('--linked');
const dir = `backups/${new Date().toISOString().replace(/[:.]/g, '-')}`;
mkdirSync(dir, { recursive: true });
const env = { ...process.env, PATH: `${process.cwd()}/node_modules/.bin:${process.env.PATH}`, SUPABASE_TELEMETRY_DISABLED: '1' };
const target = linked ? '--linked' : '--local';
const run = (args, file) => { console.log(`supabase db dump ${target} ${args} -> ${dir}/${file}`); execSync(`supabase db dump ${target} ${args} -f ${dir}/${file}`, { stdio: 'inherit', env }); };
run('', 'schema.sql');
run('--data-only --schema auth,app,public', 'data.sql');   // auth = accounts (password hashes!) — handle as secret
run('--role-only', 'roles.sql');
console.log(`\nBackup written to ${dir}. Store it encrypted, outside the repository. Test a restore regularly (scripts/restore.mjs).`);
