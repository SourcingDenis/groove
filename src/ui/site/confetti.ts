/** Pads thrown up from a point, falling over whatever is on screen. The layer lies over the page and outlives it, so the app opens underneath. */

const GRAVITY = 1500;
/** how fast the air stops a piece */
const DRAG = 2.2;
const LIFE = 2.8;

export function confetti(x: number, y: number) {
  if (typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g) return;
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9999;pointer-events:none';
  g.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const colours = ['--accent', '--track-0', '--track-1', '--track-2', '--track-3', '--track-5'].map((c) => css.getPropertyValue(c).trim());
  // a wide screen takes more of them, and bigger
  const count = Math.round(Math.min(280, 130 + w / 9));
  const big = w > 700 ? 1.5 : 1.1;
  const power = Math.min(1500, 700 + h * 0.9);
  const pieces = Array.from({ length: count }, (_, i) => {
    // all round, but most of them up
    const a = -Math.PI / 2 + (Math.random() + Math.random() - 1) * Math.PI * 0.95;
    const v = power * (0.35 + Math.random() * 0.95);
    return {
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: colours[i % colours.length],
      w: (6 + Math.random() * 7) * big, h: (i % 3 ? 6 + Math.random() * 7 : 3 + Math.random() * 2) * big,
      turn: Math.random() * 6.3, spin: (Math.random() - 0.5) * 14, flip: Math.random() * 6.3, flips: 5 + Math.random() * 9, sway: Math.random() * 6.3,
    };
  });
  document.body.append(canvas);

  let t = 0;
  let last = performance.now();
  requestAnimationFrame(function frame(now) {
    // while the app loads, frames are late: the pieces wait instead of jumping
    const dt = Math.min(0.034, Math.max(0, now - last) / 1000);
    last = now;
    t += dt;
    g.clearRect(0, 0, w, h);
    if (t >= LIFE) return canvas.remove();
    const slow = Math.exp(-DRAG * dt);
    for (const p of pieces) {
      p.vx *= slow;
      p.vy = p.vy * slow + GRAVITY * dt;
      p.x += (p.vx + Math.sin(t * 5 + p.sway) * 45) * dt;
      p.y += p.vy * dt;
      p.turn += p.spin * dt;
      p.flip += p.flips * dt;
      if (p.y > h + 20) continue;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.turn);
      g.scale(1, Math.cos(p.flip));
      g.globalAlpha = Math.min(1, (LIFE - t) / 0.5);
      g.fillStyle = p.c;
      g.beginPath();
      g.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, 1.5);
      g.fill();
      g.restore();
    }
    requestAnimationFrame(frame);
  });
}

/** A plain click on a link that opens the app in this tab. */
export function opensApp(e: MouseEvent, hash: string): boolean {
  const a = (e.target as Element).closest?.('a');
  return a?.getAttribute('href') === hash && !e.button && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}

/** For such a click: a throw from the finger, or from the link when it came from the keyboard. */
export function celebrate(e: MouseEvent, hash: string) {
  if (!opensApp(e, hash)) return;
  const r = (e.target as Element).closest('a')!.getBoundingClientRect();
  if (e.detail) confetti(e.clientX, e.clientY);
  else confetti(r.left + r.width / 2, r.top + r.height / 2);
}
