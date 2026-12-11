// Records one clip per scene with Playwright, sized to the narration length.
// Usage: node record.cjs <sceneIndex|all>
const { chromium } = require('playwright');
const fs = require('fs');
const { execSync } = require('child_process');
const DIR = __dirname;
const BASE = 'http://localhost:4180/';
const W = 1280, H = 720;
const dur = (i) => Number(execSync(`ffprobe -v error -show_entries format=duration -of csv=p=0 ${DIR}/audio/s${i}.mp3`).toString()) + 0.8;
const wait = (p, ms) => p.waitForTimeout(ms);

const OVERLAY = `
(() => {
  if (document.getElementById('tour-style')) return;
  const s = document.createElement('style'); s.id = 'tour-style';
  s.textContent = \`
  #tour-cap{position:fixed;inset-inline:0;bottom:28px;display:flex;justify-content:center;z-index:9999;pointer-events:none}
  #tour-cap div{background:#14161a;color:#f6f3ec;font:600 22px/1.3 'Heebo',sans-serif;padding:12px 26px;border-radius:999px;box-shadow:0 10px 30px rgba(0,0,0,.25);opacity:0;transform:translateY(10px);transition:all .35s}
  #tour-cap div.on{opacity:1;transform:none}
  #tour-cap b{color:#9aa6ff;font-weight:700;margin-inline-end:10px}
  .tour-hi{outline:4px solid #2b3cff !important;outline-offset:6px;border-radius:18px;transition:outline-color .3s}
  #tour-card{position:fixed;inset:0;z-index:10000;background:#f6f3ec;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;transition:opacity .7s}
  #tour-card h1{font:700 64px 'Frank Ruhl Libre',serif;color:#14161a;margin:0}
  #tour-card p{font:400 26px 'Heebo',sans-serif;color:#555;margin:0}
  #tour-card .tiles{display:grid;grid-template-columns:repeat(2,34px);gap:6px}
  #tour-card .tiles i{width:34px;height:34px;border-radius:8px;display:block}
  #tour-card small{font:400 18px 'Heebo',sans-serif;color:#777;margin-top:30px}
  .feedback-fab{display:none !important}\`;
  document.head.appendChild(s);
  const c = document.createElement('div'); c.id = 'tour-cap'; c.innerHTML = '<div></div>'; document.body.appendChild(c);
  window.tourCap = (n, t) => { const d = c.firstChild; d.classList.remove('on'); setTimeout(() => { d.innerHTML = (n ? '<b>' + n + '</b>' : '') + t; d.classList.add('on'); }, 200); };
  window.tourHi = (sel) => { document.querySelectorAll('.tour-hi').forEach(e => e.classList.remove('tour-hi')); const e = sel && document.querySelector(sel); if (e) { e.classList.add('tour-hi'); e.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
  window.tourCard = (title, sub, foot) => { const d = document.createElement('div'); d.id = 'tour-card'; d.innerHTML = '<div class="tiles"><i style="background:#a8e6cf"></i><i style="background:#8ecae6"></i><i style="background:#14213d"></i><i style="background:#d97b48"></i></div><h1>' + title + '</h1><p>' + sub + '</p>' + (foot ? '<small>' + foot + '</small>' : ''); document.body.appendChild(d); return d; };
  window.tourCardOff = () => { const d = document.getElementById('tour-card'); if (d) { d.style.opacity = 0; setTimeout(() => d.remove(), 800); } };
})();`;

async function go(p, hash) {
  await p.goto(BASE + '#/' + hash);
  await p.waitForSelector('.app');
  await wait(p, 350);
  await p.evaluate(OVERLAY);
}
const cap = (p, n, t) => p.evaluate(([n, t]) => window.tourCap(n, t), [n, t]);
const hi = (p, sel) => p.evaluate((s) => window.tourHi(s), sel);
const scroll = (p, y) => p.evaluate((y) => window.scrollTo({ top: y, behavior: 'smooth' }), y);
async function clickText(p, selector, text) {
  const el = p.locator(selector, { hasText: text }).first();
  if (await el.count()) { await el.scrollIntoViewIfNeeded(); await el.click(); return true; }
  return false;
}

