// node promo/stems.cjs <beat> <scene> [track,track …]: two passes of eight bars of each track alone, the second kept, into promo/out/stems.
// With --patches <file.json> ({ track, list: [patch …] }) one track is rendered once per patch instead.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [beat, scene, only] = process.argv.slice(2);
const pi = process.argv.indexOf('--patches');
const out = path.join(__dirname, 'out/stems', beat);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { project: p } = JSON.parse(fs.readFileSync(path.join(__dirname, 'out/beats', `${beat}.groove`), 'utf8'));
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, 'out/beats', `${beat}.groove`), 'utf8'));
  const jobs = [];
  if (pi > 0) {
    const { track, tag, list } = JSON.parse(fs.readFileSync(process.argv[pi + 1], 'utf8'));
    list.forEach((patch, n) => jobs.push({ track, patch, name: `${tag}-${n}` }));
  } else for (const t of (only ? only.split(',') : [null])) jobs.push({ track: t });
  const b = await chromium.launch();
  const page = await b.newPage();
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto('http://localhost:5199/promo/render.html');
  const text = JSON.stringify(file);
  const names = await page.evaluate(async (text) => { const { fromFile } = await import('/src/projects.ts'); window.P = fromFile(text).project; return P.tracks.map((t) => t.name); }, text);
  const list = jobs.flatMap((j) => (j.track ? [j] : names.map((track) => ({ track }))));
  for (const j of list) {
    const b64 = await page.evaluate(async ({ j, scene }) => {
      const { renderProject } = await import('/src/export/render.ts');
      const p = structuredClone(P);
      const s = p.patterns.findIndex((x) => x.name === scene);
      const i = p.tracks.findIndex((t) => t.name === j.track);
      if (!p.patterns[s].has[i]) return null;
      if (j.patch) p.tracks[i].patch = j.patch;
      // only the track and the kick that ducks it are kept: the rest costs time and is silent anyway
      const kick = p.tracks.findIndex((t) => t.kind === 'kick');
      const keep = p.tracks.map((_, k) => k === i || k === kick);
      p.tracks = p.tracks.filter((_, k) => keep[k]);
      const at = (k) => keep.slice(0, k).filter(Boolean).length;
      p.patterns = [p.patterns[s]].map((x) => ({ ...x, trackLen: x.trackLen.filter((_, k) => keep[k]), steps: x.steps.filter((_, k) => keep[k]), has: x.has.filter((_, k) => keep[k]), auto: (x.auto ?? []).filter((a) => keep[a.track]).map((a) => ({ ...a, track: at(a.track) })) }));
      p.current = 0; p.arr = []; p.muteScenes = [null, null, null, null];
      p.tracks.forEach((t) => { t.solo = t.name === j.track; });
      const wav = new Uint8Array(await (await renderProject(p, { scene: true, loops: 2 })).arrayBuffer());
      const bytes = Math.round((128 * 60 / p.bpm / 4) * 44100) * 4;
      const cut = wav.slice(44 + bytes, 44 + bytes * 2);
      let s64 = ''; for (let k = 0; k < cut.length; k += 32768) s64 += String.fromCharCode(...cut.subarray(k, k + 32768));
      return btoa(s64);
    }, { j, scene });
    if (!b64) continue;
    const name = j.name ?? `${scene}-${j.track}`;
    fs.writeFileSync(`${out}/${name}.s16`, Buffer.from(b64, 'base64')); // 44.1 kHz, stereo, 16 bit, no header
    console.log(name);
  }
  await b.close();
})();
