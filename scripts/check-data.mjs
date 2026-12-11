#!/usr/bin/env node
// Data-leak gate (spec rule: real data and secrets never enter the repository).
// Runs in CI and as a git pre-commit hook (.githooks/pre-commit). Exit 1 blocks the commit / build.
//
//   node scripts/check-data.mjs            # all tracked files
//   node scripts/check-data.mjs --staged   # only files staged for commit (pre-commit hook)
//
// It flags: office/data files outside seed/ and qa/, private keys and API tokens, e-mail addresses
// outside fictional domains, Israeli ID numbers with a valid check digit, and Israeli mobile numbers.
// A false positive can be allowed for one line by adding the marker  l360-allow  on that line.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const staged = process.argv.includes('--staged');
const list = execFileSync('git', staged ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR'] : ['ls-files'], { encoding: 'utf8' })
  .split('\n').filter(Boolean);

const BLOCKED_EXT = /\.(xlsx|xls|xlsm|docx|doc|pdf|pst|msg|eml|sqlite|db|bak|pem|key|p12|pfx|env)$/i;
const DATA_EXT_ALLOWED_DIRS = /^(seed|src\/seed|qa)\//;
const SKIP_CONTENT = /(^|\/)(package-lock\.json|node_modules\/)|\.(png|jpe?g|webp|gif|ico|woff2?|mp4|webm|mp3|wav)$/i;

const SECRET = [
  [/-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/, 'private key'],
  [/AKIA[0-9A-Z]{16}/, 'AWS access key'],
  [/AIza[0-9A-Za-z_-]{35}/, 'Google API key'],
  [/\b(ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{36}\b|github_pat_[0-9A-Za-z_]{40,}/, 'GitHub token'],
  [/\bsk-(ant-)?[A-Za-z0-9_-]{20,}/, 'API secret key'],
  [/\bxox[abprs]-[0-9A-Za-z-]{10,}/, 'Slack token'],
  [/"type":\s*"service_account"/, 'Google service-account key'],
];
const FICTIONAL_MAIL = /@(example\.(test|org|com)|users\.noreply\.github\.com|anthropic\.com)$/i;
const MAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const ISRAELI_ID = /(?<![\w.-])\d{9}(?![\w.-])/g;
const MOBILE = /(?<!\d)(\+972-?|0)5\d-?\d{3}-?\d{4}(?!\d)/g;

const validIsraeliId = (s) => {
  let sum = 0;
  for (let i = 0; i < 9; i++) { let d = Number(s[i]) * ((i % 2) + 1); if (d > 9) d -= 9; sum += d; }
  return sum % 10 === 0 && !/^(\d)\1{8}$/.test(s);
};

const problems = [];
for (const f of list) {
  if (BLOCKED_EXT.test(f) && !DATA_EXT_ALLOWED_DIRS.test(f)) problems.push(`${f}: blocked file type (real documents/data/keys stay out of the repo)`);
  if (/\.csv$/i.test(f) && !DATA_EXT_ALLOWED_DIRS.test(f)) problems.push(`${f}: CSV outside seed/ or qa/`);
  if (SKIP_CONTENT.test(f)) continue;
  let text;
  try { if (statSync(f).size > 2_000_000) continue; text = readFileSync(f, 'utf8'); } catch { continue; }
  text.split('\n').forEach((line, i) => {
    if (line.includes('l360-allow')) return;
    const at = `${f}:${i + 1}`;
    for (const [re, what] of SECRET) if (re.test(line)) problems.push(`${at}: ${what}`);
    for (const m of line.match(MAIL) ?? []) if (!FICTIONAL_MAIL.test(m) && !/\.(png|svg|jpg|js|ts)$/i.test(m)) problems.push(`${at}: e-mail address outside fictional domains (${m.replace(/^(.).*@/, '$1…@')})`);
    for (const m of line.match(ISRAELI_ID) ?? []) if (validIsraeliId(m)) problems.push(`${at}: looks like an Israeli ID number`);
    if (MOBILE.test(line)) problems.push(`${at}: looks like an Israeli mobile number`);
    MOBILE.lastIndex = 0;
  });
}

if (problems.length) {
  console.error(`check-data: ${problems.length} problem(s) — commit/build blocked:\n  ${problems.join('\n  ')}`);
  console.error('Fictional data only (src/seed). For a verified false positive add the marker  l360-allow  on that line.');
  process.exit(1);
}
console.log(`check-data: ${list.length} file(s) clean`);
