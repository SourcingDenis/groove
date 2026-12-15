// Regenerates the logo: a 16-step sequencer ring bent into a G, its crossbar two pads, the four beats lit amber.
//   node scripts/make-icon.mjs            public/icon.svg, logo.svg and the PNG icons
//   node scripts/make-icon.mjs --svg-only just the SVGs
// The PNG step needs Playwright with Chromium; it is not a dependency of the project and not part of the build.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BG = '#111113';
const INK = '#ececee';
const AMBER = '#ffb400';

const rad = (d) => ((d - 90) * Math.PI) / 180;
const pt = (r, d) => [256 + r * Math.cos(rad(d)), 256 + r * Math.sin(rad(d))].map((v) => +v.toFixed(2));
function sector(r1, r2, a1, a2, fill) {
  const [x1, y1] = pt(r2, a1), [x2, y2] = pt(r2, a2), [x3, y3] = pt(r1, a2), [x4, y4] = pt(r1, a1);
  return `<path d="M${x1} ${y1}A${r2} ${r2} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r1} ${r1} 0 0 0 ${x4} ${y4}Z" fill="${fill}" stroke="${fill}" stroke-width="10" stroke-linejoin="round"/>`;
}

/** The mark alone, in a 512×512 box centred on 256,256. */
export function mark() {
  const r1 = 122, r2 = 178, gap = 6;
  const o = [];
  for (let i = 0; i < 16; i++) {
    if (i >= 1 && i <= 3) continue; // the mouth of the G
    o.push(sector(r1, r2, i * 22.5 + gap / 2, (i + 1) * 22.5 - gap / 2, i % 4 === 0 ? AMBER : INK));
  }
  // the crossbar: two pads from the centre out to the ring's edge, as thick as the ring, sitting on its lower arc
  const h = r2 - r1 + 10, x0 = 262, w = (r2 + 5 - (x0 - 256) - 14) / 2, y = 256 - h - 4;
  o.push(`<rect x="${x0}" y="${y}" width="${w}" height="${h}" rx="9" fill="${AMBER}"/>`);
  o.push(`<rect x="${x0 + w + 14}" y="${y}" width="${w}" height="${h}" rx="9" fill="${INK}"/>`);
  return o.join('');
}

const svg = ({ rx = 112, scale = 1, title = true } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${title ? '<title>Groove</title>' : ''}<rect width="512" height="512" rx="${rx}" fill="${BG}"/>` +
  (scale === 1 ? mark() : `<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">${mark()}</g>`) + '</svg>\n';

const icon = svg();
writeFileSync(join(root, 'public/icon.svg'), icon);
// the bare mark on a transparent background, for the site header and anywhere on a dark surface
writeFileSync(join(root, 'public/logo.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="54 54 404 404"><title>Groove</title>${mark()}</svg>\n`);

if (!process.argv.includes('--svg-only')) {
  const { chromium } = createRequire(join(root, 'package.json'))('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const shoot = async (file, size, source) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${source.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    await page.screenshot({ path: join(root, 'public', file), omitBackground: true });
  };
  await shoot('icon-192.png', 192, icon);
  await shoot('icon-512.png', 512, icon);
  // maskable: full bleed, the mark inside the 80 % safe circle
  await shoot('icon-maskable-512.png', 512, svg({ rx: 0, scale: 0.72, title: false }));
  // iOS rounds the corners itself
  await shoot('apple-touch-icon.png', 180, svg({ rx: 0, scale: 0.86, title: false }));
  await browser.close();
}
