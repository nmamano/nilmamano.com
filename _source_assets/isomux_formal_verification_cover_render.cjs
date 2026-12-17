// Renders _source_assets/isomux_formal_verification_cover.html to the post cover.
// Run from the repo root: NODE_PATH=~/nil/commit-plot/node_modules node _source_assets/isomux_formal_verification_cover_render.cjs
const path = require('path');
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.resolve('_source_assets/isomux_formal_verification_cover.html'), { waitUntil: 'networkidle' });
  await p.waitForTimeout(800);
  await p.screenshot({ path: 'public/blog/isomux-formal-verification/cover.png' });
  await b.close();
})();
