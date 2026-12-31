// The site's own Make page inside a reel. Time stands still until the reel moves it, chance is a number the reel picks, and
// the page's AudioContext is an offline one: what its player writes is rendered at the end, so the sound is the page's own.
import { mount, flushSync } from 'svelte';
import '../../src/ui/app.css';
import { setLang } from '../../src/i18n.svelte.ts';
import { applyTheme } from '../../src/ui/theme.svelte.ts';

let vt = 0, id = 1, seed = 0;
const frames = new Map(), timers = new Map(), anims = new Map();
const nativeTimeout = window.setTimeout.bind(window);
const put = (f, ms, every) => { timers.set(++id, { at: vt + Math.max(1, ms || 0), f, every }); return id; };
window.setTimeout = (f, ms, ...a) => put(() => f(...a), ms);
window.setInterval = (f, ms, ...a) => put(() => f(...a), ms, ms);
window.clearTimeout = window.clearInterval = (n) => timers.delete(n);
window.requestAnimationFrame = (f) => { frames.set(++id, f); return id; };
window.cancelAnimationFrame = (n) => frames.delete(n);
performance.now = () => vt;
Math.random = () => (seed + 0.5) / 1e6;
const media = window.matchMedia.bind(window);
window.matchMedia = (q) => (q.includes('reduced-motion') ? { matches: true, addEventListener() {}, removeEventListener() {} } : media(q));
Element.prototype.scrollIntoView = () => {}; // the reel holds the camera
localStorage.clear();

const RATE = 44100;
let ctx = null;
window.AudioContext = function () {
  ctx = new OfflineAudioContext(2, api.seconds * RATE, RATE);
  Object.defineProperties(ctx, { currentTime: { get: () => vt / 1000 }, state: { get: () => 'running' }, resume: { value: async () => {} }, close: { value: async () => {} } });
  return ctx;
};
const cut = AudioBufferSourceNode.prototype.stop;
AudioBufferSourceNode.prototype.stop = function (t) { cut.call(this, t ?? vt / 1000); };

const api = window.api = {
  seconds: 60,
  seed(n) { seed = n; },
  /** A chain made the way the presses make it: [link or 'roll:bass', seed]. */
  async chain(style, moves) {
    const { advance, emptyChain, reroll } = await import('../../src/lab/chain.ts');
    let c = emptyChain(style);
    for (const [what, n] of moves) c = what.startsWith('roll:') ? reroll(c, what.slice(5), n) : what.startsWith('pick:') ? { ...c, pick: +what.slice(5) } : advance(c, n);
    return c;
  },
  async open(chain) {
    const { saveMade } = await import('../../src/ui/site/made.ts');
    saveMade(chain, 'x');
    applyTheme(); setLang('en', false);
    const Page = (await import('../../src/ui/site/MakePage.svelte')).default;
    mount(Page, { target: document.getElementById('app') });
    flushSync();
    await document.fonts.ready;
  },
  /** everything that is due by `ms`, in its order and at its own time */
  to(ms) {
    for (;;) {
      let n = 0, t = null;
      for (const [k, x] of timers) if (x.at <= ms && (!t || x.at < t.at)) { n = k; t = x; }
      if (!t) break;
      vt = Math.max(vt, t.at);
      if (t.every) t.at += t.every; else timers.delete(n);
      t.f();
    }
    vt = ms;
    flushSync();
  },
  paint() {
    const now = [...frames.values()]; frames.clear(); now.forEach((f) => f(vt)); flushSync();
    for (const a of document.getAnimations()) { if (!anims.has(a)) { anims.set(a, vt); a.pause(); } a.currentTime = Math.min(vt - anims.get(a), a.effect.getComputedTiming().endTime); }
  },
  find(sel, text) { const e = [...document.querySelectorAll(sel)].find((x) => !text || x.textContent.trim().startsWith(text)); if (!e) throw new Error(`nothing at ${sel} ${text ?? ''}: ${[...document.querySelectorAll(sel)].map((x) => x.textContent.trim())}`); return e; },
  has(sel, text) { return [...document.querySelectorAll(sel)].some((x) => !text || x.textContent.trim().startsWith(text)); },
  click(sel, text) { api.find(sel, text).click(); flushSync(); },
  box(sel, text) { const r = api.find(sel, text).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; },
  async pcm() {
    const b = await OfflineAudioContext.prototype.startRendering.call(ctx);
    const o = new Int16Array(b.length * 2), [l, r] = [b.getChannelData(0), b.getChannelData(1)];
    // room for the peaks: the mix sets the level
    for (let i = 0; i < b.length; i++) { o[2 * i] = Math.max(-1, Math.min(1, l[i] * 0.6)) * 32767; o[2 * i + 1] = Math.max(-1, Math.min(1, r[i] * 0.6)) * 32767; }
    return o;
  },
};
nativeTimeout(() => (window.up = true), 0);
