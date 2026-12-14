// QA sweep: every route × 4 viewports (Chromium). Records console/page errors, horizontal overflow,
// axe-core WCAG 2.1 A/AA violations, localStorage keys touched, and "after" screenshots.
// Usage: npx vite preview --port 4180 &  then  node qa/e2e/sweep.cjs [--shots]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = process.env.BASE ?? 'http://localhost:4180/';
const OUT = path.join(__dirname, '..', 'evidence');
const SHOTS = process.argv.includes('--shots');
const VIEWPORTS = [[1440, 900], [1024, 768], [768, 1024], [390, 844]];
const ROUTES = ['dashboard', 'dashboard?welcome=1', 'mine', 'items', 'item/it01', 'item/law3', 'coordination', 'drafting', 'timeline', 'effectiveness', 'wizard', 'wizard?card=mc1', 'in-force', 'guide', 'glossary', 'metrics', 'intake', 'ai', 'admin', 'decisions', 'decision/dec6', 'decision/dec12', 'decisions-analysis', 'cards', 'archive', 'archive?tab=topics', 'archive?tab=search&q=דיור', 'archive?tab=search&q=ארנונה', 'archive?tab=cycles', 'archive?tab=amended', 'archive?tab=docs', 'archive?tab=history', 'archive?tab=sources'];

(async () => {
  const b = await chromium.launch();
  const results = [];
  const foreignKeys = new Set();
  for (const [w, h] of VIEWPORTS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    // A key that belongs to another app on the shared origin must survive untouched.
    await ctx.addInitScript(() => {
      localStorage.setItem('l360.welcome.done', 'true');
      if (!localStorage.getItem('other-app.key')) localStorage.setItem('other-app.key', 'keep-me');
      const set = Storage.prototype.setItem, rm = Storage.prototype.removeItem, clr = Storage.prototype.clear;
      window.__touched = [];
      Storage.prototype.setItem = function (k, v) { window.__touched.push('set:' + k); return set.call(this, k, v); };
      Storage.prototype.removeItem = function (k) { window.__touched.push('rm:' + k); return rm.call(this, k); };
      Storage.prototype.clear = function () { window.__touched.push('clear'); return clr.call(this); };
    });
    const p = await ctx.newPage();
    for (const r of ROUTES) {
      const errors = [];
      const onErr = (e) => errors.push(String(e));
      const onCon = (m) => { if (m.type() === 'error') errors.push(m.text()); };
      p.on('pageerror', onErr); p.on('console', onCon);
      await p.goto(BASE + '#/' + r);
      await p.waitForSelector('.app', { timeout: 10000 });
      await p.waitForTimeout(600);
      const info = await p.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        h1: document.querySelector('h1')?.textContent?.trim() ?? '',
        touched: window.__touched.filter((k) => !k.startsWith('set:other-app')),
        other: localStorage.getItem('other-app.key'),
      }));
      await p.evaluate(AXE);
      const axe = await p.evaluate(async () => {
        // Exclude the screenshot-only mail preview iframe and the video element's native controls.
        const res = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
        return res.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(' ') }));
      });
      info.touched.forEach((k) => { const key = k.replace(/^(set|rm):/, ''); if (k === 'clear' || !key.startsWith('l360.')) foreignKeys.add(k); });
      results.push({ viewport: `${w}`, route: r, h1: info.h1, overflowPx: info.overflow, otherKeyIntact: info.other === 'keep-me', errors, axe });
      if (SHOTS && (w === 1440 || w === 390)) await p.screenshot({ path: path.join(OUT, 'after', `${w}-${r.replace(/[/?=]/g, '-')}.jpg`), quality: 70, type: 'jpeg' });
      p.off('pageerror', onErr); p.off('console', onCon);
    }
    await ctx.close();
  }
  await b.close();
  fs.writeFileSync(path.join(OUT, 'sweep.json'), JSON.stringify({ at: new Date().toISOString(), base: BASE, foreignKeys: [...foreignKeys], results }, null, 1));
  const bad = results.filter((r) => r.errors.length || r.overflowPx > 1 || !r.otherKeyIntact || r.axe.some((a) => a.impact === 'critical' || a.impact === 'serious'));
  const axeIds = {};
  results.forEach((r) => r.axe.forEach((a) => { axeIds[`${a.id} (${a.impact})`] = (axeIds[`${a.id} (${a.impact})`] ?? 0) + 1; }));
  console.log(`pages checked: ${results.length}; with a problem: ${bad.length}; foreign storage keys touched: ${foreignKeys.size ? [...foreignKeys].join(', ') : 'none'}`);
  console.log('axe violations by rule (pages):', JSON.stringify(axeIds));
  bad.slice(0, 25).forEach((r) => console.log(`- ${r.viewport} ${r.route}: overflow ${r.overflowPx}px, errors ${r.errors.length}, axe ${r.axe.map((a) => a.id + ':' + a.impact).join(',')}`));
})();
