// "One synth. Eight layers.": the Signal lead of Glass Teeth put together one method at a time, a bar each.
import { C, CLIP, W, H, seg, lerp, out, inOut, clamp, say, loadBeat, load, roll, floor, endCard, hitAt, font } from './kit.js';
import { waveFrames } from '../../src/synthpanel.ts';
import { synthSpec } from '../../src/engine/synth.ts';

const NAMES = ['one wave', 'unison', '2nd oscillator', 'ring mod', 'FM', 'wavetable', 'moving filter', 'ensemble'];
const HUE = ['#f2f2f2', C.blue, C.teal, C.green, C.amber, C.orange, C.purple, C.pink];
// every method takes some level away; the reel gives it back, so that the sound grows (dB, from the stems above 250 Hz)
const LIFT = [1, 2, 2.5, 5.5, 6, 8, 3.5, 4];
const BUILD = 8, END = 11;
export function patches(full) {
  const steps = [{}, { unison: full.unison, detune: full.detune, width: full.width }, { osc2: full.osc2 }, { ring: full.ring }, { fm: full.fm }, { morph: full.morph, scan: full.scan }, { Q: full.Q, octaves: full.octaves, lcut: full.lcut, drive: full.drive }, { chorus: full.chorus, lpitch: full.lpitch }];
  let now = { ...full, unison: 1, osc2: 0, ring: 0, fm: 0, morph: 0, scan: 0, Q: 0.7, octaves: 0.6, lcut: 0, drive: 0, chorus: 0, lpitch: 0 };
  return steps.map((s) => (now = { ...now, ...s }));
}
export default async function ({ dry }) {
  const beat = await loadBeat('glassteeth');
  const { bar } = beat;
  const list = patches(beat.project.tracks.find((t) => t.name === 'Signal').patch);
  const frames = list.map((p) => waveFrames(synthSpec(p), 9));
  const stems = dry ? [] : await Promise.all(list.map((_, n) => load(`/promo/out/stems/glassteeth/layer-${n}.s16`, bar)));
  const T = beat.tracks;
  const ribbon = (g, fr, x0, y0, w, amp, color, front, n = 5, dy = 17, dx = 7) => {
    for (let i = 0; i < n; i++) {
      const back = n - 1 - i, a = fr[Math.round((i / (n - 1)) * (fr.length - 1))];
      g.strokeStyle = color; g.globalAlpha = i === n - 1 ? front : front * (0.15 + 0.4 * (i / n)); g.lineWidth = i === n - 1 ? 7 : 3; g.lineJoin = 'round';
      g.beginPath();
      for (let j = 0; j < a.length; j++) g.lineTo(x0 + back * dx + (j / (a.length - 1)) * (w - 2 * back * dx), y0 - back * dy - a[j] * amp);
      g.stroke();
    }
    g.globalAlpha = 1;
  };
  return {
    frames: Math.round((END * bar + 2.6) * 30), bar, tag: 'layer', track: 'Signal', patches: list,
    audio() {
      const parts = list.map((_, n) => ({ src: `glassteeth/layer-${n}`, from: n, at: n, bars: 1, gain: 10 ** (LIFT[n] / 20) }));
      const enter = { Kick: 0, Hat: 1, Conga: 2, Snare: 3, Reese: 4, Ride: 6, Sequence: 8, Bowed: 8, Bell: 8, Signal: 8 };
      for (const [n, a] of Object.entries(enter)) parts.push({ src: `glassteeth/Drop-${n}`, from: a, at: a, bars: END - a, gain: n === 'Signal' ? 1.4 : 1 });
      return { bar, parts, rise: [[6.5, 8]], hit: 8, end: { at: END, src: ['Kick', 'Reese', 'Bowed', 'Signal'].map((n) => `glassteeth/Drop-${n}`) }, seconds: END * bar + 2.6 };
    },
    draw(t, g, f) {
      const b = t / bar, k = hitAt(T.Kick, b, 4);
      if (b >= END) return endCard(f, t - END * bar, ['Which layer', 'did it for you?'], { size: 92 });
      floor(g, b, k);
      if (b < BUILD) {
        const n = Math.floor(b), d = b - n, live = stems[n]?.at(b) ?? 0.5;
        // the stack stands on the floor and grows; every bar the camera steps back a little
        const push = lerp(1.09, 1, out(seg(d, 0, 0.35))) * (1 + 0.012 * k);
        f.save(); f.translate(W / 2, 1050); f.scale(push, push); f.translate(-W / 2, -1050);
        const rows = n + (n ? out(seg(d, 0, 0.3)) : 1), gap = Math.min(330, 1040 / rows), base = 1010 + (rows - 1) * gap * 0.5 + 40;
        for (let i = 0; i <= n; i++) {
          const born = i === n && n ? out(seg(d, 0, 0.3)) : 1;
          ribbon(f, frames[i], 50, base - i * gap, W - 100, gap * (i === n ? 0.62 : 0.42) * (0.3 + 0.9 * Math.sqrt(live)) * born, HUE[i], i === n ? 1 : 0.6);
        }
        f.restore();
        const p = out(seg(d, 0, 0.14));
        font(f, 330); f.fillStyle = HUE[n]; f.save(); f.beginPath(); f.rect(0, 150, W, 270); f.clip();
        f.fillText(String(n + 1), 60, 400 + (n ? (1 - p) * 280 : 0)); f.restore();
        if (n === 0 || new URLSearchParams(location.search).has('cover')) say(f, ['One synth.', '8 layers.'], 300, 250, 108, { marks: { '8': C.amber, 'layers.': C.amber } });
        else { say(f, ['+', NAMES[n]], 300, 250, Math.min(108, 700 / (NAMES[n].length * 0.56)), { t: seg(d, 0, 0.2), color: C.ink }); }
        return;
      }
      const d = b - BUILD, cut = Math.floor(d * 2), e = d * 2 - cut, z = 1.0 + 0.05 * e + 0.025 * k;
      f.save(); f.translate(W / 2, 980); f.scale(z, z); f.translate(-W / 2, -980);
      const live = T.Signal.at(b);
      if (cut === 0 || cut === 5) for (let i = 0; i < 8; i++) ribbon(f, frames[7], 40, 1500 - i * 122, W - 80, 40 + 110 * T[['Kick', 'Reese', 'Snare', 'Bowed', 'Sequence', 'Hat', 'Bell', 'Signal'][i]].at(b), HUE[i], 1, 4, 14);
      else if (cut === 1 || cut === 4) roll(f, cut === 1 ? [T.Signal, T.Bell] : [T.Reese, T.Sequence], b, { x: 60, y: 560, w: 960, h: 960 }, { from: Math.floor(b) % 8, bars: 1, tint: (_, t) => ({ Signal: C.amber, Bell: C.purple, Reese: C.pink, Sequence: C.teal })[t.name] });
      else if (cut === 2) for (let i = 0; i < 24; i++) ribbon(f, frames[7], -500, 400 + i * 55, W + 1000, 60 + 160 * live, HUE[i % 8], 0.9, 2, 8, 0);
      else beat.list.forEach((tr, i) => { const y = 560 + i * 98; f.fillStyle = tr.color; for (let s = 0; s < 16; s++) { const on = tr.hits.some((h) => h.s === (Math.floor(b) % 8) * 16 + s), now = Math.floor(b * 16) % 16 === s; f.globalAlpha = on ? (now ? 1 : 0.6) : 0.1; f.beginPath(); f.roundRect(60 + s * 60, y - (now && on ? 8 : 0), 52, 74, 9); f.fill(); } f.globalAlpha = 1; });
      f.restore(); f.globalAlpha = 1;
      const words = [['Now drop it.'], ['Synth calls,', 'bells answer.'], null, ['Ten tracks.'], ['Bass bites,', 'sequence runs.'], ['One tab.']][cut];
      if (words) say(f, words, 60, words.length > 1 ? 330 : 430, 112, { t: seg(e, 0, 0.35), marks: { 'drop': C.amber, 'Synth': C.amber, 'bells': C.purple, 'Bass': C.pink, 'sequence': C.teal, 'tab.': C.amber } });
    },
  };
}
