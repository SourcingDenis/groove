import type { BassCfg, BellCfg, ChordCfg, LeadCfg } from '../presets';
import { mulberry32 } from '../lab/genome';

/**
 * Struck and plucked sounds, computed sample by sample like the drums: a bell is a body with its own set of
 * partials, a string is a burst of noise going round a loop. Both only ring and fade, so a note is a short buffer,
 * made once every few semitones and played a little faster or slower in between. Pure maths, tested in Node.
 */
export type ToneCfg = BellCfg | ChordCfg | LeadCfg | BassCfg;

/** Is this patch one of them? */
export function isTone(c: { kind: string }): boolean {
  const x = c as { model?: number; string?: number };
  return c.kind === 'bell' ? (x.model ?? 0) >= 0.5 : (c.kind === 'chord' || c.kind === 'lead' || c.kind === 'bass') && (x.string ?? 0) >= 0.5;
}

/** Semitones between two computed notes, and how many strengths of a hit there are. */
export const ROOT_STEP = 3;
export const TONE_LAYERS = 2;
export const rootOf = (midi: number) => Math.round(midi / ROOT_STEP) * ROOT_STEP;
export const toneLayer = (vel: number) => Math.min(TONE_LAYERS - 1, Math.max(0, Math.round(vel * (TONE_LAYERS - 1))));

const TAU = 2 * Math.PI;
/** -60 dB */
const T60 = 6.9;
/** no tone rings longer than this, in seconds */
export const MAX_TONE = 4;

/** What bodies ring with: each partial's pitch against the note, level, and how long it lasts against the first. */
const BODIES: [ratio: number, level: number, life: number][][] = [
  // a cast bell: the hum below, a minor third, and a strike note that is not the loudest
  [[0.5, 0.35, 1.3], [1, 1, 1], [1.183, 0.5, 0.8], [1.506, 0.3, 0.6], [2, 0.55, 0.5], [2.514, 0.22, 0.35], [2.662, 0.2, 0.3], [3.011, 0.25, 0.25], [4.166, 0.16, 0.16], [5.433, 0.1, 0.1]],
  // a wooden bar over a tube: almost only the note, and a double octave that is gone at once
  [[1, 1, 1], [3.984, 0.32, 0.22], [9.92, 0.12, 0.07], [18.6, 0.05, 0.03]],
  // a glass: high, clear and close together
  [[1, 1, 1], [2.32, 0.5, 0.75], [4.25, 0.32, 0.5], [6.63, 0.2, 0.32], [9.38, 0.12, 0.2], [12.2, 0.06, 0.12]],
  // a metal tongue held at one end
  [[1, 1, 1], [2, 0.12, 0.7], [5.95, 0.28, 0.18], [6.27, 0.1, 0.14], [16.6, 0.08, 0.05]],
];

function finish(sides: Float32Array[], sr: number, gain: number) {
  let peak = 1e-6;
  const n = sides[0].length;
  const tail = Math.min(n, Math.round(0.03 * sr));
  for (const x of sides) for (let i = 0; i < n; i++) {
    x[i] *= Math.min(1, (n - 1 - i) / tail);
    peak = Math.max(peak, Math.abs(x[i]));
  }
  for (const x of sides) for (let i = 0; i < n; i++) x[i] *= gain / peak;
}

/** One struck note, two sides. `stretch` is the decay macro. */
function modal(c: BellCfg, midi: number, layer: number, stretch: number, sr: number): Float32Array<ArrayBuffer>[] {
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const vel = layer / (TONE_LAYERS - 1);
  // high notes ring shorter on every real instrument
  const ring = Math.min(MAX_TONE, c.decay * stretch * 1.8 * Math.pow(2, (72 - midi) / 30));
  const body = BODIES[Math.min(BODIES.length - 1, Math.max(0, Math.round(c.material ?? 0)))];
  const longest = Math.max(...body.map((b) => b[2]));
  const n = Math.ceil(Math.min(MAX_TONE, ring * longest) * sr);
  const sides = [new Float32Array(n), new Float32Array(n)];
  const bright = c.bright ?? 0.5;
  const shimmer = c.shimmer ?? 0.4;
  const rnd = mulberry32(midi * 31 + layer);
  body.forEach(([ratio, level, life], k) => {
    const f = f0 * ratio;
    if (f > sr * 0.42) return;
    // a harder hit and a harder mallet wake the upper partials
    const a = level * Math.pow(0.25 + 0.75 * bright + (vel - 0.7) * 0.5, k * 0.45);
    const fall = Math.exp(-T60 / (sr * ring * life));
    sides.forEach((out, ch) => {
      // no casting is perfectly round: each partial is a pair, a hair apart, and it beats differently on each side
      const w = (TAU * f * (1 + (ch ? 1 : -1) * shimmer * 0.0009 * (1 + (k % 3)))) / sr;
      const phase = rnd() * 0.6 * shimmer;
      // a rotating pair of numbers instead of a sine per sample
      let re = Math.sin(phase) * a, im = Math.cos(phase) * a;
      const cr = Math.cos(w) * fall, ci = Math.sin(w) * fall;
      for (let i = 0; i < n; i++) {
        out[i] += re;
        const x = re * cr + im * ci;
        im = im * cr - re * ci;
        re = x;
      }
    });
  });
  // the mallet
  const knock = (c.strike ?? 0.3) * (0.3 + 0.7 * vel);
  let low = 0;
  const k = 1 - Math.exp((-TAU * (900 + 5000 * bright)) / sr);
  const len = Math.min(n, Math.round(0.02 * sr));
  for (let i = 0; i < len; i++) {
    low += k * (rnd() * 2 - 1 - low);
    const v = low * knock * 1.4 * Math.exp(-i / (0.003 * sr));
    sides[0][i] += v;
    sides[1][i] += v;
  }
  for (const x of sides) for (let i = 0; i < Math.min(n, 0.001 * sr); i++) x[i] *= i / (0.001 * sr);
  finish(sides, sr, 1);
  return sides;
}

