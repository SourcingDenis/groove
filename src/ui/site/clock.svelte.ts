/** A looping clock for the schematic diagrams: `t` is seconds into the loop. It only runs while the diagram is on screen. */
export class Clock {
  t = $state(0);
  constructor(readonly dur: number, /** the moment to show when motion is reduced: a frame that explains the diagram */ readonly still: number) {
    this.t = still;
  }
}

/** Svelte action: runs the clock while the element is visible (about 30 frames a second); under reduced motion it holds still. */
export function run(node: Element, c: Clock) {
  if (typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches || typeof IntersectionObserver === 'undefined') {
    c.t = c.still;
    return;
  }
  let raf = 0;
  let t0 = 0;
  let last = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (now - last < 33) return;
    last = now;
    c.t = ((now - t0) / 1000) % c.dur;
  };
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !raf) {
      t0 = performance.now() - c.t * 1000;
      raf = requestAnimationFrame(frame);
    } else if (!e.isIntersecting && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  });
  io.observe(node);
  return { destroy() { io.disconnect(); cancelAnimationFrame(raf); } };
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 0 before `a`, 1 after `b`, a straight line between */
export const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
/** a smooth 0 → 1 → 0 bump centred on `at`, `w` seconds wide */
export const bump = (t: number, at: number, w: number) => Math.max(0, 1 - Math.abs(t - at) / w);
