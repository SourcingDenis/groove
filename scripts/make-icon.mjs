// Regenerates the logo (geometry in src/ui/logo.ts): a 16-step sequencer ring bent into a G, its crossbar two pads, the four beats lit amber.
//   node scripts/make-icon.mjs            public/icon.svg, logo.svg and the PNG icons
//   node scripts/make-icon.mjs --svg-only just the SVGs
// The PNG step needs Playwright with Chromium; it is not a dependency of the project and not part of the build.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
import { LOGO_BG as BG, markSvg as mark } from '../src/ui/logo.ts';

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
