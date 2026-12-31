// "One studio, any screen": one beat, never stopped, that jumps between a computer and a phone (promo/film/takes.cjs: jump). Every jump
// lands on the same thing on the other screen: a clip on its clip, a knob on its knob.
import { endCard } from './kit.js';
import { take, aim, fill, between, device, hand, shade, words, WHOLE, C, W, H, seg, inOut, out, clamp, font } from './screen.js';

const bar = 240 / 124, END = 29, TOTAL = 31, { phone: P, desk: D } = WHOLE;
const steps = [95, 440, 690, 470], hero = { text: ['One studio.', 'Any screen.'], marks: { 'Any': C.amber, 'screen.': C.amber } };
const PARTS = [
  { at: 0, ...hero, see: [] }, { at: 0.5, ...hero, see: [] }, { at: 1, ...hero, see: [] }, { at: 1.5, ...hero, see: [] },
  { at: 2, text: ['Draw', 'the drums'], see: [[2.35, steps]] },
  { at: 4, text: ['Play', 'the drums'], see: [] },
  { at: 6, text: ['Write the', 'bass'], see: [[6.4, steps]] },
  { at: 8, text: ['Let it write', 'the chords'], see: [[8.45, [0, 0, 390, 580]]] },
  { at: 10, text: ['Turn a knob', 'by mouse'], see: [[10.5, [560, 90, 520, 480]]] },
  { at: 12, text: ['Same knob,', 'by thumb'], see: [[12.3, [0, 50, 390, 420]]] },
  { at: 14, text: ['Close', 'the filter'], see: [[14.4, [620, 220, 500, 480]]] },
  { at: 16, text: ['Open', 'the filter'], see: [] },
  { at: 18, text: ['Big screen', 'drop'], marks: { drop: C.amber }, see: [[18.4, [90, 30, 690, 470]]] },
  { at: 20, text: ['Small screen', 'drop'], marks: { drop: C.amber }, see: [[20.35, [0, 28, 390, 500]]] },
  { at: 22, text: ['Mix it', 'at your desk'], see: [[22.35, [85, 90, 640, 620]]] },
  { at: 24, text: ['Mix it', 'on the sofa'], see: [[24.4, [0, 40, 390, 480]]] },
  { at: 26, text: ['Build the song', 'at home'], see: [[26.4, [460, 90, 660, 560]]] },
  { at: 27.5, text: ['Finish it', 'on the bus'], see: [] },
];

export default async function () {
  const cover = new URLSearchParams(location.search).has('cover'), tk = await take('jump', 'desk');
  const parts = PARTS.map((p, i) => ({ ...p, i, kind: tk.kindAt(p.at * bar + 1 / 30), end: PARTS[i + 1]?.at ?? END, mark: tk.marks.find((m) => m.t >= p.at * bar - 0.04 && m.t < (PARTS[i + 1]?.at ?? END) * bar - 0.04) }));
  for (const p of parts) if (!p.mark) throw new Error(`no mark in ${p.at}`);
  const LAND = 0.3, LEAVE = 0.2;
  const camera = (p, b) => {
    const whole = aim(p.kind === 'phone' ? P : D), quick = p.i < 4;
    let cam = between(p.i ? fill(p.mark) : whole, whole, out(seg(b, p.at, p.at + (quick ? 0.2 : LAND))));
    let from = whole;
    for (const [at, box] of p.see) { const to = aim(box); if (b >= at) cam = between(from, to, inOut(seg(b, at, at + 0.4))); from = to; }
    if (p.i < parts.length - 1) { const k = seg(b, p.end - (quick ? 0.12 : LEAVE), p.end); if (k) cam = between(cam, fill(p.mark), k ** 2.2); }
    return cam;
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
      const i = parts.findLastIndex((p) => b >= p.at - 1e-6), p = parts[i], cam = camera(p, b);
      g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
      const ago = t - p.at * bar, melt = i ? 1 - clamp(ago / 0.12) : 0; // the last picture of the other screen melts into this one
      device(g, p.kind, await tk.picture(Math.max(t, p.at * bar + 1 / 60)), cam);
      if (melt > 0) { const q = parts[i - 1]; device(g, q.kind, await tk.picture(p.at * bar - 1 / 30), { ...fill(q.mark), s: fill(q.mark).s * (1 + ago) }, { alpha: melt }); }
      hand(g, tk, t, cam, p.kind);
      shade(f, 470);
      const same = i && parts[i - 1].text === p.text;
      words(f, p.text, same || !i || cover ? 1 : seg(b, p.at - 0.02, p.at + 0.24), { marks: p.marks, size: 116 });
      const side = p.kind === 'phone' ? 1 : 0; toggle(f, i ? 1 - side + (2 * side - 1) * out(seg(b, p.at, p.at + 0.14)) : side);
    },
  };
}
