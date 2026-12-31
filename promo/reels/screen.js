// Takes of the real app (promo/film) inside a reel: the pictures of a take on a phone or a computer, a camera that moves over them, the hand, and the words.
import { C, W, H, FPS, seg, lerp, out, inOut, clamp, say, font, fit } from './kit.js';

export const VIEW = { phone: [390, 720], desk: [1120, 920] };
export const WHOLE = { phone: [-12, -14, 414, 748], desk: [-18, -52, 1156, 990] };
const STAGE = { x: W / 2, y: 1168, w: 1040, h: 1340 }; // where the camera shows a box

/** A take: its frames, asked for by the second, and what the hands did. */
export async function take(name, first) {
  const at = `/promo/out/film/${name}`, info = await (await fetch(`${at}/hand.json`)).json(), kept = new Map();
  // a press, and the way to it: where the hand is at any second
  const presses = info.hand.filter((h, i, all) => h.down && !all[i - 1]?.down);
  const kindAt = (t) => info.cuts.findLast((c) => c.t <= t + 1e-6)?.kind ?? first;
  return {
    ...info, presses, kindAt,
    async picture(t) {
      const n = clamp(Math.round(t * FPS), 0, info.frames - 1);
      if (!kept.has(n)) { const b = await createImageBitmap(await (await fetch(`${at}/${String(n).padStart(5, '0')}.jpg`)).blob()); kept.set(n, b); if (kept.size > 6) { const [k, old] = kept.entries().next().value; old.close(); kept.delete(k); } }
      return kept.get(n);
    },
    /** { x, y, down, seen } */
    handAt(t) {
      const past = info.hand.findLast((h) => h.t <= t + 1e-6), next = presses.find((h) => h.t > t);
      const here = past && past.kind === kindAt(t) ? past : null;
      if (here?.down && info.hand.some((h) => h.t > t - 0.1 && h.t <= t + 0.1 && h !== here && h.down)) return { x: here.x, y: here.y, down: true, seen: 1 };
      const coming = next && next.kind === kindAt(t) && next.t - t < 0.5 && kindAt(next.t) === kindAt(t) ? next : null;
      if (coming) {
        const from = here && t - here.t < 2.5 ? here : { x: coming.x + 60, y: coming.y + 130 }, start = Math.max(here && t - here.t < 2.5 ? here.t : -9, coming.t - 0.42), k = inOut(seg(t, start, coming.t - 0.04));
        return { x: lerp(from.x, coming.x, k), y: lerp(from.y, coming.y, k), down: coming.t - t < 0.04, seen: Math.max(seg(t, coming.t - 0.5, coming.t - 0.36), here ? 1 - seg(t, here.t + 0.25, here.t + 0.45) : 0) };
      }
      return here ? { x: here.x, y: here.y, down: t - here.t < 0.09, seen: 1 - seg(t, here.t + 0.25, here.t + 0.45) } : null;
    },
  };
}

/** what the camera must do to show a box of the screen: scale and the point in the middle */
export const aim = ([x, y, w, h], cap = 9) => ({ s: Math.min(STAGE.w / w, STAGE.h / h, cap), x: x + w / 2, y: y + h / 2 });
/** to fill about `size` pixels with a box: two of these over a cut are a match */
export const fill = (m, size = 620) => ({ s: clamp(size / Math.max(m.w, m.h), 0.8, 7), x: m.x + m.w / 2, y: m.y + m.h / 2 });
export const between = (a, b, k) => { const s = a.s * (b.s / a.s) ** k, q = Math.abs(b.s - a.s) < 1e-4 ? k : (1 / a.s - 1 / s) / (1 / a.s - 1 / b.s); return { s, x: lerp(a.x, b.x, q), y: lerp(a.y, b.y, q) }; };

/** a box `w` wide around a point, kept inside the screen: for a hit close up */
export const near = (kind, x, y, w) => { const [W0, H0] = VIEW[kind], h = w * (STAGE.h / STAGE.w); return [clamp(x - w / 2, -8, W0 - w + 8), clamp(y - h / 2, -8, H0 - h + 8), w, h]; };
/** all of the speed on the first frame, a little too far, and back */
export const slam = (k) => k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.exp(-6.5 * k) * Math.cos(5 * k) * (1 - k ** 4);
const HIT = 0.3, WIND = 0.09; // bars: a hit settles in this, and is wound up in that
/** the camera at bar `b`, over [bar, aim] keys: it stands, winds up away from where it will go, and hits on the key */
export function rig(keys, b, from = keys[0][1]) {
  let cam = from;
  for (let i = 0; i < keys.length; i++) {
    const [at, to] = keys[i]; if (b < at - WIND) break;
    if (b < at) { const k = seg(b, at - WIND, at) ** 2; return { ...cam, s: cam.s * (to.s > cam.s ? 1 - 0.07 * k : 1 + 0.07 * k) }; }
    cam = between(cam, to, slam(Math.min(1, (b - at) / HIT)));
  }
  return cam;
}
/** what the beat and the presses do to the camera: a push that dies away */
export const kick = (tk, t, kind, bar) => {
  const p = tk.presses.findLast((h) => h.t <= t && h.kind === kind);
  return 1 + 0.022 * Math.exp(-(t % (bar / 4)) * 14) + (p ? 0.06 * Math.exp(-(t - p.t) * 13) : 0);
};
/** the device through an open shutter: a fast move smears. `at(back)` is the camera `back` frames ago */
export function filmed(g, kind, pic, at) {
  const a = at(0), z = at(0.6), far = Math.hypot((a.x - z.x) * a.s, (a.y - z.y) * a.s) + Math.abs(a.s / z.s - 1) * 600, n = far < 14 ? 1 : clamp(Math.ceil(far / 5), 3, 18);
  for (let i = 0; i < n; i++) device(g, kind, pic, n > 1 ? at((0.6 * i) / (n - 1)) : a, i ? { alpha: 1 / (i + 1), ground: C.bg } : {});
}

