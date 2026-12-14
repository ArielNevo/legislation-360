// QA flows (Chromium): role landing pages, cross-screen number consistency, keyboard-only navigation,
// undo, and negative authorization through the UI. Usage: node qa/e2e/flows.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE ?? 'http://localhost:4180/';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };

async function fresh(b, opts = {}) {
  const { welcome, ...o } = opts; void welcome;
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...o });
  if (!opts.welcome) await ctx.addInitScript(() => localStorage.setItem('l360.welcome.done', 'true'));
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, p, errors };
}
const asRole = async (p, personId) => { await p.evaluate((id) => localStorage.setItem('l360.me', JSON.stringify(id)), personId); };

(async () => {
  const b = await chromium.launch();

  // 1. Role landing pages
  {
    const { ctx, p, errors } = await fresh(b);
    await p.goto(BASE); await p.waitForSelector('.app');
    const people = await p.evaluate(() => JSON.parse(localStorage.getItem('l360.db') ?? 'null')?.data?.people ?? null);
    // The db is saved on the first write; read the role switcher instead.
    const options = await p.$$eval('.who select option', (os) => os.map((o) => ({ id: o.value, label: o.textContent })));
    const firstOf = (needle) => options.find((o) => o.label.includes(needle))?.id;
    const expect = { 'מתכלל חוק ההסדרים': 'dashboard', 'רפרנט': 'mine', 'מבנה חקיקה': 'mine', 'מתכלל הבניית החקיקה': 'drafting', 'אחראי מדידה': 'effectiveness', 'הנהלה': 'dashboard', 'מנהל מערכת': 'admin' };
    for (const [label, route] of Object.entries(expect)) {
      const id = firstOf(label);
      if (!id) { check(`landing for "${label}"`, false, 'role not in switcher'); continue; }
      await p.goto(BASE + '#/dashboard'); await p.waitForSelector('.app');
      await p.selectOption('.who select', id); await p.waitForTimeout(300);
      check(`landing for "${label}" → #/${route}`, p.url().endsWith('#/' + route), p.url().split('#')[1]);
    }
    check('no page errors while switching roles', errors.length === 0, errors.join(' | '));
    void people;
    await ctx.close();
  }

  // 2. Cross-screen consistency: dashboard critical KPI = rows in the critical items view
  {
    const { ctx, p } = await fresh(b);
    await p.goto(BASE + '#/dashboard'); await p.waitForSelector('.app');
    const kpi = await p.$eval('a.kpi[href*="sev=critical"]', (a) => Number(a.querySelector('.value, .num, strong, b')?.textContent?.match(/\d+/)?.[0] ?? a.textContent.match(/(\d+)\s*\/\s*\d+/)?.[1]));
    await p.click('a.kpi[href*="sev=critical"]'); await p.waitForTimeout(400);
    const listed = await p.$eval('[aria-live="polite"]', (e) => Number(e.textContent.match(/\d+/)[0]));
    check('dashboard "critical" KPI equals items listed under the critical filter', kpi === listed, `KPI ${kpi}, list ${listed}`);
    const navBadge = await p.$eval('a[href="#/mine"] .count, a[href="#/mine"] .badge', (e) => Number(e.textContent)).catch(() => NaN);
    await p.goto(BASE + '#/mine'); await p.waitForTimeout(400);
    const mineLede = await p.$eval('main .lede', (e) => e.textContent).catch(() => '');
    check('"my work" nav badge matches the my-work summary', !Number.isNaN(navBadge) && mineLede.includes(String(navBadge)), `badge ${navBadge}; lede "${mineLede.trim()}"`);
    await ctx.close();
  }

  // 3. Keyboard only: skip link, then reach and open a KPI with Enter
  {
    const { ctx, p } = await fresh(b);
    await p.goto(BASE + '#/dashboard'); await p.waitForSelector('.app');
    await p.keyboard.press('Tab');
    const first = await p.evaluate(() => document.activeElement?.textContent?.trim());
    check('first Tab stop is the skip link', /דילוג/.test(first ?? ''), first);
    await p.keyboard.press('Enter');
    const inMain = await p.evaluate(() => !!document.activeElement?.closest('main') || document.activeElement?.id === 'main');
    check('skip link moves focus into main', inMain);
    let reached = false;
    for (let i = 0; i < 40 && !reached; i++) {
      await p.keyboard.press('Tab');
      reached = await p.evaluate(() => document.activeElement?.matches('a.kpi[href*="sev=critical"]'));
    }
    if (reached) { await p.keyboard.press('Enter'); await p.waitForTimeout(300); }
    check('critical KPI reachable by Tab and opens with Enter', reached && p.url().includes('sev=critical'), p.url().split('#')[1]);
    const focusVisible = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none' || document.activeElement.tagName === 'H1');
    check('focus is visible or moved to the page heading after navigation', focusVisible);
    await ctx.close();
  }

  // 4. Undo from the toast restores the previous value
  {
    const { ctx, p } = await fresh(b);
    await p.goto(BASE + '#/mine'); await p.waitForSelector('.app');
    const before = await p.locator('button', { hasText: 'בוצע' }).count();
    await p.locator('button', { hasText: 'בוצע' }).first().click(); await p.waitForTimeout(300);
    const after = await p.locator('button', { hasText: 'בוצע' }).count();
    await p.locator('.toast button', { hasText: 'ביטול' }).click(); await p.waitForTimeout(400);
    const restored = await p.locator('button', { hasText: 'בוצע' }).count();
    check('marking a task done removes it, and undo brings it back', after === before - 1 && restored === before, `${before} → ${after} → ${restored}`);
    await ctx.close();
  }

  // 5. Negative authorization through the UI: a referent cannot edit someone else's item
  {
    const { ctx, p } = await fresh(b);
    await p.goto(BASE + '#/dashboard'); await p.waitForSelector('.app');
    const ref = await p.$$eval('.who select option', (os) => os.find((o) => o.textContent.includes('רפרנט'))?.value);
    await p.selectOption('.who select', ref); await p.waitForTimeout(300);
    // find an item whose lead is not this referent: open items, pick a row whose lead name differs
    const myName = (await p.$eval('.who select', (s) => s.selectedOptions[0].textContent)).split(' · ')[0];
    await p.goto(BASE + '#/items'); await p.waitForTimeout(400);
    const href = await p.$$eval('table.t tbody tr', (rows, me) => {
      for (const r of rows) { if (!r.textContent.includes(me)) { const a = r.querySelector('a[href^="#/item/"]'); if (a) return a.getAttribute('href'); } }
      return null;
    }, myName);
    await p.goto(BASE + href); await p.waitForTimeout(400);
    const quick = p.locator('button', { hasText: 'עריכה מהירה' });
    let outcome = 'no quick-edit button';
    if (await quick.count()) {
      await quick.click(); await p.waitForTimeout(200);
      const editable = await p.locator('dialog input:not([disabled]), dialog select:not([disabled]), .drawer input:not([disabled]), .drawer select:not([disabled])').count();
      outcome = `quick edit opens with ${editable} editable fields`;
      if (editable) {
        const f = p.locator('dialog input:not([disabled]), .drawer input:not([disabled])').first();
        await f.fill('99').catch(() => undefined);
        await p.locator('dialog button[type=submit], .drawer button[type=submit], .drawer button.primary').first().click().catch(() => undefined);
        await p.waitForTimeout(400);
        const err = await p.locator('.toast.err, .toast[data-err], .toast').allTextContents();
        outcome += `; toast: ${err.join(' | ')}`;
      }
    }
    check(`referent on another referent's item (${href}) cannot save edits`, /no quick-edit button|0 editable|אין הרשאה/.test(outcome), outcome);
    await ctx.close();
  }

  // 6. The fixed demo date drives "today", not the system clock
  {
    const { ctx, p } = await fresh(b);
    await ctx.addInitScript(() => { const D = Date; const fake = new D('2030-01-01T09:00:00Z').getTime(); Date.now = () => fake; });
    await p.goto(BASE + '#/dashboard'); await p.waitForSelector('.app');
    const top = await p.textContent('.top');
    check('header shows the demo date even when the clock says 2030', top.includes('11.12.2026'), top.match(/\d\d\.\d\d\.\d{4}/)?.[0]);
    await ctx.close();
  }

  // 7. Booklet decisions: Treasury least-privilege nav, then a full round across roles (lead → referent → Treasury) and a CDO card
  {
    const { ctx, p, errors } = await fresh(b);
    const as = async (id, route) => { await p.goto(BASE + '#/decisions'); await p.waitForSelector('.app'); await asRole(p, id); await p.goto(BASE + '#/' + route); await p.reload(); await p.waitForSelector('h1'); await p.waitForTimeout(300); };
    await as('p61', '');
    check('Treasury lands on #/decisions', p.url().includes('#/decisions') || (await p.textContent('h1')).includes('החלטות'), p.url().split('#')[1]);
    const nav = await p.$$eval('#side-nav a', (as) => as.map((a) => a.getAttribute('href')));
    check('Treasury nav holds only decisions, measurement cards (read only), the archive and help', nav.every((h) => ['#/decisions', '#/cards', '#/archive', '#/guide', '#/glossary'].includes(h)), nav.join(','));
    await as('p61', 'items');
    check('Treasury typing #/items sees the decisions screen instead', (await p.textContent('h1')).includes('החלטות החוברת'));
    await as('p01', 'decision/dec1');
    await p.click('button:has-text("הפצה לרפרנט")');
    await p.selectOption('dialog select', { index: 1 });
    await p.click('dialog button[type=submit]'); await p.waitForTimeout(300);
    check('lead distributes a received decision with a referent', (await p.textContent('#where')).includes('נמצאת 0 ימים'), (await p.textContent('.now-line')).slice(0, 80));
    await as('p05', 'decision/dec2');
    const refBtn = await p.$('button:has-text("הערות נשלחו לאוצר")');
    check('assigned referent sees "comments sent to the Treasury"', !!refBtn);
    if (refBtn) { await refBtn.click(); await p.click('dialog button[type=submit]'); await p.waitForTimeout(300); }
    check('decision moves to "awaiting the Treasury"', (await p.textContent('.now-line')).includes('ממתינים לתשובות מהאוצר'));
    await as('p06', 'decision/dec2');
    check('another referent has no action on it', !(await p.$('button:has-text("הערות נשלחו לאוצר")')));
    await as('p61', 'decision/dec2');
    await p.click('button:has-text("תשובות האוצר התקבלו")');
    await p.fill('dialog textarea', 'צירפנו תשובות (דמה)');
    await p.click('dialog button[type=submit]'); await p.waitForTimeout(300);
    const where = await p.textContent('#where');
    check('Treasury answer opens round 2 for the referent', where.includes('הופץ לרפרנט') && where.includes('צירפנו תשובות'), where.slice(0, 120));
    check('Treasury sees the measurement section read-only (no create button)', !!(await p.$('#anchors')) && !(await p.$('#anchors button:has-text("פתיחת כרטיס עוגנים")')));
    await as('p05', 'decision/dec2');
    check('the assigned referent may close the decision ("סיום טיפול")', !!(await p.$('button:has-text("סיום טיפול")')));
    await as('p50', 'cards');
    check('CDO desk lists decisions with a next step', (await p.$$eval('table.t tbody tr', (r) => r.length)) > 0 && (await p.textContent('main')).includes('הצעד הבא'));
    await as('p50', 'decision/dec2');
    await p.click('button:has-text("פתיחת כרטיס עוגנים")'); await p.waitForTimeout(300);
    check('CDO opens an anchor card: four anchors shown as "not measured"', (await p.$$eval('#anchors .anchor', (x) => x.length)) === 4 && (await p.textContent('#anchors')).includes('טרם נמדד'));
    check('no page errors in the decisions flow', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 8. Archive of past Arrangements Laws: search from the home cockpit, Hebrew forms, operators, a Knesset source link
  {
    const { ctx, p } = await fresh(b);
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(BASE + '#/dashboard'); await p.waitForSelector('.app');
    await p.fill('#dash-archive-q', 'נמלים'); await p.press('#dash-archive-q', 'Enter');
    await p.waitForSelector('.results .result', { timeout: 10000 });
    check('home search box opens the archive with results', (await p.evaluate(() => location.hash)).includes('tab=search') && (await p.$$eval('.results .result', (r) => r.length)) > 0);
    check('archive results link to the Knesset legislation database', (await p.$$eval('.results a[href*="knesset.gov.il"]', (a) => a.length)) > 0);
    await p.fill('input[type=search]', '"רשות מקרקעי ישראל"'); await p.waitForTimeout(400);
    const phrase = await p.$$eval('.results .result', (r) => r.length);
    check('quoted phrase search returns results', phrase > 0, `${phrase}`);
    await p.fill('input[type=search]', 'חברה מתחילה'); await p.waitForTimeout(400);
    check('extractive answer quotes sentences with a citation number that opens the result', (await p.$$eval('.extract .cite', (c) => c.length)) > 0);
    await p.click('.extract .cite'); await p.waitForTimeout(200);
    check('citation moves focus to the cited result', await p.evaluate(() => document.activeElement?.classList.contains('result')));
    await p.fill('input[type=search]', '2242332'); await p.waitForTimeout(400);
    check('a Knesset id finds the law first', (await p.textContent('.results .result')).includes('2026'));
    await p.fill('input[type=search]', 'ארנונע'); await p.waitForTimeout(400);
    check('a typo offers "did you mean"', /ארנונה/.test(await p.textContent('main')));
    await p.click('[role=tab]:has-text("חוקים לפי שנים")'); await p.waitForTimeout(300);
    check('cycles tab lists 2017–2018 and shows 2027 as pending, with no law', (await p.textContent('main')).includes('2017') && (await p.textContent('main')).includes('אין חוק שהתקבל'));
    check('no page errors in the archive flow', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 9. First visit: the welcome window explains the three questions and starts each role in its own place
  {
    const { ctx, p, errors } = await fresh(b, { welcome: true });
    await p.goto(BASE); await p.waitForSelector('.app');
    check('first visit opens the welcome window', await p.isVisible('dialog.welcome-dlg'));
    await p.click('.role-card:has-text("אחראי מדידה")'); await p.waitForTimeout(300);
    check('choosing "measurement lead" starts at the measurement screen', p.url().endsWith('#/effectiveness'), p.url().split('#')[1]);
    await p.reload(); await p.waitForSelector('.app'); await p.waitForTimeout(300);
    check('the welcome window does not return after a choice', !(await p.isVisible('dialog.welcome-dlg')));
    check('the area bar marks "measurement" as current', (await p.textContent('.area-link[aria-current]'))?.includes('מדידה'));
    check('no page errors in the welcome flow', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  await b.close();
  fs.writeFileSync(path.join(__dirname, '..', 'evidence', 'flows.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
})();
