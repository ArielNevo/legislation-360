// Builds the Apps Script pilot bundle into gas/dist (push with: cd gas && clasp push).
// 1) the web app with VITE_RUNTIME=gas, inlined into one Index.html (HtmlService serves a single file);
// 2) the shared server handler as the global `L360` (gas/dist/server.js); 3) Code.js + appsscript.json.
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = 'gas/dist', web = 'gas/.web';
rmSync(out, { recursive: true, force: true }); rmSync(web, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
execSync(`npx vite build --outDir ${web} --base ./`, { stdio: 'inherit', env: { ...process.env, VITE_RUNTIME: 'gas', VITE_ACCESS_CODE_HASH: '' } });

let html = readFileSync(join(web, 'index.html'), 'utf8');
const assets = join(web, 'assets');
for (const f of readdirSync(assets)) {
  const body = readFileSync(join(assets, f), 'utf8');
  if (f.endsWith('.css')) {
    // Self-hosted fonts cannot be served by HtmlService: drop @font-face, the stack falls back to system fonts.
    const css = body.replace(/@font-face\s*{[^}]*}/g, '');
    html = html.replace(new RegExp(`<link[^>]+${f}[^>]*>`), () => `<style>${css}</style>`);
  } else if (f.endsWith('.js') && html.includes(f)) {
    html = html.replace(new RegExp(`<script[^>]+${f}[^>]*></script>`), () => `<script type="module">${body.replace(/<\/script/g, '<\\/script')}</script>`);
  }
}
writeFileSync(join(out, 'Index.html'), html);
execSync(`npx rolldown gas/src/entry.ts --format iife --name L360 --file ${out}/server.js`, { stdio: 'inherit' });
copyFileSync('gas/src/Code.js', join(out, 'Code.js'));
copyFileSync('gas/src/appsscript.json', join(out, 'appsscript.json'));
rmSync(web, { recursive: true, force: true });
console.log('gas/dist ready: Index.html, server.js, Code.js, appsscript.json');
