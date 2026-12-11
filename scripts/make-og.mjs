// Regenerates public/og-image.png (the 1200x630 link-preview card).
//   1. npm run dev            (in another terminal)
//   2. node scripts/make-og.mjs [http://localhost:5173/]
// Needs Playwright with Chromium installed; it is not a dependency of the project and not part of the build.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const url = process.argv[2] ?? 'http://localhost:5173/';

const browser = await chromium.launch();
try {
  // 1. the app as a phone shows it (webdriver is on, so the welcome tour stays closed)
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await phone.goto(url);
  await phone.waitForSelector('.slot');
  await phone.waitForTimeout(600);
  const shot = (await phone.screenshot()).toString('base64');
  await phone.close();

  // 2. the card
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(join(root, 'scripts', 'og.html')).href);
  await page.evaluate((b64) => new Promise((resolve) => {
    const img = document.getElementById('shot');
    img.onload = resolve;
    img.src = 'data:image/png;base64,' + b64;
  }), shot);
  const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1200, height: 630 } });
  writeFileSync(join(root, 'public', 'og-image.png'), png);
  console.log(`public/og-image.png  ${png.length} bytes`);
} finally {
  await browser.close();
}
