// The camera: opens the app on a phone or on a computer, moves its clock, plays the hands and keeps every frame.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '../out');
const DEVICE = {
  phone: { viewport: { width: 390, height: 720 }, deviceScaleFactor: 2.5, hasTouch: true, isMobile: true },
  desk: { viewport: { width: 1120, height: 920 }, deviceScaleFactor: 2 },
};
const FPS = 30;

async function open(kind, beat, o = {}) {
  const br = await chromium.launch();
  const c = await br.newContext({ ...DEVICE[kind], ...o.device });
  const page = await c.newPage();
  page.on('pageerror', (e) => { console.log('ERR', e.message, e.stack?.slice(0, 600)); });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/404|preload|passive/.test(m.text()) && console.log('LOG', m.text().slice(0, 300)));
  await page.goto(`http://localhost:5199/promo/film/film.html?seconds=${o.seconds ?? 120}`);
  const cam = new Cam(page, br, kind);
  await cam.until(() => window.up && window.api?.library?.current);
  await cam.idle(600);
  const file = fs.readFileSync(path.join(OUT, 'beats', `${beat}.groove`), 'utf8');
  await page.evaluate(([f, n, e]) => api.put(f, n, e), [file, o.name ?? beat, o.edit ?? null]);
  await cam.idle(300);
  await cam.tap('button', 'Last open'); await cam.idle(1500);
  cam.hand = [];
  return cam;
}

