// "How to make old skool house drums": the whole groove first, then one layer at a time on a grid of sixteen steps.
// The grid is drawn from the steps that play, and the playhead swings with them.
import { C, W, H, seg, clamp, out, say, loadBeat, endCard, font, fit } from './kit.js';
import { END_CARD } from './howto.js';

const X = 60, WIDE = 900, LATE = 0.02; // the right edge stays clear of the app's buttons; a stem comes this much late
const LANES = [['Kick', 'KICK', C.red], ['Clap', 'CLAP', C.amber], ['Loop', 'TOP LOOP', C.blue], ['Hat', 'OPEN HAT', C.purple], ['Ghost', 'GHOST', C.green]];
// what is heard in each part, two bars each
const PARTS = [
  ['Old skool house at 125', 5], ['Start with the kick', 1], ['Clap on 2 and 4', 2], ['A busy loop on top', 3], ['Open hat between kicks', 4], ['Ghost notes. Done.', 5],
];
const EACH = 2, END = PARTS.length * EACH, cover = new URLSearchParams(location.search).has('cover');

export default async function () {
  const beat = await loadBeat('how-oldskool'), { bar, tracks: T, project } = beat;
  const swing = (project.swing * 2) / 3, starts = (s) => s + (s % 2 ? swing : 0); // in steps
  return {
    frames: Math.round((END * bar + 3) * 30), bar,
    audio() {
      const parts = LANES.flatMap(([name], i) => PARTS.flatMap(([, n], k) => (i < n ? [{ src: `how-oldskool/Drop-${name}`, from: (k * EACH) % 8 + LATE / bar, at: k * EACH, bars: EACH }] : [])));
      return { bar, parts, hit: [2], end: { at: END, start: LATE, src: ['Kick', 'Clap'].map((n) => `how-oldskool/Drop-${n}`) }, seconds: END * bar + 3 };
    },
    draw(t, g, f) {
      const b = t / bar;
      if (b >= END && !cover) return endCard(f, t - END * bar, END_CARD.lines, END_CARD.o);
      const k = cover ? 0 : Math.floor(b / EACH), [line, layers] = PARTS[k];
      const now = (((b % 1) + 1) % 1) * 16, at = cover ? -1 : Array.from({ length: 16 }, (_, s) => s).findLast((s) => now >= starts(s)) ?? 15;
      f.fillStyle = C.bg; f.fillRect(0, 0, W, H);
      const center = (text, y, size, color, weight = 800) => { font(f, Math.min(size, fit(f, text, WIDE, weight)), weight); f.fillStyle = color; f.textAlign = 'center'; f.fillText(text, X + WIDE / 2, y); f.textAlign = 'left'; };
      // where we are
      const seg6 = (WIDE - (PARTS.length - 1) * 12) / PARTS.length;
      PARTS.forEach((_, i) => { const x = X + i * (seg6 + 12); f.fillStyle = C.line; f.fillRect(x, 214, seg6, 10); f.fillStyle = C.amber; f.fillRect(x, 214, seg6 * (cover ? 0 : seg(b, i * EACH, (i + 1) * EACH)), 10); });
      center('HOW TO MAKE', 320, 72, C.amber);
      center('OLD SKOOL HOUSE DRUMS', 400, 80, C.ink);
      // tempo and swing
      font(f, 46); f.fillStyle = C.soft; f.fillText('125 BPM', 245, 486);
      f.fillStyle = C.amber; f.beginPath(); f.roundRect(490, 434, f.measureText('64% SWING').width + 60, 70, 14); f.fill(); f.fillStyle = '#141414'; f.fillText('64% SWING', 520, 486);
      // what is new
      const into = cover || !k ? 1 : seg(b, k * EACH, k * EACH + 0.2);
      say(f, [cover ? PARTS[0][0] : line], X + WIDE / 2, 600, Math.min(68, fit(f, line, WIDE)), { t: into, align: 'center' });
      font(f, 36); const cta = 'made in Groove · link in bio', w = f.measureText(cta).width + 70;
      f.strokeStyle = C.amber; f.lineWidth = 4; f.beginPath(); f.roundRect(X + WIDE / 2 - w / 2, 636, w, 66, 33); f.stroke(); center(cta, 682, 36, C.ink);
      // the grid
      const cell = WIDE / 16;
      for (let q = 0; q < 4; q++) { font(f, 36); f.fillStyle = C.dim; f.fillText(String(q + 1), X + q * 4 * cell + 6, 766); }
      LANES.forEach(([name, label, color], i) => {
        const y = 826 + i * 142, on = cover || i < layers, fresh = !cover && k > 0 && i === layers - 1 && k < 5 + 1;
        font(f, 34); f.fillStyle = on ? color : '#565656'; f.fillText(label, X, y - 12);
        for (let s = 0; s < 16; s++) {
          const x = X + s * cell + 3, hit = T[name].hits.find((h) => h.s === s), lit = hit && on && s === at;
          f.fillStyle = s % 4 ? '#1e1e1e' : '#292929'; f.beginPath(); f.roundRect(x, y, cell - 6, 96, 10); f.fill();
          if (hit) {
            const tall = 96 * (0.4 + 0.6 * clamp(hit.v));
            f.fillStyle = lit ? '#fff' : color; f.globalAlpha = lit ? 1 : on ? 0.85 : 0.18;
            if (lit) { f.shadowColor = color; f.shadowBlur = 34; }
            const grow = fresh ? 1 - out(seg(b, k * EACH + s / 64, k * EACH + s / 64 + 0.2)) : 0;
            f.beginPath(); f.roundRect(x, y + 96 - tall * (1 - grow), cell - 6, tall * (1 - grow), 10); f.fill();
            f.globalAlpha = 1; f.shadowBlur = 0;
          }
          if (s === at) { f.strokeStyle = '#fff'; f.lineWidth = 4; f.beginPath(); f.roundRect(x, y, cell - 6, 96, 10); f.stroke(); }
        }
      });
    },
  };
}
