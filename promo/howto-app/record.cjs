// node promo/howto-app/record.cjs [gendev] <part …> : lesson reels, the real app on a phone screen, real taps.
// Two series: "a beat from zero" (parts.cjs, 1–6) and, with `gendev`, "generate & develop" (gendev.cjs, 1–3).
// A part starts from the project an earlier one left (state-N.json), so record them in order.
// Needs the dev server: node node_modules/.bin/vite --config promo/vite.config.mjs
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const SERIES = process.argv[2] === 'gendev'
  ? { parts: require('./gendev.cjs'), dir: 'gendev', name: 'gendev', label: 'GENERATE &amp; DEVELOP', screen: [480, 560, 2.25] } // the generator's panel needs the height
  : { parts: require('./parts.cjs'), dir: 'howto', name: 'howto', label: 'A BEAT FROM ZERO', teaser: 6 }; // the first reel opens on the finished track
const PARTS = SERIES.parts;

const BASE = 'http://localhost:5199';
const OUT = path.join(__dirname, '../out', SERIES.dir), REELS = path.join(__dirname, '../out/reels');
const [W, H, SCALE] = SERIES.screen ?? [432, 500, 2.5]; // the screen of the app: about 1080 × 1250 in the video
const TOP = 150; // the title band; under the screen stays the place for the face
const HOOK = 4.2;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// runs in the page before anything: the app's sound goes to a recorder too
function audioTap() {
  const connect = AudioNode.prototype.connect;
  const taps = new Map();
  window.__rec = { chunks: [], start: 0, rec: null };
  AudioNode.prototype.connect = function (to, ...a) {
    if (to instanceof AudioDestinationNode && !(to.context instanceof OfflineAudioContext)) {
      let d = taps.get(to.context);
      if (!d) {
        d = to.context.createMediaStreamDestination();
        taps.set(to.context, d);
        const rec = new MediaRecorder(d.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 256000 });
        rec.ondataavailable = (e) => window.__rec.chunks.push(e.data);
        rec.onstart = () => (window.__rec.start = Date.now());
        rec.start(200);
        window.__rec.rec = rec;
      }
      connect.call(this, d);
    }
    return connect.call(this, to, ...a);
  };
}

/** The generator rolls its seeds with Math.random: the same numbers every time give the same takes in a new recording. */
function steadyDice(seed) {
  let a = seed;
  Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function open(br, state, seed) {
  const ctx = await br.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, hasTouch: true, isMobile: true, locale: 'en-US' });
  await ctx.addInitScript(audioTap);
  if (seed) await ctx.addInitScript(steadyDice, seed);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto(`${BASE}/index.html#/how`);
  await page.waitForTimeout(800);
  await page.evaluate(async (state) => {
    localStorage.setItem('groove.lang', 'en');
    const m = await import('/src/model.ts'), s = await import('/src/store/persist.ts');
    let p = state?.tracks ? state : null;
    if (!p) {
      p = m.defaultProject();
      p.tracks.pop(); // no sample track: nothing is recorded here
      p.patterns = p.patterns.map((x) => m.emptyPattern(x.name, p.tracks.length));
      Object.assign(p, state); // a tempo and a key to start with
    }
    const meta = await s.createProject('House from zero', p);
    await s.setCurrent(meta.id);
  }, state);
  await page.goto(`${BASE}/index.html#/app`);
  await page.reload();
  await page.getByText('House from zero').first().tap();
  await page.waitForTimeout(1200);
  // the suggestion line is not part of the lesson
  const x = page.locator('[aria-label="Close the suggestions"]');
  if (await x.count()) await x.tap();
  await page.waitForTimeout(3500); // the "you can bring it back" toast goes away
  return { ctx, page, cdp: await ctx.newCDPSession(page) };
}

