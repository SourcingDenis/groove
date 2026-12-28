// node promo/voice.cjs <beat> <clip,clip …>: voice clips (beats/voice.js) into promo/out/stems, as stems and as a list of what is said.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [beat, which] = process.argv.slice(2);
const out = path.join(__dirname, 'out/stems', beat);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(), page = await b.newPage();
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto('http://localhost:5199/promo/render.html');
  const names = which ? which.split(',') : await page.evaluate(async (beat) => Object.keys((await import('/promo/beats/voice.js')).voices(beat)), beat);
  for (const name of names) {
    const r = await page.evaluate(async ({ beat, name }) => {
      const { pcm, hits, also } = (await import('/promo/beats/voice.js')).voices(beat)[name]();
      const u = new Uint8Array(pcm.buffer); let s = ''; for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode(...u.subarray(k, k + 32768));
      return { b64: btoa(s), info: { hits, also } };
    }, { beat, name });
    fs.writeFileSync(`${out}/Voice-${name}.s16`, Buffer.from(r.b64, 'base64'));
    fs.writeFileSync(`${out}/Voice-${name}.json`, JSON.stringify(r.info));
    console.log(`Voice-${name}`);
  }
  await b.close();
})();
