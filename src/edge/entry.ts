// Bundle entry for the l360-api Edge Function (built by `npm run build:edge` into supabase/functions/l360-api/_core.mjs).
// supabase-js is bundled from node_modules (pinned by package-lock.json) so the function has no runtime network imports.
export { serveApi, DbConflict, DbDuplicate } from '../core/sbapi';
export { createClient } from '@supabase/supabase-js';
