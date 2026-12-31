// "The 60-second tour": the app's own welcome tour, on a phone and then on a computer (promo/film/takes.cjs: tour-phone, tour-desk).
import { endCard } from './kit.js';
import { take, aim, between, device, hand, shade, words, WHOLE, C, W, H, seg, inOut, clamp } from './screen.js';

const bar = 240 / 132, SPLIT = 19, END = 31, TOTAL = 33;
const PHONE = WHOLE.phone, DESK = WHOLE.desk;
// `see`: [bar, box of the screen] the camera goes to
const PARTS = [
  { at: 0, text: ['The 60-second', 'tour of Groove'], marks: { '60-second': C.amber }, see: [[0, PHONE], [1.0, [0, 250, 390, 250]]] },
  { at: 2, text: ['Tap a clip.', 'It plays.'], see: [[1.75, PHONE], [2.6, [0, 28, 390, 440]]] },
  { at: 4, text: ['Tap a row.', 'It all plays.'], see: [[4, PHONE], [4.5, [-6, 28, 390, 440]]] },
  { at: 6, text: ['Swap the', 'drum kit'], see: [[6, PHONE], [6.75, [0, 0, 390, 500]]] },
  { at: 9, text: ['Let Groove', 'write chords'], see: [[9, PHONE], [10, [0, 0, 390, 560]], [12.2, PHONE]] },
  { at: 13, text: ['Play it', 'by hand'], see: [[13, PHONE]] },
  { at: 15, text: ['Sweep the', 'filter'], see: [[15.1, [0, 60, 390, 520]]] },
  { at: 17, text: ['Turn rows', 'into a song'], see: [[16.95, PHONE], [17.6, [0, 30, 390, 440]]] },
  { at: 19, text: ['Now on your', 'computer'], marks: { computer: C.amber }, see: [[19, DESK], [19.9, [95, 440, 690, 470]]] },
  { at: 21, text: ['Every part', 'is a device'], see: [[20.95, DESK], [21.65, [540, 60, 560, 520]]] },
  { at: 23, text: ['Stretch it on', 'a timeline'], see: [[22.95, DESK], [23.6, [400, 90, 720, 600]]] },
  { at: 25, text: ['Draw how', 'it moves'], see: [[24.95, DESK], [25.6, [85, 545, 700, 350]]] },
  { at: 27, text: ['Balance', 'the mix'], see: [[26.95, DESK], [27.6, [330, 90, 600, 620]]] },
  { at: 29, text: ['Take it to', 'your DAW'], marks: { DAW: C.amber }, see: [[28.95, DESK], [29.75, [640, 0, 480, 640]]] },
];
const SEE = PARTS.flatMap((p) => p.see), MOVE = 0.36;

export default async function () {
  const cover = new URLSearchParams(location.search).has('cover'), phone = await take('tour-phone', 'phone'), desk = await take('tour-desk', 'desk');
  const camera = (b) => {
    const i = Math.max(0, SEE.findLastIndex((s) => b >= s[0])), to = aim(SEE[i][1]);
    if (!i || SEE[i][0] === SPLIT) return to;
    return between(aim(SEE[i - 1][1]), to, inOut(seg(b, SEE[i][0], SEE[i][0] + MOVE)));
  };
  return {
    frames: Math.round(TOTAL * bar * 30), bar, still: true,
    audio: () => ({ bar, parts: [{ src: 'tour-phone/take', from: 0, at: 0, bars: SPLIT, loop: false }, { src: 'tour-desk/take', from: 0, at: SPLIT, bars: END - SPLIT }], hit: [SPLIT], end: { at: END, start: 0, src: ['tour-desk/take'] }, seconds: TOTAL * bar }),
    async draw(t, g, f) {
      const b = t / bar;
      if (b >= END && !cover) { endCard(f, t - END * bar, ['Your turn.'], { size: 150 }); return; }
      const [tk, u, kind] = b < SPLIT ? [phone, t, 'phone'] : [desk, t - SPLIT * bar, 'desk'];
      const cam = camera(b), pic = await tk.picture(u);
      // the computer comes up as the phone goes
      const turn = seg(b, SPLIT, SPLIT + 0.3);
      g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
      if (b >= SPLIT && turn < 1) { cam.y -= ((1 - inOut(turn)) * 500) / cam.s; device(g, 'phone', await phone.picture(SPLIT * bar), { ...aim(PHONE), y: aim(PHONE).y + inOut(turn) * 900 }); }
      cam.s *= 1 + 0.012 * (1 - clamp((b % 1) / 0.3)) * (b >= SPLIT ? 1 : 0.5);
      device(g, kind, pic, cam); hand(g, tk, u, cam, kind);
      shade(f);
      const i = PARTS.findLastIndex((p) => b >= p.at - 0.02), p = PARTS[i];
      words(f, p.text, i && !cover ? seg(b, p.at - 0.02, p.at + 0.26) : 1, { n: i || undefined, marks: p.marks });
      const n = PARTS.length - 1, w = (960 - (n - 1) * 8) / n;
      for (let k = 1; k <= n; k++) { const x = 60 + (k - 1) * (w + 8), end = PARTS[k + 1]?.at ?? END; f.fillStyle = C.line; f.fillRect(x, 400, w, 10); f.fillStyle = C.amber; f.fillRect(x, 400, w * seg(b, PARTS[k].at, end), 10); }
    },
  };
}
