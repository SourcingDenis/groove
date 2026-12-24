import { mulberry32 } from '../lab/genome';

/**
 * Samples that no pack has, because they are computed here: choirs, breath, bowed metal, clouds of grains, tape, knocks.
 * A note of a modelled synth takes one as a layer under its oscillators. Pure, and the same in every render.
 *
 * The sustained ones are made as a spectrum with smeared harmonics and random phases, turned into sound at once: such a
 * loop has no seam and never beats the way stacked oscillators do.
 */
export const TEXTURES = ['choir', 'breath', 'bow', 'grains', 'tape', 'knock', 'strike', 'swell'] as const;
export type TextureId = (typeof TEXTURES)[number];
type Sides = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];
/** It lasts as long as the note; the others are its start. */
export const isLoop = (id: TextureId) => !['knock', 'strike', 'swell'].includes(id);
/** Played faster or slower for other notes. */
export const isPitched = (id: TextureId) => id !== 'tape';

/** Recorded, so to speak, at these notes; the nearest is taken, so a voice does not turn into a giant's or a child's. */
const ROOTS = [36, 48, 60, 72];
export const textureRoot = (midi: number) => ROOTS.reduce((a, b) => (Math.abs(b - midi) < Math.abs(a - midi) ? b : a));
const SIZE = 65536;

