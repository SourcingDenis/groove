// "Keep or scrap?": the real takes of one lead with the critic's scores, the one that won, and what answers it.
import { C, W, H, seg, lerp, out, inOut, clamp, say, loadBeat, roll, floor, endCard, hitAt, font } from './kit.js';
import data from './takes.json';

const END = 10, PICK = 2;
export default async function () {
  const beat = await loadBeat('papermoon');
  const { bar, tracks: T } = beat;
  // from the worst to the best, evenly
  const wall = Array.from({ length: 60 }, (_, i) => data.takes[Math.round((1 - i / 59) * (data.takes.length - 1))]);
  const order = Array.from({ length: 60 }, (_, i) => (i * 23) % 60);
  const mini = (g, take, x, y, w, h, color) => {
    const all = take.hits.map((n) => n[1]), lo = Math.min(...all) - 1, hi = Math.max(...all) + 1;
    g.fillStyle = color;
    for (const [s, p, l] of take.hits) g.fillRect(x + (s / 64) * w, y + ((hi - p) / (hi - lo)) * (h - 10), Math.max(5, (l / 64) * w - 2), 9);
  };
  const tone = (c) => (c > 0.85 ? C.green : c > 0.65 ? C.amber : C.red);
  const best = Math.round(data.best.critic * 100);
  return {
    frames: Math.round((END * bar + 2.6) * 30), bar,
    audio() {
      const enter = { Kick: 0, Snare: 0, Hat: 0, Rim: 1, Flute: 2, Shaker: 3, Bell: 4, Open: 5, Bass: 6, Tape: 6, Choir: 8 };
      return { bar, parts: Object.entries(enter).map(([n, a]) => ({ src: `papermoon/Drop-${n}`, from: a + 6, at: a, bars: END - a })), rise: [[0.8, 2], [5, 6]], hit: [2, 6], end: { at: END, src: ['Kick', 'Bass', 'Choir', 'Tape'].map((n) => `papermoon/Drop-${n}`) }, seconds: END * bar + 2.6 };
    },
    draw(t, g, f) {
      const b0 = t / bar, b = b0 + 6, k = hitAt(T.Kick, b, 4); // the loop is entered at its seventh bar: the pick starts it
      if (b0 >= END) {
        const s = t - END * bar; endCard(f, s, ['Keep or scrap?']);
        return;
      }
      floor(g, b, k);
      if (b0 < PICK) {
        const go = b0 / PICK, seen = Math.min(60, Math.floor(1 + 60 * (0.25 + 0.75 * go)));
        const dive = inOut(seg(b0, 1.55, 2));
        f.save(); f.translate(W / 2, 1050); f.scale(1 + 0.012 * k + dive * 3.5, 1 + 0.012 * k + dive * 3.5); f.translate(-W / 2, -1050);
        for (let i = 0; i < 60; i++) {
          const rank = order.indexOf(i), take = wall[(i * 7 + (rank > seen - 8 ? Math.floor(b0 * 16) : 0)) % 60], c = i % 5, r = Math.floor(i / 5), x = 60 + c * 196, y = 500 + r * 94;
          if (rank >= seen) continue;
          f.fillStyle = C.panel; f.beginPath(); f.roundRect(x, y, 180, 82, 10); f.fill();
          mini(f, take, x + 10, y + 12, 160, 60, tone(take.critic));
        }
        f.restore();
        const count = Math.round(data.tried * out(seg(b0, 0, 1.7)) / 10) * 10;
        f.fillStyle = C.bg; f.fillRect(0, 0, W, 470);
        say(f, ['The machine wrote'], 60, 240, 82);
        font(f, 170); f.fillStyle = C.amber; f.fillText(count.toLocaleString('en-US'), 60, 400);
        const wide = f.measureText('11,180').width; font(f, 60); f.fillStyle = C.ink; f.fillText('takes', 90 + wide, 400);
        return;
      }
      const d = b0 - PICK, two = Math.floor(d / 2), e = d / 2 - two;
      const z = lerp(1.12, 1, out(seg(d % 2, 0, 0.25))) + 0.035 * e + 0.015 * k;
      f.save(); f.translate(W / 2, 1040); f.scale(z, z); f.translate(-W / 2, -1040);
      const box = { x: 60, y: 520, w: 960, h: 1060 }, from = Math.floor(b / 2) * 2 % 8;
      const hue = { Flute: C.amber, Bell: C.purple, Tape: C.blue, Choir: C.teal, Bass: C.green };
      const tint = (_, tr) => hue[tr.name];
      if (two === 0) roll(f, [T.Flute], b, box, { from, bars: 2, tint });
      else if (two === 1) roll(f, [T.Flute, T.Bell], b, box, { from, bars: 2, tint });
      else if (two === 2) { roll(f, [T.Flute, T.Bell], b, { ...box, h: 500 }, { from, bars: 2, tint }); roll(f, [T.Tape, T.Bass], b, { ...box, y: 1060, h: 520 }, { from, bars: 2, tint }); }
      else roll(f, [T.Flute, T.Bell, T.Tape, T.Bass, T.Choir], b, box, { from: Math.floor(b) % 8, bars: 1, tint });
      f.restore(); f.globalAlpha = 1;
      const w = [['The critic', `kept this: ${best}`], ['Lead calls,', 'bells answer.'], ['Chords push,', 'bass walks.'], ['Keep it', 'or scrap it?']][two];
      say(f, w, 60, 300, 112, { t: seg(d % 2, 0, 0.22), marks: { [best]: C.green, Lead: C.amber, bells: C.purple, Chords: C.blue, bass: C.green, Keep: C.green, scrap: C.red } });
    },
  };
}
