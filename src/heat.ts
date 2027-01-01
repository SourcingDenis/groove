/**
 * Analog saturation. Every character is one transfer curve that never changes: turning Drive pushes the sound further
 * into it, as on the real circuits, so a knob under a finger or a curve in time costs nothing. All curves pass a quiet sound
 * as it is (slope 1 at zero) and level off when it is loud. Pure, so it is tested; the engine puts the tables into a shaper.
 */
export type HeatId = 'tape' | 'console' | 'transistor' | 'triode' | 'pentode' | 'clip';

const TAPE_BIAS = 0.12;
/** round on top, the lower half a little less than the upper: even harmonics from quiet levels on */
const tape = (x: number) => (Math.tanh(x + TAPE_BIAS) - Math.tanh(TAPE_BIAS)) / (1 - Math.tanh(TAPE_BIAS) ** 2);
/** straight for longer, then an even shoulder; `k` is how sharp it is */
const shoulder = (x: number, k: number, top = 1) => x / (1 + Math.abs(x / top) ** k) ** (1 / k);

export interface Heat {
  id: HeatId;
  curve: (x: number) => number;
  /** what the box does to the tone at full Drive: [Hz, dB] of a low shelf, a bell and a high shelf */
  low: [number, number];
  mid: [number, number];
  high: [number, number];
}

/** in the order of the device's choice */
export const HEATS: Heat[] = [
  { id: 'tape', curve: tape, low: [110, 2], mid: [900, 0], high: [9000, -3] },
  { id: 'console', curve: (x) => shoulder(x, 2.5), low: [90, 1], mid: [3200, 1.5], high: [12000, 1] },
  // the two halves meet different walls: buzzy, with an edge
  { id: 'transistor', curve: (x) => (x > 0 ? shoulder(x, 6, 0.95) : shoulder(x, 3, 0.6)), low: [140, -1], mid: [1600, 3], high: [10000, 0] },
  // one half gives way at once, the other hardly at all: the strongest even harmonics
  { id: 'triode', curve: (x) => (x > 0 ? 1 - Math.exp(-x) : 1.5 * Math.tanh(x / 1.5)), low: [180, 2], mid: [700, 1], high: [8000, -2] },
  // folds back a little past the top: dense odd harmonics, the grit of a pushed guitar amp
  { id: 'pentode', curve: (x) => { const t = Math.tanh(1.25 * x) / 1.25; return t - 0.45 * t ** 3 * Math.min(1, Math.abs(x) / 2); }, low: [160, -2], mid: [2400, 3.5], high: [9000, -1] },
];
const CLIP: Heat = { id: 'clip', curve: (x) => shoulder(x, 8), low: [100, 0], mid: [1000, 0], high: [10000, 0] };

/** the characters of the plain Saturator after Classic, which has its own old curve; they do not touch the tone */
const flat = (h: Heat): Heat => ({ ...h, low: [h.low[0], 0], mid: [h.mid[0], 0], high: [h.high[0], 0] });
export const WARMTHS: Heat[] = [flat(HEATS[0]), flat(HEATS[3]), CLIP];

/** The tables reach this far past full scale; beyond it all curves are level. */
export const HEAT_RANGE = 12;
const tables = new Map<HeatId, Float32Array>();
/** The curve as a shaper wants it. An odd count: silence lands on a point that is exactly zero. */
export function heatTable(h: Heat, n = 16385): Float32Array {
  let t = tables.get(h.id);
  if (!t) {
    t = Float32Array.from({ length: n }, (_, i) => h.curve(((i / (n - 1)) * 2 - 1) * HEAT_RANGE));
    tables.set(h.id, t);
  }
  return t;
}

/** Decibels into the curve: Drive, and 20 more with the button in. */
export const heatGain = (drive: number, push = false, reach = 30) => drive * reach + (push ? 20 : 0);

/** the level Auto keeps: about what one track plays at */
const USUAL = 0.18;
/**
 * How much to turn the output, so that a sound of a usual level comes out as loud as it went in: the curve is measured on
 * noise with the spread of music (loud moments are rare), without the constant offset an uneven curve adds.
 */
export function heatMakeup(h: Heat, db: number): number {
  const g = 10 ** (db / 20);
  let sum = 0, mean = 0, sq = 0;
  for (let z = -4; z <= 4; z += 0.05) {
    const w = Math.exp(-z * z / 2);
    const y = h.curve(z * USUAL * g);
    sum += w; mean += w * y; sq += w * y * y;
  }
  mean /= sum;
  return USUAL / Math.sqrt(sq / sum - mean * mean);
}

/** One cycle of a loud tone after the curve, for the picture: `n` + 1 points around zero, 1 is the highest. */
export function heatPicture(h: Heat, db: number, n = 64): number[] {
  const g = 0.5 * 10 ** (db / 20);
  const y = Array.from({ length: n + 1 }, (_, i) => h.curve(g * Math.sin((i / n) * 2 * Math.PI)));
  const top = Math.max(...y.map(Math.abs));
  return y.map((v) => v / top);
}

/** Where Thump lifts the lows: just above the low cut, and never so deep that no speaker plays it. */
export const thumpHz = (lowcut: number) => Math.max(50, lowcut * 1.25);

/** Ready settings of the Analog drive. Whatever one leaves out is as in a new device; the Level is never touched. */
export const HEAT_PRESETS: { id: string; label: string; set: Record<string, number> }[] = [
  { id: 'kick', label: 'Torn kick', set: { style: 4, drive: 0.4, push: 1, lowcut: 45, thump: 1, highcut: 7000, mix: 0.35 } },
  { id: 'bass', label: 'Warm bass', set: { style: 3, drive: 0.35, lowcut: 40, thump: 1, tone: -0.15, highcut: 6000, mix: 0.7 } },
  { id: 'drums', label: 'Drum glue', set: { style: 0, drive: 0.25 } },
  { id: 'synth', label: 'Angry synth', set: { style: 2, drive: 0.6, lowcut: 120, tone: 0.1, highcut: 9000, steep: 1 } },
  { id: 'voice', label: 'Rough voice', set: { style: 3, drive: 0.45, lowcut: 180, tone: 0.15, highcut: 8000, mix: 0.4 } },
  { id: 'radio', label: 'Old radio', set: { style: 2, drive: 0.45, lowcut: 450, thump: 1, highcut: 3000, steep: 1 } },
];
