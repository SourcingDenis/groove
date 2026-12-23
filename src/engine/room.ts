import { mulberry32 } from '../lab/genome';

type Pair = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];

interface Space {
  /** seconds before the tail starts, and until it is at full height */
  start: number;
  rise: number;
  /** level and share of the length for each band: the top always dies first */
  low: [number, number];
  mid: [number, number];
  high: [number, number];
  lowHz: number;
  highHz: number;
  /** early reflections: how many, their level, when they begin and over how many seconds they spread */
  echoes: number;
  loud: number;
  first: number;
  spread: number;
}

const ROOM: Space = { start: 0.012, rise: 0.03, low: [0.5, 0.75], mid: [1, 0.95], high: [0.55, 0.32], lowHz: 250, highHz: 3200, echoes: 9, loud: 0.5, first: 0.007, spread: 0.062 };
/** Far walls: few reflections, and the tail swells before it falls. */
const HALL: Space = { start: 0.024, rise: 0.11, low: [0.7, 1], mid: [1, 0.95], high: [0.4, 0.36], lowHz: 300, highHz: 2800, echoes: 6, loud: 0.28, first: 0.019, spread: 0.09 };
/** A steel sheet: dense from the first moment, bright, thin below, no walls. */
const PLATE: Space = { start: 0.001, rise: 0.004, low: [0.25, 0.5], mid: [1, 0.85], high: [0.9, 0.6], lowHz: 350, highHz: 5200, echoes: 0, loud: 0, first: 0, spread: 0 };
/** In the order of the Reverb device's "Space", after Classic. */
export const SPACES = [ROOM, HALL, PLATE];

/**
 * The impulse of a space: a real one is not a fading hiss. A few early reflections place the walls, the
 * tail thickens after them, and its top dies away several times sooner than its body. Both sides are different
 * takes, so the tail is wide. Pure, and the same every time: a render matches what was heard.
 */
export function spaceImpulse(sr: number, seconds: number, s: Space): Pair {
  const n = Math.ceil(sr * seconds);
  const side = (seed: number) => {
    const rnd = mulberry32(seed);
    const out = new Float32Array(n);
    const lowK = 1 - Math.exp((-2 * Math.PI * s.lowHz) / sr);
    const highK = 1 - Math.exp((-2 * Math.PI * s.highHz) / sr);
    const start = s.start * sr;
    const rise = s.rise * sr;
    const from = Math.round(start);
    // the fades as running products: an exponential per sample and band would take seconds for a long hall on a phone
    const fade = (share: number) => Math.exp(-6.9 / (sr * seconds * share));
    const at0 = (share: number) => fade(share) ** (from - start);
    const [kl, km, kh] = [fade(s.low[1]), fade(s.mid[1]), fade(s.high[1])];
    let gl = s.low[0] * at0(s.low[1]), gm = s.mid[0] * at0(s.mid[1]), gh = s.high[0] * at0(s.high[1]);
    let low = 0, mid = 0;
    for (let i = from; i < n; i++) {
      const x = rnd() * 2 - 1;
      low += lowK * (x - low);
      mid += highK * (x - mid);
      const body = low * gl + (mid - low) * gm + (x - mid) * gh;
      out[i] = body * Math.min(1, (i - start) / rise) * Math.min(1, (n - 1 - i) / (0.05 * sr));
      gl *= kl; gm *= km; gh *= kh;
    }
    for (let k = 0; k < s.echoes; k++) {
      const at = Math.round((s.first + s.spread * ((k + rnd()) / s.echoes) ** 1.3) * sr);
      const g = (s.loud * (1 - k / (s.echoes + 2))) * (rnd() < 0.5 ? -1 : 1);
      // each reflection smeared over a few samples: walls are not mirrors
      for (let j = 0; j < 5; j++) if (at + j < n) out[at + j] += g * [0.2, 0.6, 1, 0.6, 0.2][j];
    }
    return out;
  };
  return [side(71), side(1913)];
}

/** The glue reverb's room. */
export const roomImpulse = (sr: number, seconds: number): Pair => spaceImpulse(sr, seconds, ROOM);

const KEEP = 6;
const made = new Map<string, Pair>();
/** The impulse for a Reverb device, kept: the same space is asked for again by every export and every rebuilt chain. */
export function spaceFor(type: number, decay: number, sr: number): Pair {
  const key = `${type}|${decay.toFixed(1)}|${sr}`;
  const hit = made.get(key) ?? spaceImpulse(sr, Math.max(0.3, decay), SPACES[Math.min(SPACES.length, Math.max(1, type)) - 1]);
  made.delete(key);
  made.set(key, hit);
  if (made.size > KEEP) made.delete(made.keys().next().value!);
  return hit;
}
