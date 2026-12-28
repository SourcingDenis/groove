// Draws the link-preview card of every beat of the library: public/b/<slug>.png, 1200x630 (src/beats/cover.ts), and
// covers.json, by which the tests see that a beat was changed and its card was not. Run it after changing a beat.
//   node scripts/make-covers.mjs
// Needs Playwright with Chromium, like make-og.mjs; not part of the build.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BEATS } from '../src/beats/catalogue.ts';
import { COVER_H, COVER_W, coverSvg } from '../src/beats/cover.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'b');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const font = readFileSync(join(root, 'node_modules/@fontsource-variable/martian-mono/files/martian-mono-latin-wght-normal.woff2')).toString('base64');
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const made = {};
let bytes = 0;
try {
  const page = await browser.newPage({ viewport: { width: COVER_W, height: COVER_H }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><style>@font-face{font-family:Cover;font-weight:100 800;src:url(data:font/woff2;base64,${font})}body{margin:0}svg{display:block}</style><body></body>`);
  await page.evaluate(() => document.fonts.load('800 40px Cover'));
  for (const b of BEATS) {
    const svg = coverSvg(b, 'Cover');
    await page.evaluate((s) => { document.body.innerHTML = s; }, svg);
    const png = await page.screenshot({ type: 'png' });
    writeFileSync(join(out, `${b.slug}.png`), png);
    bytes += png.length;
    made[b.slug] = createHash('sha256').update(svg).digest('hex').slice(0, 16);
  }
} finally {
  await browser.close();
}
writeFileSync(join(root, 'scripts', 'covers.json'), JSON.stringify(made, null, 1) + '\n');
console.log(`${BEATS.length} covers, ${Math.round(bytes / 1024)} KB`);
