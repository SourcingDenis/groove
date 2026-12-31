/**
 * The modelled bass, lead and chords as ready buffers: the same patch and the same numbers (synth.ts) as the live voice
 * in instruments.ts, computed sample by sample. For pages that play the app's sounds without its engine. It leaves out
 * what they do not need (`canRender` says which patches it plays in full, but for slow drift). Pure, tested in Node.
 */
import type { BassCfg } from '../presets';
import { acidState, renderAcid } from './acid';
import { cutoffs, envAt, harmonics, synthSpec, travelOf, unisonVoices, type Env, type SynthCfg, type Wave } from './synth';

const TAU = 2 * Math.PI;
const SIZE = 2048;
/** the filter moves every so many samples */
const BLOCK = 32;

const isAcid = (c: SynthCfg): boolean => c.kind === 'bass' && (c.acid ?? 0) >= 0.5;

export function canRender(c: { kind: string }): c is SynthCfg {
  if (c.kind !== 'bass' && c.kind !== 'lead' && c.kind !== 'chord') return false;
  const x = c as SynthCfg;
  if ((x.model ?? 0) < 0.5 || (x.string ?? 0) >= 0.5) return false;
  const s = synthSpec(x);
  return isAcid(x) || !(s.fm || s.pwm || s.fold || s.scan || s.ring || s.lmix || s.chorus || s.lpitch || s.lcut || s.lamp || s.age || s.ftype !== 'lowpass');
}

/** Seconds the sound takes to fall after its note is over, as a time constant. */
export const fadeOf = (c: SynthCfg) => c.release / 5;

/** One turn of a wave with no harmonic above half the rate. */
const tables = new Map<string, Float32Array>();
function table(wave: Wave, f: number, sr: number): Float32Array {
  // half-octave steps, so that notes near each other share one
  const room = 2 ** (Math.floor(Math.log2((sr * 0.45) / f) * 2) / 2);
  const count = Math.max(2, Math.min(512, Math.floor(room) + 1));
  const key = `${wave}|${count}`;
  let t = tables.get(key);
  if (!t) {
    const { real, imag } = harmonics(wave, 0, count);
    t = new Float32Array(SIZE + 1);
    for (let n = 1; n < count; n++) {
      if (!real[n] && !imag[n]) continue;
      const cos = Math.cos((TAU * n) / SIZE), sin = Math.sin((TAU * n) / SIZE);
      for (let i = 0, c = 1, s = 0; i <= SIZE; i++) {
        t[i] += real[n] * c + imag[n] * s;
        [c, s] = [c * cos - s * sin, s * cos + c * sin];
      }
    }
    tables.set(key, t);
  }
  return t;
}

