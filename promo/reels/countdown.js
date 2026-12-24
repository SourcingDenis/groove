// "First beat of 2027": five bars of countdown, a layer with every number, then the year.
import { C, W, H, seg, lerp, out, clamp, say, loadBeat, roll, floor, endCard, hitAt, hash } from './kit.js';

const DIGIT = { 0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111', 3: '11111000100010000010000011000101110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110', 7: '11111000010001000100010000100001000' };
const ADD = [['Kick', 'Hat', 'Bass'], ['Clap', 'Shaker'], ['Conga', 'Open'], ['Pad', 'Brass'], ['Bell']];
const SAY = ['kick + bass', '+ clap', '+ congas', '+ chords', '+ bells'];
const HUE = [C.blue, C.teal, C.green, C.orange, C.purple];
const DROP = 5, END = 9;
export default async function () {
  const beat = await loadBeat('firstlight');
  const { bar, tracks: T } = beat;
  const hue = (n) => HUE[Math.max(0, ADD.findIndex((a) => a.includes(n)))];
  /** one digit out of step pads; every pad belongs to a track and jumps with it */
  const digit = (g, d, x, y, cell, b, names, born = 1, key = 0) => {
    for (let i = 0; i < 35; i++) {
      const on = DIGIT[d][i] === '1', cx = x + (i % 5) * cell, cy = y + Math.floor(i / 5) * cell;
      const name = names[Math.floor(hash(i + key * 37) * names.length)], h = hitAt(T[name], b, 3), k = out(clamp(born * 2.2 - hash(i * 3 + key) * 1.2));
      const s = cell * (on ? 0.82 + 0.1 * h : 0.82) * (on ? k : 1);
      g.fillStyle = on ? (h > 0.75 ? '#fff' : hue(name)) : C.line; g.globalAlpha = on ? 0.62 + 0.38 * h : 0.22;
      g.beginPath(); g.roundRect(cx + (cell - s) / 2, cy + (cell - s) / 2, s, s, cell * 0.14); g.fill();
    }
    g.globalAlpha = 1;
  };
  const sparks = (g, b) => { // a firework on every note of the hook and the bells
    for (const [name, col] of [['Hook', C.amber], ['Bell', C.purple], ['Brass', C.orange]]) for (const h of T[name].hits) {
      const age = ((b % 8) * 16 - h.s) / 16; if (age < 0 || age > 0.75 || b < DROP) continue;
      const cx = 140 + hash(h.s + name.length) * 800, cy = 420 + hash(h.s * 7 + name.length) * 1000, n = 26;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + h.s, r = (150 + 190 * hash(i + h.s)) * out(age / 0.75), s = 16 * (1 - age / 0.75); g.fillStyle = i % 5 ? col : '#fff'; g.save(); g.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r + 90 * age * age); g.rotate(a); g.beginPath(); g.roundRect(-s, -s / 2.4, s * 2, s / 1.2, 4); g.fill(); g.restore(); }
    }
  };
  return {
    frames: Math.round((END * bar + 2.6) * 30), bar,
    audio() {
      const parts = ADD.flatMap((a, n) => a.map((x) => ({ src: `firstlight/Drop-${x}`, from: n + 3, at: n, bars: END - n })));
      parts.push({ src: 'firstlight/Drop-Hook', from: 0, at: DROP, bars: END - DROP });
      return { bar, parts, rise: [[3.5, 5]], hit: 5, end: { at: END, src: ['Kick', 'Bass', 'Pad', 'Bell'].map((n) => `firstlight/Drop-${n}`) }, seconds: END * bar + 2.6 };
    },
    draw(t, g, f) {
      const b0 = t / bar, b = b0 + 3, k = hitAt(T.Kick, b, 4); // the loop is entered at its fourth bar, so that the drop falls on its first
      if (b0 >= END) return endCard(f, t - END * bar, ['Make the first', 'beat of 2027.'], { size: 100 });
      floor(g, b, k);
      if (b0 < DROP) {
        const n = Math.floor(b0), d = b0 - n, names = ADD.slice(0, n + 1).flat();
        const last = n === 4 ? seg(d, 0.5, 1) : 0, z = (n ? lerp(1.25, 1, out(seg(d, 0, 0.25))) : 1) * (1 + 0.02 * k) * (1 + last ** 3 * 1.6);
        f.save(); f.translate(W / 2, 1010); f.scale(z, z); f.rotate(last ** 2 * 0.05); f.translate(-W / 2, -1010);
        digit(f, 5 - n, 140, 460, 160, b, names, n ? seg(d, 0, 0.3) : 1, n);
        f.restore();
        if (n === 0) say(f, ['First beat', 'of 2027 in'], 140, 250, 112, { marks: { 2027: C.amber } });
        else say(f, [SAY[n]], 140, 370, 112, { t: seg(d, 0, 0.2), away: n === 4 ? seg(d, 0.5, 0.62) : 0, color: HUE[n] });
        if (n === 4 && d > 0.94) { f.fillStyle = C.amber; f.fillRect(0, 0, W, H); }
        return;
      }
      const d = b0 - DROP, cut = Math.floor(d), e = d - cut, names = Object.keys(T);
      const z = lerp(1.12, 1, out(seg(e, 0, 0.2))) + 0.04 * e + 0.025 * k;
      f.save(); f.translate(W / 2, 960); f.scale(z, z); f.translate(-W / 2, -960);
      if (cut === 0 || cut === 3) {
        const c = 84; [2, 0, 2, 7].forEach((x, i) => digit(f, x, 95 + (i % 2) * 470, 330 + Math.floor(i / 2) * 640, c, b, names, cut ? 1 : 0.4 + seg(e, 0, 0.12), i + 9));
        sparks(f, b);
      } else if (cut === 1) roll(f, [T.Hook, T.Brass, T.Bell], b, { x: 60, y: 520, w: 960, h: 1060 }, { from: Math.floor(b) % 8, bars: 1, tint: (_, t) => (t.name === 'Hook' ? C.amber : hue(t.name)) });
      else { // rings of steps, one for each track, turning with the bar
        beat.list.forEach((tr, i) => { const r = 130 + i * 42; for (let s = 0; s < 16; s++) { const on = tr.hits.some((h) => h.s === (Math.floor(b) % 8) * 16 + s), now = Math.floor(b * 16) % 16 === s, a = (s / 16) * Math.PI * 2 - Math.PI / 2 - e * 0.5; f.strokeStyle = on ? (now ? '#fff' : tr.name === 'Hook' ? C.amber : tr.color) : C.line; f.globalAlpha = on ? 1 : 0.35; f.lineWidth = now && on ? 38 : 28; f.beginPath(); f.arc(W / 2, 1010, r, a + 0.03 + 6 / r, a + Math.PI / 8 - 0.03 - 6 / r); f.stroke(); } });
        f.globalAlpha = 1;
      }
      f.restore();
      if (cut === 1) say(f, ['Hook calls,', 'brass answers.'], 60, 300, 112, { t: seg(e, 0, 0.18), marks: { Hook: C.amber, brass: C.orange } });
      if (cut === 2) say(f, ['Eleven tracks,', 'one tab.'], 60, 270, 112, { t: seg(e, 0, 0.18), marks: { 'tab.': C.amber } });
    },
  };
}