/** In-place inverse FFT, not scaled. The length is a power of two. */
export function inverseFft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const [wr, wi] = [Math.cos((2 * Math.PI) / len), Math.sin((2 * Math.PI) / len)];
    for (let i = 0; i < n; i += len) {
      let [cr, ci] = [1, 0];
      for (let k = i; k < i + half; k++) {
        const h = k + half;
        const [xr, xi] = [re[h] * cr - im[h] * ci, re[h] * ci + im[h] * cr];
        re[h] = re[k] - xr; im[h] = im[k] - xi;
        re[k] += xr; im[k] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

const hump = (f: number, at: number, wide: number) => Math.exp(-(((f - at) / wide) ** 2));
/** Loudness of a partial at `f` Hz, how far it is smeared in cents, and which partials there are. */
interface Body { ratios: number[]; level: (n: number, f: number) => number; smear: number; air: (f: number) => number }
const whole = Array.from({ length: 60 }, (_, i) => i + 1);
const BODIES: Record<'choir' | 'breath' | 'bow' | 'swell', Body> = {
  // an open "ah"
  choir: { ratios: whole, smear: 26, level: (n, f) => Math.pow(n, -0.7) * (0.12 + hump(f, 700, 160) + 0.7 * hump(f, 1150, 200) + 0.35 * hump(f, 2800, 450) + 0.5 * hump(f, 250, 200)), air: (f) => 0.0016 * hump(f, 3200, 2200) },
  // blown across the neck of a bottle
  breath: { ratios: [1, 2, 3, 5], smear: 12, level: (n) => [0, 1, 0.16, 0.22, 0, 0.05][n] ?? 0, air: (f) => 0.012 * hump(Math.log2(f / 1500), 0, 1.5) },
  // a cymbal's edge under a bow
  bow: { ratios: [1, 1.506, 2, 2.76, 3.01, 4.17, 5.4, 6.8, 8.93, 11.3, 13.7], smear: 7, level: (n, f) => Math.pow(n, -0.35) * (f > 9000 ? 0.2 : 1), air: (f) => 0.002 * hump(f, 5000, 3000) },
  swell: { ratios: whole.slice(0, 30), smear: 34, level: (n) => Math.pow(n, -0.8), air: (f) => 0.002 * hump(f, 6000, 4000) },
};

function smeared(b: Body, f0: number, sr: number, rng: () => number): Sides {
  const top = Math.min(SIZE / 2 - 1, Math.floor((16000 * SIZE) / sr));
  const amp = new Float64Array(SIZE / 2);
  for (let k = 8; k < top; k++) amp[k] = b.air((k * sr) / SIZE);
  b.ratios.forEach((ratio) => {
    const f = f0 * ratio;
    const at = (f * SIZE) / sr;
    const wide = Math.max(0.6, at * (Math.pow(2, b.smear / 1200) - 1));
    // the same power however wide it is spread
    const a = b.level(Math.round(ratio * 1000) / 1000, f) / Math.sqrt(wide);
    for (let k = Math.max(1, Math.floor(at - wide * 3)); k <= Math.min(top, at + wide * 3); k++) amp[k] += a * Math.exp(-(((k - at) / wide) ** 2));
  });
  const [re, im] = [new Float64Array(SIZE), new Float64Array(SIZE)];
  // the real and the imaginary half come out as two sounds of one colour that have nothing else in common: left and right
  for (let k = 1; k < top; k++) {
    for (const i of [k, SIZE - k]) { const phase = rng() * 2 * Math.PI; re[i] = amp[k] * Math.cos(phase); im[i] = amp[k] * Math.sin(phase); }
  }
  inverseFft(re, im);
  return [Float32Array.from(re), Float32Array.from(im)];
}

/** One sound of the list at the note `root`. */
export function makeTexture(id: TextureId, root: number, sr: number): Sides {
  const rng = mulberry32(root * 100 + TEXTURES.indexOf(id) + 1);
  const f0 = 440 * Math.pow(2, (root - 69) / 12);
  let sides: Sides;
  const empty = (seconds: number): Sides => { const n = Math.round(seconds * sr); return [new Float32Array(n), new Float32Array(n)]; };
  switch (id) {
    case 'choir': case 'breath': case 'bow': sides = smeared(BODIES[id], f0, sr, rng); break;
    case 'swell': {
      const long = smeared(BODIES.swell, f0, sr, rng);
      const n = Math.round(0.34 * sr);
      // a tail played backwards: it grows and is gone
      sides = long.map((s) => Float32Array.from({ length: n }, (_, i) => s[i] * Math.exp((i / n - 1) * 3.5) * Math.min(1, (n - i) / (0.006 * sr)))) as Sides;
      break;
    }
    case 'grains': {
      sides = [new Float32Array(SIZE), new Float32Array(SIZE)];
      for (let g = 0; g < 150; g++) {
        const f = f0 * [1, 1, 2, 2, 3, 4, 4, 6, 8][Math.floor(rng() * 9)] * Math.pow(2, (rng() - 0.5) / 60);
        const len = Math.round((0.03 + rng() * 0.11) * sr);
        const [from, pan, level] = [Math.floor(rng() * SIZE), rng(), 0.4 + 0.6 * rng()];
        for (let i = 0; i < len; i++) {
          const v = Math.sin((2 * Math.PI * f * i) / sr) * Math.sin((Math.PI * i) / len) ** 2 * level;
          sides[0][(from + i) % SIZE] += v * Math.cos((pan * Math.PI) / 2);
          sides[1][(from + i) % SIZE] += v * Math.sin((pan * Math.PI) / 2);
        }
      }
      break;
    }
    case 'tape': {
      const hiss: Body = { ratios: [], smear: 1, level: () => 0, air: (f) => (f < 60 ? 0 : Math.pow(f / 400, -0.35) * (f > 9000 ? 0.3 : 1)) };
      sides = smeared(hiss, f0, sr, rng);
      const quiet = Math.sqrt(sides[0].reduce((a, v) => a + v * v, 0) / SIZE);
      // dust: short ticks, a few of them loud
      for (let c = 0; c < 26; c++) {
        const [from, side, level] = [Math.floor(rng() * SIZE), rng() < 0.5 ? 0 : 1, quiet * (3 + 22 * rng() ** 4)];
        for (let i = 0; i < 0.004 * sr; i++) sides[side][(from + i) % SIZE] += (rng() * 2 - 1) * level * Math.exp(-i / (0.0008 * sr));
      }
      break;
    }
    case 'knock': case 'strike': {
      const wood = id === 'knock';
      sides = empty(wood ? 0.35 : 1.6);
      const modes = wood ? [[1, 1, 0.05], [2.42, 0.6, 0.03], [4.1, 0.4, 0.018], [6.7, 0.25, 0.01]] : [[1, 0.7, 0.5], [2.76, 1, 0.36], [5.4, 0.7, 0.2], [8.93, 0.5, 0.11], [13.3, 0.35, 0.06], [2.79, 0.5, 0.4]];
      sides.forEach((s, ch) => {
        modes.forEach(([ratio, level, tau], m) => {
          const f = f0 * ratio * (1 + (ch ? 1 : -1) * 0.0012 * m);
          if (f > 15000) return;
          for (let i = 0; i < s.length; i++) s[i] += level * Math.sin((2 * Math.PI * f * i) / sr) * Math.exp(-i / (tau * sr));
        });
        for (let i = 0; i < 0.03 * sr; i++) s[i] += (rng() * 2 - 1) * 0.7 * Math.exp(-i / ((wood ? 0.004 : 0.002) * sr));
        // no click where it ends
        for (let i = 0; i < 200; i++) s[s.length - 1 - i] *= i / 200;
      });
      break;
    }
  }
  // sustained ones are matched by loudness, short ones by their peak
  let [power, peak] = [0, 1e-9];
  for (const s of sides) for (const v of s) { power += v * v; peak = Math.max(peak, Math.abs(v)); }
  const gain = isLoop(id) ? Math.min(0.32 / Math.sqrt(power / (2 * sides[0].length)), 1.6 / peak) : 0.9 / peak;
  for (const s of sides) for (let i = 0; i < s.length; i++) s[i] *= gain;
  return sides;
}
