const fs = require('fs');
const { chromium } = require('/home/nil/nil/isomux/node_modules/playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-proxy-server'] });
  const ctx = await b.newContext({ viewport: { width: 560, height: 900 }, deviceScaleFactor: 3, colorScheme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('isomux-theme', 'nord'); } catch {} });
  await ctx.route(/google-analytics|googletagmanager|\/analytics\.js/, r => r.abort());
  await ctx.route(/demo-entry\.js/, r => r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync('/home/nil/nil/decision-feed-videos/demo-main/demo-entry.js', 'utf8') }));
  const p = await ctx.newPage();
  await p.goto('https://isomux.com/demo', { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(3000); await p.keyboard.press('i'); await p.waitForTimeout(2000);
  for (const id of ['dea0ac03','dea0ac08']) {
    const c = p.locator(`div[data-ask="${id}"]`).last();
    await c.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(400);
    await c.screenshot({ path: `_source_assets/decision_feed_isomux_cover_${id === "dea0ac03" ? "pick" : "page"}.png` });
  }
  await b.close();
})();
