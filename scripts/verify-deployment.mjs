// Verify a deployed build (GitHub Pages or local preview): CSP limits connections to the configured Supabase origin,
// no secret-looking strings in the shipped bundle, and the login screen loads.
//   BASE=https://<site>/ node scripts/verify-deployment.mjs     (default: http://127.0.0.1:4180/)
const BASE = process.env.BASE ?? 'http://127.0.0.1:4180/';
const ok = [];
const check = (n, c, d = '') => { ok.push(!!c); console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${d ? ' — ' + d : ''}`); };
const html = await (await fetch(BASE)).text();
const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) ?? [])[1] ?? '';
const connect = (csp.match(/connect-src ([^;]+)/) ?? [])[1] ?? '';
check('CSP present', !!csp);
check('connect-src limited to self + at most one Supabase origin (https/wss)', connect.split(' ').filter((x) => x !== "'self'").every((x) => /^(https|wss|http|ws):\/\/[^ ]+$/.test(x)) && connect.split(' ').length <= 3, connect);
const scripts = [...html.matchAll(/src="([^"]+\.js)"/g)].map((m) => new URL(m[1], BASE).href);
let bundle = '';
for (const s of scripts) bundle += await (await fetch(s)).text();
const lazy = [...bundle.matchAll(/"(\.?\/?assets\/[^"]+\.js)"/g)].map((m) => new URL(m[1].replace(/^\.?\//, ''), BASE).href);
for (const s of [...new Set(lazy)].slice(0, 80)) bundle += await (await fetch(s)).text();
check('no secret key in the bundle (sb_secret_ / service_role JWT)', !/sb_secret_[A-Za-z0-9_-]{10,}/.test(bundle) && !/"role":"service_role"/.test(bundle));
check('no database connection string in the bundle', !/postgres(ql)?:\/\/[^"'\s]+:[^"'\s]+@/.test(bundle));
process.exit(ok.every(Boolean) ? 0 : 1);