class Cam {
  constructor(page, br, kind) { this.page = page; this.br = br; this.kind = kind; this.touch = kind === 'phone'; this.hand = []; this.at = { x: 0, y: 0 }; this.marks = []; this.cuts = []; this.t = 0; this.rolling = false; }
  async until(f, n = 400) { for (let i = 0; i < n; i++) { if (await this.page.evaluate(f)) return; await this.page.evaluate(() => window.api?.step?.(50)); await new Promise((r) => setTimeout(r, 25)); } throw new Error(`never: ${f}`); }
  /** time passes off camera, with real time left for what the browser does by itself (storage, decoding) */
  async idle(ms) { for (let k = 0; k < ms; k += 100) { if (ms <= 0) break; await this.page.evaluate(async () => { await api.step(100); await api.paint(); }); await new Promise((r) => setTimeout(r, 20)); } }
  box(sel, text, show = false) { return this.page.evaluate(([s, t, show]) => api.box(s, t ?? undefined, show), [sel, text, show]); }
  async point(sel, text, fx = 0.5, fy = 0.5) { if (Array.isArray(sel)) return { x: sel[0], y: sel[1] }; const b = await this.box(sel, text, true); return { x: b.x + b.w * fx, y: b.y + b.h * fy, b }; }
  async cdp() { return (this.wire ??= await this.page.context().newCDPSession(this.page)); }
  async down(x, y) {
    this.at = { x, y }; this.pressed = true; this.note(true);
    if (this.touch) await (await this.cdp()).send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    else { await this.page.mouse.move(x, y); await this.page.mouse.down(); }
  }
  async move(x, y) {
    this.at = { x, y }; this.note(this.pressed);
    if (this.touch) { if (this.pressed) await (await this.cdp()).send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] }); }
    else await this.page.mouse.move(x, y);
  }
  async up() {
    this.pressed = false; this.note(false);
    if (this.touch) await (await this.cdp()).send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    else await this.page.mouse.up();
  }
  note(down) { this.hand.push({ t: this.t, x: this.at.x, y: this.at.y, kind: this.kind, down: !!down }); }
  async tap(sel, text, fx, fy) { const p = await this.point(sel, text, fx, fy); await this.down(p.x, p.y); await this.up(); await this.page.evaluate(() => api.settle(4)); return p; }
  /** the same page, the same beat, still playing, on the other device */
  async flip(kind) {
    const d = DEVICE[kind], w = await this.cdp(), m = kind === 'phone';
    this.kind = kind; this.touch = m; this.pressed = false;
    await this.page.setViewportSize(d.viewport);
    await w.send('Emulation.setTouchEmulationEnabled', { enabled: m, maxTouchPoints: m ? 5 : 1 });
    for (let i = 0; i < 6; i++) { await this.page.evaluate(async () => { dispatchEvent(new Event('resize')); await api.paint(); await api.settle(4); }); await new Promise((r) => setTimeout(r, 20)); }
    this.cuts.push({ t: this.t, kind });
  }
  /** a press nobody sees: a way through the menus between two shots */
  async jump(sel, text) { await this.page.evaluate(([s, t]) => { api.find(s, t ?? undefined).click(); return api.settle(4); }, [sel, text]); await this.page.evaluate(() => api.paint()); }
  key(k) { return this.page.keyboard.press(k); }
  css(content) { return this.page.addStyleTag({ content }); }
  /** goes on, off camera, to the start of bar `n` of the music */
  async toBar(n, bar) { const ms = await this.page.evaluate(([n, bar]) => api.zero() + n * bar * 1000 - api.now, [n, bar]); if (ms < 0) throw new Error(`bar ${n} is over`); await this.idle(ms - (ms % 100)); await this.page.evaluate((x) => api.step(x), ms % 100); }
  /** remembers where something is, for the edit */
  async mark(name, sel, text) { this.marks.push({ t: this.t, name, kind: this.kind, ...(await this.box(sel, text)) }); }
  still(file) { return this.page.screenshot({ path: file, type: 'jpeg', quality: 80 }); }

  /** Rolls: `script` is a list of { at: seconds, do(cam) } or { at, for: seconds, move(k, cam) } (k 0..1, every frame). */
  async roll(name, seconds, script, o = {}) {
    const dir = path.join(OUT, 'film', name); fs.mkdirSync(dir, { recursive: true });
    if (!o.dry) for (const f of fs.readdirSync(dir)) if (/^\d+\.jpg$/.test(f)) fs.unlinkSync(path.join(dir, f));
    const from = await this.page.evaluate(() => api.now), total = Math.round(seconds * FPS);
    const list = script.map((s, i) => ({ ...s, i })).sort((a, b) => a.at - b.at || a.i - b.i);
    for (let n = 0; n < total; n++) {
      this.t = n / FPS;
      for (const s of list) {
        if (s.done || s.at > this.t + 1e-6) continue;
        try {
          if (!s.move) { s.done = true; await s.do(this); await this.page.evaluate(() => api.settle(3)); }
          else { const k = Math.min(1, (this.t - s.at) / s.for); if (!s.open) { s.open = true; s.from = await s.start?.(this); } await s.move(k, this, s.from); if (k >= 1) { s.done = true; await s.end?.(this); } }
        } catch (e) { console.log(`${name} at ${s.at}: ${e.message}`); s.done = true; process.exitCode = 1; }
      }
      const skip = o.only && !o.only.some(([a, b]) => this.t >= a && this.t < b);
      await this.page.evaluate(async (p) => { await api.step(1000 / 30); await api.paint(); }, 0);
      if (o.dry ? o.every && n % o.every === 0 : !skip) await this.page.screenshot({ path: path.join(dir, `${String(n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: o.dry ? 60 : 90 });
    }
    const zero = await this.page.evaluate(() => api.zero());
    fs.writeFileSync(path.join(dir, 'hand.json'), JSON.stringify({ kind: this.kind, view: this.page.viewportSize(), fps: FPS, frames: total, zero: zero === null ? null : (zero - from) / 1000, hand: this.hand, marks: this.marks, cuts: this.cuts }));
    const to = path.join(OUT, 'stems', name); fs.mkdirSync(to, { recursive: true });
    if (!o.dry) fs.writeFileSync(path.join(to, 'take.s16'), Buffer.from(await this.page.evaluate(([f, s]) => api.pcm(f, s), [from, seconds]), 'base64'));
    console.log(name, 'music starts at', zero === null ? null : (zero - from) / 1000);
  }
  close() { return this.br.close(); }
}
module.exports = { open, FPS, OUT };
