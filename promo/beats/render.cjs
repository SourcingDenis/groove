// node promo/beats/render.cjs [--wav] [name …]: every beat composed and balanced as a .groove file and a link in promo/out/beats;
// with --wav the finished files are rendered to WAV instead. Needs the vite server (promo/vite.config.mjs).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, '../out/beats');
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const wav = process.argv.includes('--wav');
  const pick = process.argv.slice(2).filter((a) => a[0] !== '-');
  const page = await b.newPage();
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto('http://localhost:5199/promo/render.html');
  const names = pick.length ? pick : await page.evaluate(async () => Object.keys((await import('/promo/beats/index.js')).BEATS));
  for (const name of names) {
    const t0 = Date.now();
    if (wav) {
      // the time an offline render takes grows with the square of its length, so the song is made two bars at a time: the two
      // bars before them are played first and cut off, which leaves their echoes and held notes where they belong
      const project = fs.readFileSync(`${out}/${name}.groove`, 'utf8');
      const { arr, bpm } = JSON.parse(project).project;
      const frames = (bars) => Math.round((bars * 240 * 44100) / bpm), STEP = 2, FADE = 1323; // 30 ms from one part into the next, just before the bar
      const end = Math.max(...arr.map((c) => c.start + c.bars)), queue = Array.from({ length: end / STEP }, (_, k) => k * STEP);
      const song = new Float32Array((frames(end) + 44100 * 4) * 2);
      await Promise.all(Array.from({ length: 4 }, async () => {
        const own = await b.newPage();
        await own.goto('http://localhost:5199/promo/render.html');
        for (let bar; (bar = queue.shift()) !== undefined; ) {
          const from = Math.max(0, bar - 2), to = bar + STEP;
          const b64 = await own.evaluate(async ({ project, from, to }) => {
            const [{ renderProject }, { fromFile }] = await Promise.all([import('/src/export/render.ts'), import('/src/projects.ts')]);
            const p = fromFile(project).project;
            p.arr = p.arr.filter((c) => c.start < to && c.start + c.bars > from).map((c) => ({ ...c, start: c.start - from, bars: Math.min(c.bars, to - c.start) }));
            delete p.marks;
            const blob = await renderProject(p);
            return new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(blob); });
          }, { project, from, to });
          const pcm = Buffer.from(b64, 'base64').subarray(44), base = frames(from);
          const a = bar ? frames(bar) - FADE : 0, z = to >= end ? Math.min(song.length / 2, base + pcm.length / 4) : frames(to);
          for (let i = a; i < z; i++) {
            const g = Math.min(bar ? (i - a) / FADE : 1, to >= end ? 1 : (z - i) / FADE, 1), at = (i - base) * 4;
            song[2 * i] += pcm.readInt16LE(at) * g; song[2 * i + 1] += pcm.readInt16LE(at + 2) * g;
          }
        }
        await own.close();
      }));
      const head = Buffer.alloc(44), data = Buffer.from(Int16Array.from(song, (v) => Math.max(-32768, Math.min(32767, Math.round(v)))).buffer);
      head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(44100, 24); head.writeUInt32LE(176400, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
      fs.writeFileSync(`${out}/${name}.wav`, Buffer.concat([head, data]));
      console.log(`== ${name}.wav ${((Date.now() - t0) / 1000).toFixed(0)}s`);
      continue;
    }
    const r = await page.evaluate(async (name) => {
      const [{ BEATS }, { balance }, { checkComplex }, pr] = await Promise.all(['/promo/beats/index.js', '/promo/beats/balance.js', '/promo/beats/sounds.js', '/src/projects.ts'].map((x) => import(x)));
      const { project, mix, report } = BEATS[name].make();
      const synths = checkComplex(project);
      const levels = await balance(project, mix);
      // a link holds one scene: the drop
      const one = structuredClone(project);
      const d = one.patterns.findIndex((x) => x.name === 'Drop');
      one.patterns = one.patterns.map((x, i) => (i === 0 ? one.patterns[d] : { ...x, auto: [], has: x.has.map(() => false), steps: x.steps.map((r) => r.map(() => ({ on: false, notes: [], vel: 0.9, prob: 1, ratchet: 1, nudge: 0 }))) }));
      one.arr = []; delete one.marks; one.mode = 'session'; one.current = 0;
      const link = pr.shareUrl({ origin: 'https://groovebox.online', pathname: '/' }, await pr.encodeShare(one));
      return { report, synths, levels, link, file: await pr.toFile(BEATS[name].title, project, {}), max: pr.MAX_SHARE_URL };
    }, name);
    fs.writeFileSync(`${out}/${name}.groove`, r.file);
    fs.writeFileSync(`${out}/${name}.link.txt`, r.link);
    console.log(`== ${name} ${((Date.now() - t0) / 1000).toFixed(0)}s, link ${r.link.length}/${r.max}\n${r.report.join('\n')}\n${r.synths.join('\n')}\n${r.levels.join('\n')}`);
  }
  await b.close();
})();
