// "Turn one loop into a drop": the reel is its own arrangement; the playhead crosses it once.
import { C, font, clamp } from './kit.js';
import { lesson } from './howto.js';

const ROWS = [['KICK', ['Kick'], C.blue], ['CLAP', ['Clap'], C.pink], ['HATS', ['Hat', 'Open', 'Ride'], C.teal], ['CONGA', ['Conga'], C.orange], ['BASS', ['Bass'], C.amber], ['STAB', ['Stab'], C.purple], ['SNARE ROLL', ['Roll'], C.red], ['RISER', ['Riser'], C.lime]];
const DROP = 10;
export default () => lesson({
  beat: 'how-drop', cover: ['How to turn', 'one loop into', 'a drop'], lanes: [],
  sections: [
    { kind: 'hook', bars: 2, scene: 'Loop', title: ['How to turn', 'one loop into', 'a drop'], marks: { drop: C.amber }, note: 'You have this loop. Now what?' },
    { kind: 'step', bars: 2, scene: 'Loop', only: ['Bass', 'Stab'], title: ['Take all the', 'drums out'], note: 'Now people miss the kick.' },
    { kind: 'step', bars: 2, scene: 'Filter', from: 0, title: ['Close the', 'bass filter'], note: 'The low end gets darker.' },
    { kind: 'step', bars: 3.75, scene: 'Build', from: 0, title: ['Snare roll', 'and a riser'], note: 'Twice as fast, then twice again.' },
    { kind: 'step', bars: 0.25, scene: 'Build', from: 3.75, only: [], title: ['Silence'] },
    { kind: 'after', bars: 4, scene: 'Drop', from: 0, only: ['Kick', 'Clap', 'Hat', 'Open', 'Conga', 'Ride', 'Bass', 'Stab'], title: ['Everything back', 'at once'], note: 'Same loop + open hat and ride.' },
  ],
  hit: DROP,
  picture(f, s, b, d, b0, { list, end, X, WIDE, top, bottom }) {
    const w = WIDE / end, tall = (bottom - top) / ROWS.length;
    ROWS.forEach(([label, names, color], r) => {
      const y = top + r * tall + 36, h = tall - 46, live = names.some((n) => s.tracks[n]);
      font(f, 28); f.fillStyle = live ? color : '#6a6a6a'; f.fillText(label, X, y - 8);
      f.fillStyle = '#1b1b1b'; f.fillRect(X, y, WIDE, h);
      for (const x of list) {
        const mine = names.filter((n) => x.tracks[n]); if (!mine.length) continue;
        const now = x === s, past = b0 >= x.at, x0 = X + x.at * w; f.globalAlpha = now ? 1 : past ? 0.6 : 0.16;
        f.fillStyle = color; f.save(); f.beginPath(); f.roundRect(x0 + 2, y, x.bars * w - 4, h, 6); f.clip(); f.globalAlpha *= 0.3; f.fillRect(x0, y, x.bars * w, h); f.globalAlpha /= 0.3;
        if (label === 'RISER') { f.beginPath(); f.moveTo(x0, y + h); f.lineTo(x0 + x.bars * w, y); f.lineTo(x0 + x.bars * w, y + h); f.fill(); }
        else for (const n of mine) for (const q of x.tracks[n].hits) {
          const at = q.s / 16 - x.from; if (at < 0 || at >= x.bars) continue;
          const dark = x.scene === 'Filter' && n === 'Bass' ? 1 - 0.75 * clamp(at / 1.9) : 1, tallness = h * Math.max(0.2, q.v) * dark, on = now && b0 - x.at >= at && b0 - x.at < at + 0.08;
          f.fillStyle = on ? '#fff' : color; for (let e = 0; e < q.r; e++) f.fillRect(x0 + (at + e / q.r / 16) * w, y + h - tallness, q.r > 1 ? 1.5 : 2.6, tallness);
        }
        f.restore(); f.globalAlpha = 1;
      }
    });
    const gap = X + (DROP - 0.25) * w, past = b0 >= DROP - 0.25; f.strokeStyle = C.amber; f.globalAlpha = past ? 1 : 0.3; f.lineWidth = 4; f.strokeRect(gap, top + 4, 0.25 * w, bottom - top - 4); f.globalAlpha = 1;
    if (past) { font(f, 30); f.fillStyle = C.amber; f.textAlign = 'right'; f.fillText('1 beat of nothing', gap - 12, top + 26); f.textAlign = 'left'; }
    f.fillStyle = '#fff'; f.fillRect(X + b0 * w - 2, top + 4, 5, bottom - top - 4);
  },
});
