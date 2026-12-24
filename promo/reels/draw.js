// "I drew this bass": the pad under a finger, the same bass line after every stroke, then the whole track.
import { C, W, H, seg, lerp, out, inOut, clamp, say, loadBeat, roll, floor, endCard, hitAt, sound, hash, font, load } from './kit.js';
import { synthPanel } from './panel.js';
import { decodeWave } from '../../src/engine/drawn.ts';
import { waveFrames } from '../../src/synthpanel.ts';
import { synthSpec } from '../../src/engine/synth.ts';

export const HALVES = 12; // the patch is taken every half bar, for six bars
export default async function ({ dry }) {
  const beat = await loadBeat('undertow');
  const { bar } = beat;
  const full = beat.project.tracks.find((t) => t.name === 'Bass').patch;
  const plain = { ...full, unison: 1, fold: 0, fm: 0, osc2: 0, lmix: 0, age: 0, drive: 0.1, sub: 0.35, base: 1700, Q: 1, octaves: 2 };
  delete plain.drawn;
  plain.osc = 'sine';
  const stems = dry ? [] : await Promise.all(Array.from({ length: HALVES }, async (_, n) => await load(`/promo/out/stems/undertow/draw-${n}.s16`, bar)));
  let b = 0;
  const heard = () => (dry ? new Float32Array(2048) : stems[Math.min(HALVES - 1, Math.floor(b * 2))].wave(b, 2048));
  beat.project.tracks.find((t) => t.name === 'Bass').color = 1;
  const panel = synthPanel(beat.project, 'Bass', heard);
  panel.set(plain);
  const goal = decodeWave(full.drawn);
  // the first stroke is a rough one: steps and a spike
  const rough = (x) => (x < 0.18 ? 0.85 : x < 0.34 ? -0.2 : x < 0.52 ? 0.55 : x < 0.6 ? -0.95 : x < 0.8 ? -0.15 : -0.7);
  const v = (y) => (1 - y / 1.1) / 2 * 0.78; // level -> place on the canvas (the scope lane is below)
  const list = Object.fromEntries(beat.list.map((t) => [t.name, t]));
  const kick = (x) => hitAt(list.Kick, x, 4);
  const once = {};
  const at = (when, key, f) => { if (b >= when && !once[key]) { once[key] = 1; f(); } };
  const END = 10;
  return {
    frames: Math.round((END * bar + 2.6) * 30), bar, panel,
    audio() {
      const parts = Array.from({ length: HALVES }, (_, n) => ({ src: `undertow/draw-${n}`, from: n / 2, at: n / 2, bars: 0.5, gain: 1.35 }));
      const enter = { Kick: 0, Hat: 1, Perc: 2, Clap: 3, Open: 4, Ride: 5, Sequence: 5 };
      for (const [n, a] of Object.entries(enter)) parts.push({ src: `undertow/Drop-${n}`, from: a, at: a, bars: END - a, gain: n === 'Kick' ? 0.85 : 1 });
      for (const n of ['Bass', 'Pad', 'Lead', 'Bell']) parts.push({ src: `undertow/Drop-${n}`, from: 6, at: 6, bars: END - 6 });
      return { bar, parts, rise: [[4.5, 6]], hit: 6, end: { at: END, src: ['Kick', 'Bass', 'Pad'].map((n) => `undertow/Drop-${n}`) }, seconds: END * bar + 2.6 };
    },
    draw(t, g, f) {
      b = t / bar;
      const k = kick(b);
      if (b >= END) { panel.hide(); endCard(f, t - END * bar, ['Draw yours.']); return; }
      floor(g, b, k);
      if (b < 6) {
        const punch = 1 + 0.012 * k;
        const zoom = b < 2.5 ? lerp(2.72, 2.55, inOut(seg(b, 1.6, 2.4))) : b < 4.5 ? 2.55 : lerp(2.55, 2.42, inOut(seg(b, 4.4, 4.7)));
        const top = b < 4.5 ? lerp(640, 600, seg(b, 1.6, 2.4)) : lerp(600, -30, inOut(seg(b, 4.4, 4.75)));
        const s = zoom * punch;
        panel.show(W / 2 - 200 * s, top - 40, s, { clip: b < 1.6 ? 'inset(46px 0 calc(100% - 300px) 0)' : b < 2.4 ? `inset(${lerp(46, 0, seg(b, 1.6, 1.9))}px 0 calc(100% - ${lerp(300, 520, seg(b, 1.6, 2.4))}px) 0)` : b < 4.4 ? 'inset(0 0 calc(100% - 408px) 0)' : '' });
        // --- the finger
        if (b < 1) { const x = seg(b, 0.04, 0.96); panel.finger('canvas', clamp(x, 0.005, 0.99), v(rough(x)), b < 0.97); }
        else if (b < 2) { const x = seg(b, 1.08, 1.9); const p = goal[Math.min(63, Math.floor(x * 64))]; panel.finger('canvas', clamp(x, 0.005, 0.99), v(p), b >= 1.08 && b < 1.92); }
        else if (b < 3) {
          at(2.05, 'bars', () => panel.click('.modes button', 'Harmonics'));
          const x = seg(b, 2.25, 2.9); // over the bars: a comb of hills
          panel.finger('canvas', lerp(0.2, 0.92, x), lerp(0.16, 0.5, x) + 0.14 * Math.sin(x * 19), b >= 2.25 && b < 2.92);
        } else if (b < 4.4) {
          at(3.02, 'shape', () => panel.click('.modes button', 'Shape'));
          at(3.7, 'fm', () => { panel.finger('canvas', 0.5, 0.4, false); panel.click('.foot button', 'FM × FM ratio'); });
          if (b < 3.65) { const x = inOut(seg(b, 3.2, 3.6)); panel.finger('canvas', lerp(0.08, 0.36, x), lerp(0.74, 0.34, x), b >= 3.15 && b < 3.62); }
          else { const x = inOut(seg(b, 3.85, 4.3)); panel.finger('canvas', lerp(0.05, 0.24, x), 0.612, b >= 3.8 && b < 4.32); }
        } else {
          panel.rest();
          at(4.5, 'draw', () => panel.click('.modes button', 'Draw'));
          at(4.55, 'o2', () => panel.click('.jump button', 'Oscillator 2'));
          at(5.02, 'lay', () => panel.click('.jump button', 'Sample layer'));
          at(5.5, 'osc', () => panel.click('.jump button', 'Filter'));
          const c = { ...panel.patch() };
          c.osc2 = 0.3 * out(seg(b, 4.6, 4.95)); c.semi = 12; c.wave2 = 9;
          c.layer = 5; c.lmix = 0.45 * out(seg(b, 5.05, 5.4)); c.unison = b > 5.05 ? 2 : 1;
          c.Q = lerp(1, 2.4, seg(b, 5.5, 5.9)); c.base = Math.round(lerp(1700, 520, seg(b, 5.5, 5.9))); c.octaves = Math.round(lerp(2, 3, seg(b, 5.5, 5.9)) * 10) / 10; c.drive = 0.4; c.age = 0.2;
          panel.set(c);
        }
        // --- the words
        const T = (from, to, lines, marks) => { if (b >= from && b < to) say(f, lines, 70, lines.length > 1 ? 330 : 440, 118, { t: from ? seg(b, from, from + 0.25) : 1, away: seg(b, to - 0.12, to), marks }); };
        T(0, 1, ['I don\'t pick', 'my bass.'], {});
        T(1, 2, ['I draw it.'], { draw: C.amber });
        T(2, 3, ['Pull the', 'harmonics.'], { 'harmonics.': C.blue });
        T(3, 3.7, ['Fold it.'], { Fold: C.amber });
        T(3.7, 4.45, ['Bend it', 'with FM.'], { 'FM.': C.purple });
        if (b >= 4.6) { f.fillStyle = C.bg; f.fillRect(0, 1500, W, 420); say(f, [b < 5 ? '+ second osc' : b < 5.5 ? '+ a knock' : '+ filter bite'], 70, 1660, 104, { t: seg(b, b < 5 ? 4.62 : b < 5.5 ? 5 : 5.5, b < 5 ? 4.85 : b < 5.5 ? 5.22 : 5.72), color: C.amber }); }
        return;
      }
      panel.hide();
      // --- the whole track: a cut every bar, a push on every kick
      const d = b - 6, cut = Math.floor(d), z = 1 + 0.03 * k + 0.05 * (d - cut);
      f.save(); f.translate(W / 2, 900); f.scale(z, z); f.rotate((cut % 2 ? 1 : -1) * 0.012 * (1 - (d - cut))); f.translate(-W / 2, -900);
      if (cut === 0) { // the wave through one note, as big as the screen
        const fr = waveFrames(synthSpec(full));
        const N = 26;
        for (let i = 0; i < N; i++) {
          const back = N - 1 - i, u = (i / (N - 1)) * (fr.length - 1), a = fr[Math.floor(u)], c = fr[Math.min(fr.length - 1, Math.ceil(u))], m = u % 1;
          const live = list.Bass.at(b - back * 0.018);
          f.strokeStyle = i === N - 1 ? C.amber : C.ink; f.globalAlpha = i === N - 1 ? 1 : 0.12 + 0.6 * (i / N) ** 2; f.lineWidth = i === N - 1 ? 9 : 3;
          f.beginPath();
          const x0 = 60 + back * 9, w = W - 120 - back * 18, y0 = 1330 - back * 27;
          for (let j = 0; j < a.length; j++) f.lineTo(x0 + (j / (a.length - 1)) * w, y0 - lerp(a[j], c[j], m) * (70 + 150 * live));
          f.stroke();
        }
      } else if (cut === 1) roll(f, [list.Bass], b, { x: 70, y: 560, w: 940, h: 760 }, { from: 6 % 8, bars: 2, tint: () => C.amber });
      else if (cut === 2) { // every track, its own strip
        beat.list.forEach((tr, i) => {
          const y = 520 + i * 80, e = tr.at(b);
          f.fillStyle = tr.color; f.globalAlpha = 0.25 + 0.75 * hitAt(tr, b, 4);
          for (let s = 0; s < 16; s++) { const on = tr.hits.find((h) => h.s === Math.floor(b) % 8 * 16 + s); f.globalAlpha = on ? (Math.floor(b * 16) % 16 === s ? 1 : 0.65) : 0.1; f.beginPath(); f.roundRect(230 + s * 49, y - (Math.floor(b * 16) % 16 === s && on ? 6 : 0), 42, 58, 8); f.fill(); }
          f.globalAlpha = 1; f.fillStyle = e > 0.35 ? C.ink : C.soft; font(f, 34); f.fillText(tr.name.slice(0, 8), 70, y + 42);
        });
      } else roll(f, [list.Bass, list.Pad, list.Sequence, list.Lead, list.Bell], b, { x: 40, y: 520, w: 1000, h: 860 }, { from: 0, bars: 2 });
      f.restore(); f.globalAlpha = 1;
      say(f, [['Now it plays.'], ['Same bass.'], ['Eleven tracks.'], ['One tab.']][cut], 70, 420, 118, { t: seg(d - cut, 0, 0.22), marks: { 'bass.': C.amber, 'tab.': C.amber } });
    },
  };
}
