// "How to make drums that don't get boring": the same groove, and how many different bars there are in eight.
import { C, font } from './kit.js';
import { lesson } from './howto.js';

const HUE = ['#5a5a5a', C.teal, C.purple, C.orange, C.pink, C.blue, C.lime, C.green];
const seen = new Map();
/** eight bars as numbers: bars that play the same have the same one */
const bars = (s) => {
  if (seen.has(s)) return seen.get(s);
  const ids = [], r = Array.from({ length: 8 }, (_, b) => {
    const id = ['Kick', 'Clap', 'Hat', 'Conga'].map((n) => (s.tracks[n]?.hits ?? []).filter((h) => h.s >> 4 === b).map((h) => `${h.s % 16}:${h.v}`).join()).join('|');
    if (!ids.includes(id)) ids.push(id);
    return ids.indexOf(id);
  });
  seen.set(s, { r, count: ids.length }); return seen.get(s);
};
export default () => lesson({
  beat: 'how-drums', cover: ['How to make', 'drums that', "don't get boring"], bottom: 1270,
  lanes: [{ track: 'Kick', label: 'KICK', color: C.blue }, { track: 'Clap', label: 'CLAP', color: C.pink },
    { track: 'Conga', label: 'CONGA', color: C.orange, over(f, r, s, b, cell) { // where the loop of twelve starts again
      if (!s.twelve) return;
      const page = Math.floor(b) * 16;
      for (let k = 0; k < 128; k += 12) if (k >= page && k < page + 16) { const x = 60 + (k - page) * cell; f.fillStyle = C.amber; f.fillRect(x - 3, r.y - 8, 6, r.h + 16); font(f, 30); if (k > page) f.fillText('loop starts', Math.min(x, 760), r.y - 14); }
    } }, { track: 'Hat', label: 'HAT', color: C.teal }],
  sections: [
    { kind: 'hook', bars: 2, scene: 'Loop', title: ['How to make', 'drums that', "don't get boring"], marks: { boring: C.amber } },
    { kind: 'step', bars: 2, scene: 'Ghost', title: ['Add quiet', 'ghost hits'], fresh: (h, t) => (t === 'Clap' || t === 'Hat') && h.v < 0.5 },
    { kind: 'step', bars: 2, scene: 'Twelve', from: 0, title: ['Loop congas', 'over 12 steps'], fresh: (_, t) => t === 'Conga', twelve: true },
    { kind: 'step', bars: 2, scene: 'Fourth', from: 2, title: ['Bar 4: drop', 'the last kick'], fresh: (h, t) => t === 'Kick' && h.s >> 4 === 3, gap: 3 },
    { kind: 'step', bars: 2, scene: 'Eighth', from: 6, title: ['Bar 8: play', 'a drum fill'], fresh: (h, t) => (t === 'Kick' || t === 'Clap') && h.s >= 120 },
    { kind: 'before', bars: 1, scene: 'Loop', from: 0, title: ['Before'] },
    { kind: 'after', bars: 2, scene: 'Drop', from: 6, title: ['After'], note: '+ bass and open hat' },
  ],
  hit: 11,
  extra(f, s, b, d, { X, WIDE, rows, cell }) {
    if (s.gap === Math.floor(b)) { const r = rows[0]; f.strokeStyle = C.amber; f.lineWidth = 6; f.setLineDash([16, 12]); f.beginPath(); f.roundRect(X + 12 * cell + 4, r.y, cell - 8, r.h, 10); f.stroke(); f.setLineDash([]); }
    const { r, count } = bars(s), w = WIDE / 8;
    font(f, 34); f.fillStyle = C.soft; f.fillText('8 BARS:', X, 1326);
    f.fillStyle = count > 1 ? C.amber : C.red; f.fillText(count > 1 ? `${count} different ones` : 'all the same', X + 165, 1326);
    r.forEach((n, i) => {
      const on = Math.floor(b) === i; f.fillStyle = HUE[n]; f.globalAlpha = on ? 1 : 0.6; f.beginPath(); f.roundRect(X + i * w + 4, 1348, w - 8, 92, 10); f.fill(); f.globalAlpha = 1;
      if (on) { f.strokeStyle = '#fff'; f.lineWidth = 6; f.stroke(); }
      font(f, 40); f.fillStyle = on ? '#fff' : '#141414'; f.fillText(String(i + 1), X + i * w + w / 2 - 12, 1408);
    });
  },
});
