// node promo/looks/make.mjs <id …> [--samples 8] [--workers 4] [--px 0.67] [--still 0,30,whole,card] [--sound] [--only 0-140,690-780]: a reel, sound, frames and video in promo/out/reels.
// --only draws those frames again and takes the others from the last time.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
/** the rest are ideas, drawn by the crown */
const LOOKS = ['crown', 'chase', 'angle', 'train', 'sand', 'word'];
const root = path.resolve(import.meta.dirname, '../..'), out = path.join(root, 'promo/out');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const samples = +opt('samples', 8), workers = +opt('workers', 4), px = opt('px', '1'), still = opt('still', ''), only = opt('only', '').split(',').filter(Boolean).map((r) => r.split('-').map(Number)), ids = args.filter((a) => !a.startsWith('--'));
if (!ids.length) { console.log('which one? crown, chase, angle, train, sand, word, or an idea from ideas.ts'); process.exit(1); }

const server = await createServer({ configFile: path.join(root, 'promo/vite.config.mjs'), server: { port: 5210, strictPort: false, hmr: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
// a browser a page: the pages of one browser all wait for its single process that draws
const browsers = [], open = async (id) => {
  const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] }); browsers.push(browser);
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', (e) => { console.error(e.stack ?? e.message); process.exitCode = 1; });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|willReadFrequently/.test(m.text()) && console.error(m.text()));
  await page.goto(`${url}promo/looks/page.html?still&px=${px}&id=${id}`);
  await page.waitForFunction('window.ready', null, { timeout: 25000 });
  return page;
};
try {
  for (const id of ids) {
    const name = `${LOOKS.includes(id) ? 'look' : 'crown'}-${id}`, dir = path.join(out, 'frames', name), t0 = Date.now();
    fs.mkdirSync(dir, { recursive: true });
    const first = await open(id), total = await first.evaluate('total'), seconds = await first.evaluate('score.seconds');
    const shoot = async (page, n, to) => { await page.evaluate(([n, s]) => window.frame(n, s), [n, samples]); await page.screenshot({ path: to, type: 'jpeg', quality: 94 }); };
    if (still) { for (const n of still.split(',')) await shoot(first, /\d/.test(n) ? +n : await first.evaluate((n) => window.mark(n), n), path.join(dir, `still-${n.padStart(4, '0')}.jpg`)); console.log(`${name}: ${total} frames, ${seconds.toFixed(2)} s, ${((Date.now() - t0) / 1000).toFixed(0)} s`); await first.close(); continue; }

    fs.mkdirSync(path.join(out, 'stems', name), { recursive: true }); fs.mkdirSync(path.join(out, 'reels'), { recursive: true });
    fs.writeFileSync(path.join(out, 'stems', name, 'mix.s16'), Buffer.from(await first.evaluate('sound()'), 'base64'));
    fs.writeFileSync(path.join(dir, 'score.json'), JSON.stringify({ seconds, parts: [{ src: `${name}/mix`, sec: 0, from: 0, bars: seconds, bar: 1 }] }));
    execFileSync('python3', [path.join(root, 'promo/reels/mix.py'), path.join(dir, 'score.json'), path.join(dir, 'sound.wav')], { stdio: 'inherit' });
    if (args.includes('--sound')) { await first.close(); continue; }

    const todo = Array.from({ length: total }, (_, n) => n).filter((n) => !only.length || only.some(([a, b = a]) => n >= a && n <= b));
    if (!only.length) for (const f of fs.readdirSync(dir)) if (/^\d+\.jpg$/.test(f)) fs.unlinkSync(path.join(dir, f));
    let next = 0;
    const pages = [first, ...(await Promise.all(Array.from({ length: workers - 1 }, () => open(id))))];
    await Promise.all(pages.map(async (page) => {
      for (let i; (i = next++) < todo.length;) { const n = todo[i]; await shoot(page, n, path.join(dir, `${String(n).padStart(5, '0')}.jpg`)); if (i && !(i % 100)) console.log(`${name}: ${i}/${todo.length}, ${((Date.now() - t0) / 1000).toFixed(0)} s`); }
      await page.close();
    }));
    const to = path.join(out, 'reels', `${name}.mp4`);
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '30', '-i', path.join(dir, '%05d.jpg'), '-i', path.join(dir, 'sound.wav'), '-vf', 'scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-maxrate', '14M', '-bufsize', '28M', '-profile:v', 'high', '-c:a', 'aac', '-aac_tns', '0', '-b:a', '256k', '-movflags', '+faststart', '-shortest', to], { stdio: 'inherit' });
    if (r.status) throw new Error(`ffmpeg: ${r.status}`);
    console.log(`${to}: ${seconds.toFixed(1)} s, made in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
} finally { await Promise.all(browsers.map((b) => b.close())); await server.close(); }
