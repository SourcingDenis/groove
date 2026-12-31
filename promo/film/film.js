// The whole app in front of a camera. Time stands still until the camera moves it, and the app's AudioContext is an offline one
// that is let go a slice at a time: the picture, the playheads, the meters and the sound come from one clock, however slow the machine.
let vt = 0, id = 1;
const EPOCH = Date.UTC(2027, 0, 1, 12);
const frames = new Map(), timers = new Map(), anims = new WeakMap();
const later = window.setTimeout.bind(window);
const put = (f, ms, every) => { timers.set(++id, { at: vt + Math.max(1, +ms || 0), f, every }); return id; };
window.setTimeout = (f, ms, ...a) => put(() => f(...a), ms);
window.setInterval = (f, ms, ...a) => put(() => f(...a), ms, Math.max(1, +ms || 0));
window.clearTimeout = window.clearInterval = (n) => timers.delete(n);
window.requestAnimationFrame = (f) => { frames.set(++id, f); return id; };
window.cancelAnimationFrame = (n) => frames.delete(n);
performance.now = () => vt;
Date.now = () => EPOCH + vt;
let seed = 7;
Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
window.Worker = function () { throw new Error('no workers: Tone falls back to a timer, which the camera drives'); };
document.startViewTransition = undefined;
// smooth scrolling runs on the real clock: the camera wants the end of it
for (const k of ['scrollIntoView', 'scrollTo', 'scrollBy']) { const own = Element.prototype[k]; Element.prototype[k] = function (a, ...r) { return own.call(this, a && typeof a === 'object' ? { ...a, behavior: 'instant' } : a, ...r); }; }

// ---- the sound card
const q = new URLSearchParams(location.search), RATE = 44100;
const Native = window.OfflineAudioContext;
window.OfflineAudioContext = class extends Native {}; // what the app makes itself (a reverb's tail); ours below is not one of these
let ctx = null, born = 0, rendered = null;
window.AudioContext = class extends Native {
  constructor() { super(2, Math.ceil(+(q.get('seconds') ?? 120) * RATE), RATE); this.on = false;
    // letting it go and holding it again is the camera's business
    this.addEventListener('statechange', (e) => { if (!e.ours) e.stopImmediatePropagation(); });
  }
  get state() { return this.on ? 'running' : 'suspended'; }
  get baseLatency() { return 0; }
  get outputLatency() { return 0; }
  async resume() { if (this.on) return; this.on = true; ctx ??= this; if (ctx === this) born = vt; // the library makes others, only to look at them
    const e = new Event('statechange'); e.ours = true; this.dispatchEvent(e); }
  /** for the app's recorder: a dead end with an empty stream */
  createMediaStreamDestination() { const g = this.createGain(); Object.defineProperty(g, 'stream', { value: new MediaStream() }); return g; }
  async suspend() {}
  async close() {}
};
const settle = async (n = 2) => { for (let i = 0; i < n; i++) await new Promise((r) => later(r, 0)); };
async function sound(ms) {
  if (!ctx) return;
  const at = (ms - born) / 1000;
  if (at <= ctx.currentTime + 128 / RATE) return;
  const held = Native.prototype.suspend.call(ctx, at);
  if (!rendered) rendered = Native.prototype.startRendering.call(ctx); else void Native.prototype.resume.call(ctx);
  await held;
}

const api = window.api = {
  get now() { return vt; },
  seed(n) { seed = n; },
  settle,
  /** moves everything on by `ms`, in slices no longer than a sixtieth */
  async step(ms) {
    const end = vt + ms;
    while (vt < end - 1e-6) {
      const to = Math.min(end, vt + 1000 / 60);
      await sound(to);
      for (;;) {
        let n = 0, t = null;
        for (const [k, x] of timers) if (x.at <= to && (!t || x.at < t.at)) { n = k; t = x; }
        if (!t) break;
        vt = Math.max(vt, t.at);
        if (t.every) t.at += t.every; else timers.delete(n);
        t.f();
      }
      vt = to;
      await settle(1);
    }
  },
  async paint() {
    const now = [...frames.values()]; frames.clear(); now.forEach((f) => f(vt));
    await settle(1);
    for (const a of document.getAnimations()) { if (!anims.has(a)) { anims.set(a, vt); a.pause(); } a.currentTime = Math.min(vt - anims.get(a), a.effect.getComputedTiming().endTime); }
  },
  /** the element a script means: a selector, and the words it starts with or carries as its label */
  find(sel, text) {
    const all = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length);
    const e = text === undefined ? all[0] : all.find((x) => x.textContent.trim().startsWith(text) || (x.getAttribute('aria-label') ?? '').startsWith(text));
    if (!e) throw new Error(`nothing at ${sel} ${text ?? ''}: ${all.slice(0, 40).map((x) => x.getAttribute('aria-label') ?? x.textContent.trim().slice(0, 30)).join(' | ')}`);
    return e;
  },
  box(sel, text, show) { const e = api.find(sel, text); let r = e.getBoundingClientRect(); if (show && (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)) { e.scrollIntoView({ block: 'nearest', inline: 'center' }); r = e.getBoundingClientRect(); } return { x: r.left, y: r.top, w: r.width, h: r.height }; },
  /** the project as the app would open it */
  async put(file, name, edit) {
    const { fromFile } = await import('../../src/projects.ts');
    const p = fromFile(file).project;
    if (edit) new Function('p', edit)(p);
    await api.library.create(name, p);
    (await import('../../src/ui/next.svelte.ts')).showNext(false); // no suggestions in the picture
  },
  /** when the bar line that the music started on is heard, in ms of this clock */
  zero() { return api.engine ? born + api.started * 1000 : null; },
  /** the sound from `from` ms on, as 16 bit stereo */
  async pcm(from, seconds) {
    void Native.prototype.resume.call(ctx);
    const b = await rendered, a = Math.round(((from - born) / 1000) * RATE), n = Math.min(Math.round(seconds * RATE), b.length - a);
    const o = new Int16Array(n * 2), l = b.getChannelData(0), r = b.getChannelData(1);
    for (let i = 0; i < n; i++) { o[2 * i] = Math.max(-1, Math.min(1, l[a + i])) * 32767; o[2 * i + 1] = Math.max(-1, Math.min(1, r[a + i])) * 32767; }
    let s = ''; const x = new Uint8Array(o.buffer); for (let k = 0; k < x.length; k += 32768) s += String.fromCharCode(...x.subarray(k, k + 32768));
    return btoa(s);
  },
};

localStorage.setItem('groove.tour', 'done'); localStorage.setItem('groove.tour.v', '99');
localStorage.setItem('groove.lang', 'en');
localStorage.setItem('groove.feel', 'groove'); localStorage.setItem('groove.welcome', 'done'); // the questions of a first visit are answered
localStorage.setItem('groove.hint.bluetooth', '1');
const [{ Store }, { Library }, { Engine }] = await Promise.all([import('../../src/store/store.ts'), import('../../src/store/library.ts'), import('../../src/engine/engine.ts')]);
const catchIt = (Class, method, as) => { const own = Class.prototype[method]; Class.prototype[method] = function (...a) { api[as] = this; return own.apply(this, a); }; };
catchIt(Store, 'subscribe', 'store'); catchIt(Library, 'start', 'library');
const run = Engine.prototype.startTransport; Engine.prototype.startTransport = function (at) { api.engine = this; api.started = at; return run.call(this, at); };
history.replaceState(null, '', `${location.pathname}${location.search}#/app`);
await import('../../src/main.ts');
window.up = true;
