// Resolves Supabase connection settings for scripts.
// Local stack: read from `supabase status` (well-known local development keys, not secrets).
// Remote: only from environment variables set by the owner in their own shell/CI secrets — never from files in
// the repository, never pasted into a chat. Remote use additionally requires L360_ALLOW_REMOTE=yes.
import { execSync } from 'node:child_process';

export function sbEnv({ allowRemote = false } = {}) {
  const url = process.env.SUPABASE_URL;
  if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
    if (!allowRemote || process.env.L360_ALLOW_REMOTE !== 'yes') {
      throw new Error('Refusing to touch a remote project. Set L360_ALLOW_REMOTE=yes deliberately (owner-approved step only).');
    }
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (!secret) throw new Error('SUPABASE_SECRET_KEY is not set in this shell (set it from your password manager; never commit it).');
    return { url, secret, publishable: process.env.SUPABASE_PUBLISHABLE_KEY, remote: true };
  }
  const out = execSync('supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, PATH: `${process.cwd()}/node_modules/.bin:${process.env.PATH}`, SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' } });
  const j = JSON.parse(out.slice(out.indexOf('{')));
  return { url: j.API_URL, secret: j.SERVICE_ROLE_KEY ?? j.SECRET_KEY, publishable: j.PUBLISHABLE_KEY ?? j.ANON_KEY, dbUrl: j.DB_URL, remote: false };
}
