// Renders _source_assets/typescript_native_fv_cover_<name>.html to <out dir>/cover-<name>.png.
// Run from the repo root: NODE_PATH=~/nil/commit-plot/node_modules node _source_assets/typescript_native_fv_cover_render.cjs <out dir> a b c
const path = require('path');
const { chromium } = require('playwright-core');
(async () => {
  const [out, ...names] = process.argv.slice(2);
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  await Promise.all(names.map(async (n) => {
    const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
    await p.goto('file://' + path.resolve(`_source_assets/typescript_native_fv_cover_${n}.html`), { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(out, `cover-${n}.png`) });
  }));
  await b.close();
})();
