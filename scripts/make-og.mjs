// Regenerates the link-preview card: public/og-image.svg (the source) and public/og-image.png
// (1200x630 raster of it; Facebook, X, LinkedIn, Telegram, WhatsApp and iMessage do not accept SVG).
//   node scripts/make-og.mjs
// The PNG step needs Playwright with Chromium; it is not a dependency of the project and not part of the build.
// Pass --svg-only to skip it. The beat is the landing page's own (src/ui/site/story/beat.ts), the logo is src/ui/logo.ts.
// A preview is often 300 px wide: a few large shapes and one line of small text, nothing finer.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { markSvg } from '../src/ui/logo.ts';
import { TRACKS } from '../src/ui/site/story/beat.ts';
import { NOW as AMBER, TEXT as INK, TRACK_COLORS } from '../src/visual/palette.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const W = 1200;
const H = 630;

// the dark theme's tokens (src/ui/app.css)
const BG = '#111214';
const SOFT = '#adb0b7';
const WORDS = "'Onest', system-ui, sans-serif";

const M = 64; // margin
const GRID = { y: 330, w: W - 2 * M, h: H - 330 - 52, gap: 8 };
const COL = (GRID.w + GRID.gap) / 16;
const ROW = (GRID.h + GRID.gap) / TRACKS.length;
const NOW = 8; // the step being played

const text = (x, y, size, fill, s, attrs = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${attrs}>${s}</text>`;

function grid() {
  const o = [];
  TRACKS.forEach((t, r) => {
    for (let s = 0; s < 16; s++) {
      const hit = t.hits.includes(s);
      const box = `x="${(M + s * COL).toFixed(2)}" y="${(GRID.y + r * ROW).toFixed(2)}" width="${(COL - GRID.gap).toFixed(2)}" height="${(ROW - GRID.gap).toFixed(2)}" rx="7"`;
      o.push(`<rect ${box} fill="${hit ? TRACK_COLORS[t.c] : s % 4 === 0 ? '#33363b' : '#26282c'}"/>`);
      if (hit && s === NOW) o.push(`<rect ${box} fill="#fff" opacity=".55"/>`);
    }
  });
  return o.join('');
}
const headX = M + NOW * COL - GRID.gap / 2;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${WORDS}">
<title>Groove — make beats and jam live, right in the browser</title>
<defs>
  <radialGradient id="warm" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(180 60) scale(760 420)"><stop offset="0" stop-color="${AMBER}" stop-opacity=".2"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient>
  <linearGradient id="tail" x1="1" x2="0"><stop offset="0" stop-color="${AMBER}" stop-opacity=".26"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="${BG}"/>
<rect width="${W}" height="${H}" fill="url(#warm)"/>
<svg x="${M}" y="44" width="60" height="60" viewBox="54 54 404 404">${markSvg()}</svg>
${text(M + 78, 88, 40, INK, 'Groove', 'font-weight="700" letter-spacing="-1"')}
${text(W - M, 85, 25, SOFT, 'Free · offline · no install', 'text-anchor="end" font-weight="500"')}
${text(M - 4, 200, 76, INK, 'Make beats and jam live', 'font-weight="700" letter-spacing="-3"')}
${text(M - 4, 284, 76, AMBER, 'right in the browser', 'font-weight="700" letter-spacing="-3"')}
${grid()}
<rect x="${(headX - 1.5 * COL).toFixed(2)}" y="${GRID.y - 10}" width="${(1.5 * COL).toFixed(2)}" height="${GRID.h + 20}" fill="url(#tail)"/>
<rect x="${(headX - 2.5).toFixed(2)}" y="${GRID.y - 14}" width="5" height="${GRID.h + 28}" rx="2.5" fill="${AMBER}"/>
</svg>
`;
writeFileSync(join(root, 'public', 'og-image.svg'), svg);
console.log(`public/og-image.svg  ${svg.length} bytes`);

if (!process.argv.includes('--svg-only')) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const onest = readFileSync(join(root, 'node_modules/@fontsource-variable/onest/files/onest-latin-wght-normal.woff2')).toString('base64');
    await page.setContent(`<!doctype html><style>@font-face{font-family:Onest;font-weight:100 900;src:url(data:font/woff2;base64,${onest})}</style><body style="margin:0;background:${BG}">${svg}</body>`);
    await page.evaluate(() => document.fonts.load('700 76px Onest'));
    const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: W, height: H } });
    writeFileSync(join(root, 'public', 'og-image.png'), png);
    console.log(`public/og-image.png  ${png.length} bytes`);
  } finally {
    await browser.close();
  }
}
