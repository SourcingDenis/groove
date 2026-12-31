// node promo/reels/rec.cjs <reel> still <frame,frame …> | patches | audio | sound | video [k n]: pictures of a reel; `video` writes worker k of n's frames,
// `sound` the stem of a reel that plays by itself (how-make).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [reel, what, a, bb] = process.argv.slice(2);
const dir = path.join(__dirname, '../out/frames', reel);
(async () => {
  fs.mkdirSync(dir, { recursive: true });
  const br = await chromium.launch();
  const page = await br.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', (e) => { console.log('ERR', e.message, e.stack?.slice(0, 500)); process.exitCode = 1; });
  page.on('console', (m) => m.type() === 'error' && console.log('LOG', m.text()));
  await page.goto(`http://localhost:5199/promo/reels/stage.html?reel=${reel}${what === 'patches' ? '&dry' : what === 'cover' ? '&cover' : ''}`);
  // the page's own clock stands still, so the waiting is done from here
  for (let i = 0; !(await page.evaluate('!!window.ready')); i++) { if (i > 300) throw new Error('the stage did not load'); await new Promise((r) => setTimeout(r, 100)); }
  const total = await page.evaluate('total');
  if (what === 'patches') {
    const list = await page.evaluate(async () => { if (reel.patches) return { track: reel.track, tag: reel.tag, list: reel.patches }; const out = []; const { bar, panel } = reel; for (let n = 0; n < Math.ceil(6 * bar * 30) + 1; n++) { frame(n); if (n / 30 / bar >= (out.length + 1) / 2 - 1e-3) out.push(JSON.parse(JSON.stringify(panel.patch()))); } return { track: 'Bass', tag: 'draw', list: out }; });
    console.log(JSON.stringify(list));
  } else if (what === 'audio') console.log(JSON.stringify(await page.evaluate('reel.audio()')));
  else if (what === 'sound') {
    const b64 = await page.evaluate(async () => { for (let n = 0; n < total; n++) frame(n); const x = new Uint8Array((await reel.pcm()).buffer); let s = ''; for (let k = 0; k < x.length; k += 32768) s += String.fromCharCode(...x.subarray(k, k + 32768)); return btoa(s); });
    const to = path.join(__dirname, '../out/stems', reel); fs.mkdirSync(to, { recursive: true });
    fs.writeFileSync(`${to}/page.s16`, Buffer.from(b64, 'base64'));
  } else if (what === 'still' || what === 'cover') {
    const want = a.split(',').map(Number);
    for (const n of await page.evaluate('!!reel.still') ? want : Array.from({ length: Math.max(...want) + 1 }, (_, n) => n)) { await page.evaluate((n) => frame(n), n); if (want.includes(n)) await page.screenshot({ path: `${dir}/still-${String(n).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 80 }); }
    console.log('total', total);
  } else {
    const [k, m] = [+a, +bb];
    // each worker records one stretch: what came before is played without pictures, so that the panel's state is right
    const from = Math.floor((total * k) / m), to = Math.floor((total * (k + 1)) / m);
    await page.evaluate((to) => { if (reel.still) return; for (let n = 0; n < to; n++) frame(n); }, from);
    for (let n = from; n < to; n++) { await page.evaluate((n) => frame(n), n); await page.screenshot({ path: `${dir}/${String(n).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 93 }); }
  }
  await br.close();
})();
