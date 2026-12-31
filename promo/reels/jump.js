// "One studio, any screen": one beat, never stopped, that jumps between a computer and a phone (promo/film/takes.cjs: jump). Every jump
// lands on the same thing on the other screen: a clip on its clip, a knob on its knob.
import { endCard } from './kit.js';
import { take, aim, near, fill, between, rig, kick, filmed, device, hand, shade, words, WHOLE, C, W, H, seg, out, clamp, font } from './screen.js';

const bar = 240 / 124, END = 29, TOTAL = 31, { phone: P, desk: D } = WHOLE;
const ph = (x, y, w = 220) => near('phone', x, y, w), dk = (x, y, w = 320) => near('desk', x, y, w);
const steps = [95, 440, 690, 470], hero = { text: ['One studio.', 'Any screen.'], marks: { 'Any': C.amber, 'screen.': C.amber } };
const PARTS = [
  { at: 0, ...hero, see: [] }, { at: 0.5, ...hero, see: [] }, { at: 1, ...hero, see: [] }, { at: 1.5, ...hero, see: [] },
  { at: 2, text: ['Draw', 'the drums'], see: [[2.3, steps], [2.42, dk(230, 766, 400)], [3, dk(580, 766, 400)], [3.5, steps]] },
  { at: 4, text: ['Play', 'the drums'], see: [[4.42, ph(322, 222)], [4.6, P], [5, ph(195, 478)], [5.2, P], [5.38, ph(68, 222)], [5.6, P]] },
  { at: 6, text: ['Write the', 'bass'], see: [[6.35, steps], [6.55, dk(500, 622)], [6.8, dk(612, 562)], [7.2, steps]] },
  { at: 8, text: ['Let it write', 'the chords'], see: [[8.33, ph(273, 692)], [8.55, [0, 0, 390, 580]], [9.1, [0, 50, 390, 340]], [9.54, ph(352, 529)], [9.72, P]] },
  { at: 10, text: ['Turn a knob', 'by mouse'], see: [[10.45, [560, 90, 520, 480]], [10.7, dk(954, 304, 280)], [11.4, [560, 90, 520, 480]]] },
  { at: 12, text: ['Same knob,', 'by thumb'], see: [[12.38, ph(243, 173)], [13, [0, 50, 390, 420]], [13.5, P]] },
  { at: 14, text: ['Close', 'the filter'], see: [[14.3, [650, 290, 470, 360]], [15, D], [15.5, [650, 290, 470, 360]]] },
  { at: 16, text: ['Open', 'the filter'], see: [[16.4, [0, 130, 390, 480]], [17, P], [17.5, [0, 130, 390, 480]]] },
  { at: 18, text: ['Big screen', 'drop'], marks: { drop: C.amber }, see: [[18.3, [90, 30, 690, 470]], [18.5, dk(632, 340)], [18.8, D], [19.25, [90, 30, 690, 470]], [19.5, dk(632, 323)], [19.75, D]] },
  { at: 20, text: ['Small screen', 'drop'], marks: { drop: C.amber }, see: [[20.3, [0, 28, 390, 500]], [20.5, ph(22, 416)], [20.8, P], [21.25, [0, 28, 390, 500]], [21.6, P]] },
  { at: 22, text: ['Mix it', 'at your desk'], see: [[22.35, [85, 90, 640, 620]], [22.72, dk(118, 620)], [23.1, [85, 90, 640, 620]], [23.45, dk(118, 620)], [23.7, D]] },
  { at: 24, text: ['Mix it', 'on the sofa'], see: [[24.3, [0, 40, 390, 480]], [24.5, ph(270, 297)], [25.2, P], [25.5, [0, 40, 390, 480]]] },
  { at: 26, text: ['Build the song', 'at home'], see: [[26.35, [460, 90, 660, 560]], [26.75, D], [27.1, [460, 90, 660, 560]]] },
  { at: 27.5, text: ['Finish it', 'on the bus'], see: [[27.9, [0, 60, 390, 400]], [28.5, P]] },
];

export default async function () {
  const cover = new URLSearchParams(location.search).has('cover'), tk = await take('jump', 'desk');
  const parts = PARTS.map((p, i) => ({ ...p, i, kind: tk.kindAt(p.at * bar + 1 / 30), end: PARTS[i + 1]?.at ?? END, mark: tk.marks.find((m) => m.t >= p.at * bar - 0.04 && m.t < (PARTS[i + 1]?.at ?? END) * bar - 0.04) }));
  for (const p of parts) if (!p.mark) throw new Error(`no mark in ${p.at}`);
  const camera = (p, t) => {
    const b = t / bar, whole = aim(p.kind === 'phone' ? P : D), leave = p.i < 4 ? 0.1 : 0.15;
    const cam = { ...rig([[p.at, whole], ...p.see.map(([at, box]) => [at, aim(box)])], Math.max(b, p.at), p.i ? fill(p.mark) : whole) };
    const k = p.i < parts.length - 1 ? seg(b, p.end - leave, p.end) : 0, c = k ? between(cam, fill(p.mark), k ** 3) : cam;
    return { ...c, s: c.s * kick(tk, t, p.kind, bar) };
  };
  const toggle = (f, x) => { // which screen it is: 0 the computer, 1 the phone
    const w = 960, y = 382; f.fillStyle = '#232326'; f.beginPath(); f.roundRect(60, y, w, 74, 37); f.fill();
    f.fillStyle = C.amber; f.beginPath(); f.roundRect(66 + x * (w / 2), y + 6, w / 2 - 12, 62, 31); f.fill();
    font(f, 36); f.textAlign = 'center'; ['computer', 'phone'].forEach((s, i) => { f.fillStyle = Math.abs(x - i) < 0.5 ? '#000' : C.soft; f.fillText(s, 60 + w / 4 + (i * w) / 2, y + 49); }); f.textAlign = 'left';
  };
  return {
    frames: Math.round(TOTAL * bar * 30), bar, still: true,
    audio: () => ({ bar, parts: [{ src: 'jump/take', from: 0, at: 0, bars: END }], hit: [18], end: { at: END, start: 18 * bar, src: ['jump/take'] }, seconds: TOTAL * bar }),
    async draw(t, g, f) {
      const b = t / bar;
      if (b >= END && !cover) { endCard(f, t - END * bar, ['One studio.', 'Any screen.'], { size: 130 }); return; }
      const i = parts.findLastIndex((p) => b >= p.at - 1e-6), p = parts[i], at = (back) => camera(p, Math.max(p.at * bar, t - back / 30));
      g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
      const ago = t - p.at * bar, melt = i ? 1 - clamp(ago / 0.08) : 0; // the last picture of the other screen melts into this one
      filmed(g, p.kind, await tk.picture(Math.max(t, p.at * bar + 1 / 60)), at);
      if (melt > 0) { const q = parts[i - 1]; device(g, q.kind, await tk.picture(p.at * bar - 1 / 30), { ...fill(q.mark), s: fill(q.mark).s * (1 + ago) }, { alpha: melt }); }
      hand(g, tk, t, at(0), p.kind);
      shade(f, 470);
      const same = i && parts[i - 1].text === p.text;
      words(f, p.text, same || !i || cover ? 1 : seg(b, p.at - 0.02, p.at + 0.24), { marks: p.marks, size: 116 });
      const side = p.kind === 'phone' ? 1 : 0; toggle(f, i ? 1 - side + (2 * side - 1) * out(seg(b, p.at, p.at + 0.14)) : side);
    },
  };
}