const SCENES = [
  { // 0 intro — title card over the dashboard
    start: 'dashboard', run: async (p, d) => {
      await p.evaluate(() => window.tourCard('Legislation 360', 'כל חוק ההסדרים, במקום אחד — ומה הוא השיג בפועל', 'סיור של שלוש דקות · נתוני דמה'));
      await wait(p, 6000); await p.evaluate(() => window.tourCardOff()); await wait(p, 900);
      await cap(p, '', 'מההחלטה בחוברת המחליטים — ועד מדידת האפקטיביות');
      await wait(p, d - 6900);
    } },
  { // 1 dashboard
    start: 'dashboard', run: async (p, d) => {
      await cap(p, '1', 'לוח הבקרה'); await hi(p, '.kpis, .grid:has(.kpi)'); await wait(p, d * 0.5);
      await hi(p, '#decide'); await wait(p, d * 0.35);
      await hi(p, null); await hi(p, 'a.kpi[href*="sev=critical"]'); await wait(p, d * 0.15);
    } },
  { // 2 my work
    start: 'mine', run: async (p, d) => {
      await cap(p, '2', 'העבודה שלי'); await wait(p, d * 0.35);
      const ok = await clickText(p, 'button', 'בוצע');
      await wait(p, 600); await hi(p, '.toasts, .toast'); await wait(p, d * 0.65 - 600 - (ok ? 0 : 0));
    } },
  { // 3 items + item page
    start: 'items', run: async (p, d) => {
      await cap(p, '3', 'כל הפריטים ודף הפריט'); await hi(p, 'table.t'); await wait(p, d * 0.3);
      await p.goto(BASE + '#/item/it01'); await wait(p, 500); await p.evaluate(OVERLAY); await cap(p, '3', 'דף הפריט');
      await wait(p, d * 0.25); await scroll(p, 700); await wait(p, d * 0.2);
      await p.evaluate(() => document.querySelector('[id*="history"], #history')?.scrollIntoView({ behavior: 'smooth' })); await wait(p, d * 0.25 - 1000);
    } },
  { // 4 coordination + timeline
    start: 'coordination', run: async (p, d) => {
      await cap(p, '4', 'תיאומים'); await wait(p, d * 0.48);
      await p.goto(BASE + '#/timeline'); await wait(p, 400); await p.evaluate(OVERLAY); await cap(p, '4', 'לוח זמנים');
      await wait(p, d * 0.52 - 500);
    } },
  { // 5 effectiveness + in force
    start: 'effectiveness', run: async (p, d) => {
      await cap(p, '5', 'מדידת אפקטיביות — הכלי מול היעד'); await clickText(p, '[role=tab]', 'תפיסת המדידה'); await wait(p, d * 0.35);
      await p.goto(BASE + '#/in-force'); await wait(p, 500); await p.evaluate(OVERLAY); await cap(p, '5', 'תצפיות ב-12, 24 ו-36 חודשים · שלושה קווים בכל גרף');
      await hi(p, 'svg'); await wait(p, d * 0.4); await scroll(p, 900); await wait(p, d * 0.25 - 600);
    } },
  { // 6 wizard
    start: 'wizard?card=mc1', run: async (p, d) => {
      await cap(p, '6', 'אשף כרטיס המדידה — שבעה שלבים'); await hi(p, 'nav.steps'); await wait(p, d * 0.2);
      const steps = p.locator('nav.steps button');
      const n = await steps.count();
      for (let i = 1; i < Math.min(n, 8); i++) { await steps.nth(i).click(); await wait(p, 300); await hi(p, 'nav.steps'); await wait(p, (d * 0.7) / 7 - 300); }
      await wait(p, d * 0.1);
    } },
  { // 7 outro
    start: 'metrics', run: async (p, d) => {
      await cap(p, '', 'כל מספר מחושב לפי כלל — במילון המדדים'); await wait(p, d * 0.55);
      await p.evaluate(() => window.tourCard('Legislation 360', 'מחושב, לא מנוחש · הכלי מול היעד · ערך חסר מסומן, לא מומצא', 'המדריך המלא והמילון — בתפריט "עזרה וניהול"'));
      await wait(p, d * 0.45);
    } },
];

async function record(i) {
  const d = dur(i) * 1000;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: `${DIR}/raw`, size: { width: W, height: H } }, reducedMotion: 'no-preference' });
  await ctx.addInitScript(() => { try { localStorage.setItem('l360.hero.hidden', '1'); } catch {} });
  const t0 = Date.now();
  const p = await ctx.newPage();
  await go(p, SCENES[i].start);
  const offset = (Date.now() - t0) / 1000;
  await SCENES[i].run(p, d);
  const video = p.video();
  await ctx.close(); await b.close();
  const src = await video.path();
  fs.renameSync(src, `${DIR}/raw/s${i}.webm`);
  fs.writeFileSync(`${DIR}/raw/s${i}.json`, JSON.stringify({ offset, dur: d / 1000 }));
  console.log(`scene ${i}: offset ${offset.toFixed(2)}s, length ${(d / 1000).toFixed(2)}s`);
}

(async () => {
  fs.mkdirSync(`${DIR}/raw`, { recursive: true });
  const arg = process.argv[2] ?? 'all';
  const list = arg === 'all' ? SCENES.map((_, i) => i).filter((i) => fs.existsSync(`${DIR}/audio/s${i}.mp3`)) : arg.split(',').map(Number);
  for (const i of list) await record(i);
})();