const spare = new OffscreenCanvas(W, H).getContext('2d');
/** one device under the camera; a pale one is painted whole beside it first, or its frame would show through its screen */
export function device(g, kind, pic, cam, o = {}) {
  if ((o.alpha ?? 1) < 1) {
    spare.clearRect(0, 0, W, H); if (o.ground) { spare.fillStyle = o.ground; spare.fillRect(0, 0, W, H); }
    device(spare, kind, pic, cam); g.globalAlpha = o.alpha; g.drawImage(spare.canvas, 0, 0); g.globalAlpha = 1; return;
  }
  const [w, h] = VIEW[kind], phone = kind === 'phone';
  g.save();
  g.translate(STAGE.x, STAGE.y); g.scale(cam.s, cam.s); g.translate(-cam.x, -cam.y);
  g.fillStyle = '#26272b'; g.strokeStyle = '#4a4c53'; g.lineWidth = 1.5;
  g.beginPath(); if (phone) g.roundRect(-9, -11, w + 18, h + 22, 40); else g.roundRect(-7, -40, w + 14, h + 47, 14); g.fill(); g.stroke();
  if (!phone) {
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(14 + i * 20, -20, 6, 0, 7); g.fill(); });
    g.fillStyle = '#17181b'; g.beginPath(); g.roundRect(w / 2 - 150, -32, 300, 24, 12); g.fill();
    g.fillStyle = C.soft; g.font = '500 13px JB'; g.letterSpacing = '0px'; g.textAlign = 'center'; g.fillText('groovebox.online', w / 2, -15.500); g.textAlign = 'left';
  }
  g.beginPath(); g.roundRect(0, 0, w, h, phone ? 30 : 8); g.clip();
  g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, w, h);
  g.restore();
}
export const place = (cam, p) => [STAGE.x + (p.x - cam.x) * cam.s, STAGE.y + (p.y - cam.y) * cam.s];

/** a finger on a phone, an arrow on a computer, and a ring where it pressed */
export function hand(g, tk, t, cam, kind) {
  for (const p of tk.presses) {
    const d = (t - p.t) / 0.32; if (d < 0 || d >= 1 || p.kind !== kind) continue;
    const [x, y] = place(cam, p); g.globalAlpha = 1 - d; g.strokeStyle = C.amber; g.lineWidth = 7; g.beginPath(); g.arc(x, y, 34 + 74 * out(d), 0, 7); g.stroke();
  }
  g.globalAlpha = 1;
  const h = tk.handAt(t); if (!h || h.seen <= 0) return;
  const [x, y] = place(cam, h);
  g.save(); g.globalAlpha = h.seen; g.translate(x, y);
  if (kind === 'phone') {
    const r = h.down ? 38 : 48; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 22; g.fillStyle = h.down ? 'rgba(255,255,255,.72)' : 'rgba(255,255,255,.42)'; g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.shadowBlur = 0; g.stroke();
  } else {
    const z = h.down ? 2.5 : 2.9; g.scale(z, z); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 14; g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 1.6; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 19); g.lineTo(4.6, 15); g.lineTo(7.8, 22.4); g.lineTo(11, 21); g.lineTo(7.9, 13.8); g.lineTo(13.800, 13.4); g.closePath(); g.fill(); g.shadowBlur = 0; g.stroke();
  }
  g.restore();
}

/** the words stand on the ground of the reel, and the screen goes away under them */
export function shade(g, y = 440) {
  g.fillStyle = C.bg; g.fillRect(0, 0, W, y);
  const k = g.createLinearGradient(0, y, 0, y + 60); k.addColorStop(0, C.bg); k.addColorStop(1, 'rgba(20,20,20,0)'); g.fillStyle = k; g.fillRect(0, y, W, 60);
}
/** two lines, and a number before them */
export function words(g, text, t, o = {}) {
  const X = 60, left = o.n ? (String(o.n).length > 1 ? 350 : 235) : X, size = Math.min(o.size ?? 108, ...text.map((l) => fit(g, l, 1010 - left)));
  if (o.n) { font(g, 250); g.save(); g.beginPath(); g.rect(0, 130, W, 225); g.clip(); g.fillStyle = C.amber; g.fillText(String(o.n), 50, 338 + (1 - out(t)) * 230); g.restore(); }
  say(g, text, left, 338 - size * 1.04, size, { t, marks: o.marks });
}
export { W, H, C, seg, lerp, out, inOut, clamp, font, fit };