/** What the lessons are written with. Every touch leaves a ring on the screen. */
function hands(page, cdp, shots, pace = 1) {
  const wait = (s) => sleep(s * 1000 * pace);
  const ring = (x, y, ms = 420) => page.evaluate(([x, y, ms]) => {
    const d = document.createElement('div');
    d.popover = 'manual'; // the top layer: above the app's own sheets
    d.style.cssText = `position:fixed;inset:auto;margin:0;padding:0;left:${x - 22}px;top:${y - 22}px;width:44px;height:44px;box-sizing:border-box;border:3px solid #fff;border-radius:50%;background:rgba(255,255,255,.35);box-shadow:0 0 0 1px rgba(0,0,0,.6);pointer-events:none;overflow:visible`;
    d.id = `ring${Math.random().toString(36).slice(2)}`;
    document.body.append(d); d.showPopover();
    d.animate([{ transform: 'scale(1.35)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.25 }, { transform: 'scale(.85)', opacity: 0 }], { duration: ms, fill: 'forwards' });
    setTimeout(() => d.remove(), ms);
  }, [x, y, ms]);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const middle = async (loc) => {
    const l = loc.first();
    await l.waitFor({ timeout: 5000 });
    await l.scrollIntoViewIfNeeded();
    const b = await l.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
  };
  const at = async (x, y, after = 0.45) => { await ring(x, y); await page.touchscreen.tap(x, y); await wait(after); };
  const tap = async (loc, after = 0.7) => { const p = await middle(loc); await at(p.x, p.y, after); };
  const button = (name) => page.getByRole('button', { name, exact: true });
  /** the place of a step on a row of the roll */
  const cell = (row, step) => page.evaluate(([row, step]) => {
    const lab = [...document.querySelectorAll('.clip .labels .lab')].find((e) => e.textContent.trim() === row);
    if (!lab) throw new Error(`no row ${row}: ${[...document.querySelectorAll('.clip .labels .lab')].map((e) => e.textContent.trim())}`);
    const scroll = document.querySelector('.clip .scroll'), view = scroll.getBoundingClientRect();
    let r = lab.getBoundingClientRect();
    if (r.top < view.top + 40 || r.bottom > view.bottom - 4) { scroll.scrollBy({ top: (r.top + r.bottom) / 2 - (view.top + view.bottom) / 2, behavior: 'instant' }); r = lab.getBoundingClientRect(); }
    const s = document.querySelector('.clip .surface').getBoundingClientRect();
    return { x: s.left + ((step + 0.5) * s.width) / 16, y: r.top + r.height / 2, w: s.width / 16 };
  }, [row, step]);
  const drag = async (from, to, seconds = 0.6) => {
    await ring(from.x, from.y, seconds * 1000 + 300);
    await touch('touchStart', from.x, from.y);
    for (let i = 1; i <= 16; i++) { await wait(seconds / 16); await touch('touchMove', from.x + ((to.x - from.x) * i) / 16, from.y + ((to.y - from.y) * i) / 16); }
    await touch('touchEnd');
    await ring(to.x, to.y);
    await wait(0.35);
  };
  return {
    page, wait, tap, at, drag, middle, button,
    /** sets the dice of the next roll */
    async dice(seed) { await page.evaluate(steadyDice, seed); },
    /** taps the steps of one row of the clip on the screen */
    async steps(row, list, gap = 0.4) { for (const s of list) { const c = await cell(row, s); await at(c.x, c.y, gap); } },
    /** a note of `len` steps: drawn with one drag to the right */
    async note(row, step, len) { const a = await cell(row, step); if (len === 1) return at(a.x, a.y, 0.4); await drag(a, { x: a.x + a.w * (len - 1), y: a.y }, 0.4); },
    /** holds a note: its full editor comes up */
    async hold(row, step) { const c = await cell(row, step); await ring(c.x, c.y, 900); await touch('touchStart', c.x, c.y); await wait(0.75); await touch('touchEnd'); await wait(0.6); },
    /** puts a slider at a part of its width */
    async slide(loc, to) {
      const p = await middle(loc), inp = loc.first();
      const [min, max, v] = await inp.evaluate((e) => [+e.min, +e.max, +e.value]);
      const x = (f) => p.box.x + 8 + f * (p.box.width - 16);
      await drag({ x: x((v - min) / (max - min)), y: p.y }, { x: x(to), y: p.y }, 0.7);
    },
    /** drags something up (positive) or down by so many pixels: knobs and faders */
    async pull(loc, up, seconds = 0.7) { const p = await middle(loc); await drag(p, { x: p.x, y: p.y - up }, seconds); },
    /** scrolls the roll so that this row is the lowest one in sight */
    async floor(row) { await page.evaluate((row) => { const lab = [...document.querySelectorAll('.clip .labels .lab')].find((e) => e.textContent.trim() === row); const s = document.querySelector('.clip .scroll'); s.scrollBy({ top: lab.getBoundingClientRect().bottom - s.getBoundingClientRect().bottom, behavior: 'smooth' }); }, row); await wait(0.6); },
    async play() { if (await button('Play').count()) await tap(button('Play'), 0.3); }, // a tapped clip may be playing already
    async shot(name) { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, scale: 'css' }); },
  };
}

/** After the lesson, off camera: the new instrument alone must be heard. */
async function heard(page, name) {
  const solo = page.getByRole('button', { name: `Solo ${name}`, exact: true });
  const mix = page.getByText('Mix', { exact: true });
  if (!(await solo.count())) {
    for (let i = 0; i < 3 && !(await mix.count()); i++) { await page.getByRole('button', { name: 'Back', exact: true }).first().tap(); await sleep(700); }
    await mix.last().tap();
  }
  await solo.tap();
  const stopped = page.getByRole('button', { name: 'Play', exact: true });
  if (await stopped.count()) await stopped.tap();
  await sleep(4000);
  const db = await page.evaluate(async () => {
    const b = await new AudioContext().decodeAudioData(await new Blob(window.__rec.chunks).arrayBuffer());
    const d = b.getChannelData(0), n = b.sampleRate * 2;
    let e = 0; for (let i = d.length - n; i < d.length; i++) e += d[i] * d[i];
    return 10 * Math.log10(e / n);
  });
  await solo.tap();
  if (!(db > -50)) throw new Error(`${name} is not heard: ${db.toFixed(1)} dB`);
  console.log(`${name} alone: ${db.toFixed(1)} dB`);
}

const readProject = (page) => page.evaluate(async () => {
  const s = await import('/src/store/persist.ts');
  return (await s.openCurrent()).project;
});

/** Runs `act` while the screen and the sound are recorded; gives back a video of exactly the screen with its sound. */
async function record({ page, cdp }, dir, act, check) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const frames = [];
  cdp.on('Page.screencastFrame', (f) => {
    const file = `${dir}/${String(frames.length).padStart(5, '0')}.jpg`;
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push({ file, t: f.metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W * SCALE, maxHeight: H * SCALE });
  await sleep(300);
  const t0 = Date.now() / 1000;
  const from = await act();
  await sleep(100);
  const t1 = Date.now() / 1000;
  await cdp.send('Page.stopScreencast');
  if (check) await check(); // still recording sound; the video is cut at t1
  const sound = await page.evaluate(async () => {
    const r = window.__rec;
    if (!r.rec) return null;
    await new Promise((ok) => { r.rec.onstop = ok; r.rec.stop(); });
    const x = new Uint8Array(await new Blob(r.chunks).arrayBuffer());
    let s = ''; for (let k = 0; k < x.length; k += 32768) s += String.fromCharCode(...x.subarray(k, k + 32768));
    return { data: btoa(s), start: r.start / 1000 };
  });
  const begin = typeof from === 'number' ? from : t0;
  // one line per frame with the time it stayed on the screen
  let k = 0; while (k + 1 < frames.length && frames[k + 1].t <= begin) k++;
  const list = frames.slice(k).map((f, i, a) => `file '${f.file}'\nduration ${Math.max(0.001, (i + 1 < a.length ? a[i + 1].t : t1) - Math.max(f.t, begin)).toFixed(4)}`);
  fs.writeFileSync(`${dir}/list.txt`, `${list.join('\n')}\nfile '${frames.at(-1).file}'\n`);
  const args = ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`];
  let audio = 'anullsrc=r=48000:cl=stereo';
  if (sound) {
    fs.writeFileSync(`${dir}/sound.webm`, Buffer.from(sound.data, 'base64'));
    const late = sound.start - begin;
    if (late < 0) args.push('-ss', (-late).toFixed(3));
    args.push('-i', `${dir}/sound.webm`);
    audio = `${late > 0 ? `adelay=${Math.round(late * 1000)}:all=1,` : ''}aresample=48000,apad`;
  } else args.push('-f', 'lavfi', '-i', audio), (audio = 'anull');
  args.push('-filter_complex', `[0:v]fps=30,scale=${W * SCALE}:${H * SCALE}:flags=lanczos,format=yuv420p[v];[1:a]${audio}[a]`, '-map', '[v]', '-map', '[a]', '-t', (t1 - begin).toFixed(3), '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-c:a', 'pcm_s16le', `${dir}.mkv`);
  execFileSync('ffmpeg', args);
  return { file: `${dir}.mkv`, seconds: t1 - begin };
}

async function titleCard(br, n, title, file) {
  const page = await br.newPage({ viewport: { width: 1080, height: 1920 } });
  const font = fs.readFileSync(path.join(__dirname, '../assets/jetbrains-mono-latin-800-normal.woff2')).toString('base64');
  await page.setContent(`<style>@font-face{font-family:m;src:url(data:font/woff2;base64,${font})}body{margin:0;background:#0b0b0d;width:1080px;height:1920px;font-family:m;color:#f4f4f5}
    div{position:absolute;left:0;width:1080px;text-align:center}</style>
    <div style="top:26px;font-size:30px;letter-spacing:6px;color:#ffb020">${SERIES.label} · ${n}/${PARTS.length}</div><div style="top:72px;font-size:54px">${title}</div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file });
  await page.close();
}

(async () => {
  const want = process.argv.slice(2).filter((a) => a !== 'gendev').map(Number);
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(REELS, { recursive: true });
  const br = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', `--force-device-scale-factor=${SCALE}`] }); // without the flag the screencast comes in CSS pixels
  const stateFile = (n) => `${OUT}/state-${n}.json`;
  for (const n of want) {
    const part = PARTS[n - 1];
    const from = part.from ?? n - 1;
    const before = from ? JSON.parse(fs.readFileSync(stateFile(from))) : part.start ?? null;
    const shots = `${OUT}/shots-${n}`;
    fs.mkdirSync(shots, { recursive: true });

    const s = await open(br, before, part.seed);
    if (part.prep) await part.prep(hands(s.page, s.cdp)); // off camera
    const marks = [];
    let start;
    const lesson = await record(s, `${OUT}/lesson-${n}`, async () => {
      start = Date.now();
      const h = hands(s.page, s.cdp, shots, part.pace);
      h.mark = (label) => marks.push([(Date.now() - start) / 1000, label]);
      await part.run(h);
    }, part.hears && (() => heard(s.page, part.hears)));
    const after = await readProject(s.page);
    fs.writeFileSync(stateFile(n), JSON.stringify(after));
    await s.ctx.close();

    // the hook: what this part ends with; before all the parts exist, the first one shows its own
    const tease = n === 1 && SERIES.teaser && fs.existsSync(stateFile(SERIES.teaser)) ? JSON.parse(fs.readFileSync(stateFile(SERIES.teaser))) : after;
    const k = await open(br, { ...tease, mode: 'session' });
    const hook = await record(k, `${OUT}/hook-${n}`, async () => {
      const h = hands(k.page, k.cdp);
      await h.button('Play').first().tap();
      await sleep(150);
      const from = Date.now() / 1000;
      await sleep(HOOK * 1000);
      return from;
    });
    await k.ctx.close();

    const card = `${OUT}/card-${n}.png`;
    await titleCard(br, n, part.title, card);
    const out = `${REELS}/${SERIES.name}-${n}.mp4`;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', hook.file, '-i', lesson.file, '-loop', '1', '-framerate', '30', '-i', card, '-filter_complex',
      `[0:a]afade=t=out:st=${(hook.seconds - 0.15).toFixed(2)}:d=0.15[h];[0:v][h][1:v][1:a]concat=n=2:v=1:a=1[s][a];[2:v][s]overlay=0:${TOP}:shortest=1,format=yuv420p[v];[a]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[au]`,
      '-map', '[v]', '-map', '[au]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out]);
    const lines = marks.map(([t, l]) => `${(t + hook.seconds).toFixed(1)}\t${l}`);
    fs.writeFileSync(`${OUT}/marks-${n}.txt`, `${lines.join('\n')}\n`);
    console.log(`part ${n}: ${out} ${(hook.seconds + lesson.seconds).toFixed(1)} s\n${lines.join('\n')}`);
  }
  await br.close();
})();