/** One plucked note. The filter of the patch says how bright the pluck is, its decay how long the string rings. */
function plucked(c: ChordCfg | LeadCfg | BassCfg, midi: number, layer: number, stretch: number, sr: number): Float32Array<ArrayBuffer>[] {
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const vel = layer / (TONE_LAYERS - 1);
  const decay = c.kind === 'lead' ? c.release * 2 : c.decay;
  const ring = Math.min(MAX_TONE, decay * stretch * (c.kind === 'chord' ? 3.4 : 2.4) * Math.pow(2, (60 - midi) / 36));
  const n = Math.ceil(ring * sr);
  const open = Math.min(sr * 0.4, (c.base ?? 900) * Math.pow(2, (c.octaves ?? 2) * (0.35 + 0.65 * vel)));
  // the loop: a delay, a gentle low-pass that eats the top on every round, and an all-pass for the exact pitch
  const damp = Math.min(0.5, 0.06 + 0.3 * Math.pow(600 / Math.max(600, open), 0.6));
  const period = sr / f0 - damp; // the low-pass itself takes `damp` of a sample
  const size = Math.max(2, Math.floor(period - 0.2));
  const frac = period - size;
  const ap = (1 - frac) / (1 + frac);
  const keep = Math.exp(-T60 / (f0 * ring));
  const copies = (c.width ?? 0) > 0 ? 2 : 1;
  const at = c.kind === 'bass' ? 0.12 : 0.18; // where along the string it is plucked
  const sides = Array.from({ length: copies }, (_, ch) => {
    const out = new Float32Array(n);
    const rnd = mulberry32(midi * 57 + layer * 5 + ch * 1009 + 3);
    const line = new Float32Array(size);
    const k = 1 - Math.exp((-TAU * open) / sr);
    let a = 0, b = 0, mean = 0;
    for (let i = 0; i < size; i++) {
      a += k * (rnd() * 2 - 1 - a);
      b += k * (a - b);
      line[i] = b;
      mean += b / size;
    }
    // a pluck at one spot leaves out the partials that stand still there
    const back = Math.max(1, Math.round(size * at));
    const src = line.map((v, i) => v - mean - (line[(i - back + size) % size] - mean));
    let pos = 0, prev = 0, xa = 0, ya = 0;
    for (let i = 0; i < n; i++) {
      const x = src[pos];
      out[i] = x;
      const soft = (1 - damp) * x + damp * prev;
      prev = x;
      ya = ap * soft + xa - ap * ya;
      xa = soft;
      src[pos] = ya * keep;
      pos = (pos + 1) % size;
    }
    // the box behind the string
    const w = (TAU * 190) / sr, al = Math.sin(w) / 3;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) {
      const x = out[i];
      const y = (al * x - al * x2 + 2 * Math.cos(w) * y1 - (1 - al) * y2) / (1 + al);
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      out[i] = (x + 0.9 * y) * Math.min(1, i / (0.0008 * sr));
    }
    return out;
  });
  if (copies === 2) {
    const w = 0.5 * Math.min(1, c.width ?? 0);
    for (let i = 0; i < n; i++) {
      const [l, r] = [sides[0][i], sides[1][i]];
      sides[0][i] = l + r * (1 - w);
      sides[1][i] = r + l * (1 - w);
    }
  }
  finish(sides, sr, 1);
  return sides;
}

export const renderTone = (c: ToneCfg, midi: number, layer: number, stretch: number, sr: number) =>
  (c.kind === 'bell' ? modal(c, midi, layer, stretch, sr) : plucked(c, midi, layer, stretch, sr));
