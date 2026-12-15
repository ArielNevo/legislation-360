// Restore a backup made by scripts/backup.mjs into the LOCAL stack (rehearsal). A restore into a remote project
// is an owner-approved, manual step (see docs/BACKUP_AND_RESTORE.md) and is deliberately not automated here.
//   node scripts/restore.mjs backups/<timestamp>
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { sbEnv } from './lib/sb-env.mjs';

const dir = process.argv[2];
if (!dir || !existsSync(`${dir}/data.sql`)) { console.error('usage: node scripts/restore.mjs backups/<timestamp>'); process.exit(1); }
const env = { ...process.env, PATH: `${process.cwd()}/node_modules/.bin:${process.env.PATH}`, SUPABASE_TELEMETRY_DISABLED: '1' };
delete env.SUPABASE_URL;
execSync('supabase db reset --no-seed', { stdio: 'inherit', env });   // schema from migrations
const { dbUrl } = sbEnv();
execSync(`psql "${dbUrl}" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f ${dir}/data.sql`, { stdio: 'inherit' });
const n = execSync(`psql "${dbUrl}" -Atc "select (select count(*) from app.records)||' records, '||(select count(*) from app.audit_log)||' audit rows'"`, { encoding: 'utf8' }).trim();
console.log(`Restored into the local stack: ${n}`);
