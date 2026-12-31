// "The 60-second tour": the app's own welcome tour, on a phone and then on a computer (promo/film/takes.cjs: tour-phone, tour-desk).
import { endCard } from './kit.js';
import { take, aim, near, rig, kick, slam, filmed, device, hand, shade, words, WHOLE, C, W, H, seg, clamp } from './screen.js';

const bar = 240 / 132, SPLIT = 19, END = 31, TOTAL = 33;
const PHONE = WHOLE.phone, DESK = WHOLE.desk;
// `see`: [bar, box of the screen] the camera goes to
const ph = (x, y, w = 220) => near('phone', x, y, w), dk = (x, y, w = 320) => near('desk', x, y, w);
const CLIPS = [0, 28, 390, 440], GEN = [0, 0, 390, 560], PADS = [0, 90, 390, 520], XY = [0, 60, 390, 520], SONG = [0, 30, 390, 440];
const STEPS = [95, 440, 690, 470], RACK = [540, 60, 560, 520], LINE = [400, 90, 720, 600], AUTO = [85, 545, 700, 350], MIX = [330, 90, 600, 620];
const PARTS = [
  { at: 0, text: ['The 60-second', 'tour of Groove'], marks: { '60-second': C.amber }, see: [[0, PHONE], [0.5, [0, 250, 390, 250]], [1, PHONE], [1.42, ph(338, 411, 200)]] },
  { at: 2, text: ['Tap a clip.', 'It plays.'], see: [[1.75, PHONE], [2.25, CLIPS], [2.72, ph(238, 272)], [3.1, CLIPS], [3.45, ph(316, 272)]] },
  { at: 4, text: ['Tap a row.', 'It all plays.'], see: [[4, PHONE], [4.55, ph(22, 272)], [4.9, CLIPS], [5.5, PHONE]] },
  { at: 6, text: ['Swap the', 'drum kit'], see: [[6, PHONE], [6.62, ph(83, 68)], [6.82, [0, 0, 390, 500]], [7.0, ph(150, 416, 260)], [7.4, [0, 0, 390, 500]], [7.95, ph(150, 296, 260)], [8.4, PHONE]] },
  { at: 9, text: ['Let Groove', 'write chords'], see: [[9, PHONE], [9.58, ph(273, 692)], [9.9, GEN], [10.7, ph(59, 529)], [11, [0, 50, 390, 340]], [12.08, ph(352, 529)], [12.4, PHONE]] },
  { at: 13, text: ['Play it', 'by hand'], see: [[13, PHONE], [13.38, ph(117, 692)], [13.62, PADS], [14, ph(195, 478, 240)], [14.19, ph(322, 222, 240)], [14.38, PADS], [14.75, ph(68, 222, 240)]] },
  { at: 15, text: ['Sweep the', 'filter'], see: [[15.02, XY], [15.75, PHONE], [16.45, ph(330, 200, 260)]] },
  { at: 17, text: ['Turn rows', 'into a song'], see: [[16.95, PHONE], [17.28, ph(273, 692)], [17.5, SONG], [17.95, ph(166, 123)], [18.2, SONG], [18.35, ph(312, 123)], [18.65, PHONE]] },
  { at: 19, text: ['Now on your', 'computer'], marks: { computer: C.amber }, see: [[19, DESK], [19.6, STEPS], [20.05, dk(207, 711)], [20.25, dk(371, 711)], [20.46, dk(534, 711)], [20.66, dk(698, 711)]] },
  { at: 21, text: ['Every part', 'is a device'], see: [[20.95, DESK], [21.4, RACK], [21.7, dk(954, 304)], [22.5, RACK]] },
  { at: 23, text: ['Stretch it on', 'a timeline'], see: [[22.95, DESK], [23.4, LINE], [23.76, dk(726, 503)], [24.3, LINE]] },
  { at: 25, text: ['Draw how', 'it moves'], see: [[24.95, DESK], [25.4, AUTO], [25.7, dk(212, 676, 380)], [26.13, dk(432, 676, 380)], [26.57, dk(650, 676, 380)], [26.78, AUTO]] },
  { at: 27, text: ['Balance', 'the mix'], see: [[26.95, DESK], [27.4, MIX], [27.75, dk(664, 367)], [28.4, MIX]] },
  { at: 29, text: ['Take it to', 'your DAW'], marks: { DAW: C.amber }, see: [[28.95, DESK], [29.8, dk(961, 60)], [30, [640, 0, 480, 640]], [30.5, [690, 300, 330, 230]]] },
];
const SEE = PARTS.flatMap((p) => p.see).map(([at, box]) => [at, aim(box)]);
const ON = [SEE.filter((s) => s[0] < SPLIT), SEE.filter((s) => s[0] >= SPLIT)];

export default async function () {
  const cover = new URLSearchParams(location.search).has('cover'), phone = await take('tour-phone', 'phone'), desk = await take('tour-desk', 'desk');
  return {
    frames: Math.round(TOTAL * bar * 30), bar, still: true,
    audio: () => ({ bar, parts: [{ src: 'tour-phone/take', from: 0, at: 0, bars: SPLIT, loop: false }, { src: 'tour-desk/take', from: 0, at: SPLIT, bars: END - SPLIT }], hit: [SPLIT], end: { at: END, start: 0, src: ['tour-desk/take'] }, seconds: TOTAL * bar }),
    async draw(t, g, f) {
      const b = t / bar;
      if (b >= END && !cover) { endCard(f, t - END * bar, ['Your turn.'], { size: 150 }); return; }
      const [tk, u, kind] = b < SPLIT ? [phone, t, 'phone'] : [desk, t - SPLIT * bar, 'desk'];
      const pic = await tk.picture(u), drop = b >= SPLIT ? 1 - slam(Math.min(1, (b - SPLIT) / 0.3)) : 0;
      const at = (back) => { // the computer throws the phone off the screen
        const v = t - back / 30, on = b < SPLIT ? 0 : 1, c = { ...rig(ON[on], Math.max(v / bar, on ? SPLIT : 0)) };
        c.s *= kick(tk, Math.max(0, v - on * SPLIT * bar), kind, bar);
        if (on) c.y -= ((1 - slam(clamp((v / bar - SPLIT) / 0.3))) * 1500) / c.s;
        return c;
      };
      g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
      if (drop > 0.02) device(g, 'phone', await phone.picture(SPLIT * bar), { ...aim(PHONE), y: aim(PHONE).y + (1 - drop) * 900 });
      filmed(g, kind, pic, at); hand(g, tk, u, at(0), kind);
      shade(f);
      const i = PARTS.findLastIndex((p) => b >= p.at - 0.02), p = PARTS[i];
      words(f, p.text, i && !cover ? seg(b, p.at - 0.02, p.at + 0.26) : 1, { n: i || undefined, marks: p.marks });
      const n = PARTS.length - 1, w = (960 - (n - 1) * 8) / n;
      for (let k = 1; k <= n; k++) { const x = 60 + (k - 1) * (w + 8), end = PARTS[k + 1]?.at ?? END; f.fillStyle = C.line; f.fillRect(x, 400, w, 10); f.fillStyle = C.amber; f.fillRect(x, 400, w * seg(b, PARTS[k].at, end), 10); }
    },
  };
}
