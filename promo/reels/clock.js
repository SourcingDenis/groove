// Time stands still until the recorder moves it: the app's own panels animate frame by frame, the same on every machine.
let vt = 0, id = 1;
const frames = new Map(), timers = new Map();
export const clock = {
  install() {
    window.requestAnimationFrame = (f) => { frames.set(++id, f); return id; };
    window.cancelAnimationFrame = (n) => frames.delete(n);
    performance.now = () => vt;
    window.setTimeout = (f, ms = 0, ...a) => { timers.set(++id, { at: vt + ms, f: () => f(...a) }); return id; };
    window.clearTimeout = (n) => timers.delete(n);
    Element.prototype.setPointerCapture = () => {};
  },
  to(ms) {
    vt = ms;
    for (const [n, t] of [...timers]) if (t.at <= vt) { timers.delete(n); t.f(); }
  },
  paint() { const now = [...frames.values()]; frames.clear(); now.forEach((f) => f(vt)); },
};