/** A note of `midi` held for `hold` seconds, struck at 0..1. One channel or two. The end of the note is the player's to fade. */
export function renderSynth(c: SynthCfg, midi: number, vel: number, hold: number, sr: number): Float32Array[] {
  const n = Math.round(hold * sr);
  if (isAcid(c)) {
    const b = c as BassCfg;
    const spec = { square: b.osc === 'square', cutoff: b.base, octaves: b.octaves, resonance: Math.min(1.1, b.Q / 11), decay: b.decay, drive: b.drive ?? 0 };
    const { out } = renderAcid(spec, acidState(midi), midi, vel > 0.8 ? 0.6 : 0, n - Math.round(0.04 * sr), n, sr);
    return [out.map((x) => x * 0.85)];
  }
  const s = synthSpec(c);
  const f0 = 440 * 2 ** ((midi - 69) / 12);
  const copies = unisonVoices(s.unison, s.detune, s.width);
  const wide = s.width > 0 && copies.length > 1;
  const sides = Array.from({ length: wide ? 2 : 1 }, () => new Float32Array(n));
  const amp: Env = { from: 0, peak: 1, sustain: s.sustain, attack: s.attack, tau: s.decay / 3 };
  const cut = cutoffs(s, midi, vel, c.kind === 'bass' ? 36 : 60);
  const sweep: Env = { from: cut.low, peak: cut.high, sustain: cut.low + (cut.high - cut.low) * 0.12, attack: Math.min(0.02, s.attack), tau: s.fdecay / 3 };

  // a slow shake that comes in on held notes: the same for every oscillator
  const shake = new Float32Array(Math.ceil(n / BLOCK));
  for (let b = 0; b < shake.length; b++) {
    const t = (b * BLOCK) / sr;
    const cents = s.vibrato * Math.min(1, Math.max(0, (t - 0.18) / 0.42)) * Math.sin(TAU * 5.4 * t);
    shake[b] = 2 ** (cents / 1200);
  }
  const osc = (wave: Wave, phase: number, ratio: number, cents: number, gains: number[], over?: (t: number) => number) => {
    const f = f0 * ratio * 2 ** (cents / 1200);
    const t = table(wave, f, sr);
    const step = (f / sr) * SIZE;
    let at = ((phase * 0.618) % 1) * SIZE;
    for (let b = 0, i = 0; i < n; b++) {
      const by = step * shake[b];
      const level = over ? over((b * BLOCK) / sr) : 1;
      for (const end = Math.min(n, i + BLOCK); i < end; i++) {
        const k = at | 0;
        const x = (t[k] + (t[k + 1] - t[k]) * (at - k)) * level;
        for (let ch = 0; ch < gains.length; ch++) sides[ch][i] += x * gains[ch];
        at += by;
        if (at >= SIZE) at -= SIZE;
      }
    }
  };
  const both = (g: number) => sides.map(() => g);
  const stack = (wave: Wave, over?: (t: number) => number) => copies.forEach((u, i) => {
    const pan = ((u.pan + 1) * Math.PI) / 4;
    const g = u.gain * s.level;
    osc(wave, i + 1, 1, u.cents, wide ? [g * Math.SQRT2 * Math.cos(pan), g * Math.SQRT2 * Math.sin(pan)] : [g], over);
  });
  if (s.morph > 0) {
    // from the other wave to its own
    const way = travelOf(s, vel);
    const far = (t: number) => way.to + (way.from - way.to) * Math.exp(-t / (s.decay / 2));
    stack(s.wave, (t) => 1 - far(t));
    stack(s.table, far);
  } else stack(s.wave);
  if (s.osc2 > 0) osc(s.wave2, 4, 2 ** (s.semi / 12), 3, both(s.osc2 * s.level * 0.85));

  // two low-pass stages, as the live voice has
  for (const x of sides) for (const q of [0.6, s.Q]) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < n;) {
      const w = (TAU * Math.min(envAt(sweep, (i + BLOCK / 2) / sr), sr * 0.45)) / sr;
      const cos = Math.cos(w), alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
      const b1 = (1 - cos) / a0, b0 = b1 / 2, a1 = (-2 * cos) / a0, a2 = (1 - alpha) / a0;
      for (const end = Math.min(n, i + BLOCK); i < end; i++) {
        const v = x[i];
        const y = b0 * (v + x2) + b1 * x1 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = v; y2 = y1; y1 = y;
        x[i] = y;
      }
    }
  }
  if (s.sub > 0) osc('sine', 0, 0.5, 0, both(s.sub * s.level));
  if (s.tine > 0) osc('sine', 0, 7, 0, both(s.tine * s.level * 0.5), (t) => vel * Math.exp(-t / 0.07));

  const pre = 1 + s.drive * 4;
  const back = (0.5 * s.post) / Math.tanh(pre * 0.7);
  const out = Math.round(0.01 * sr);
  for (const x of sides) for (let i = 0; i < n; i++) {
    const v = x[i] * envAt(amp, i / sr) * Math.min(1, (n - 1 - i) / out);
    x[i] = s.drive > 0 ? Math.tanh(Math.max(-1, Math.min(1, v)) * pre * 1.4) * back : v * s.post;
  }
  return sides;
}
