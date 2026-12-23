import { mulberry32 } from '../lab/genome';

/**
 * The impulse of the glue reverb: a real room is not a fading hiss. A few early reflections place the walls, the
 * tail thickens after them, and its top dies away several times sooner than its body. Both sides are different
 * takes, so the tail is wide. Pure, and the same every time: a render matches what was heard.
 */
export function roomImpulse(sr: number, seconds: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const n = Math.ceil(sr * seconds);
  const side = (seed: number) => {
    const rnd = mulberry32(seed);
    const out = new Float32Array(n);
    // three bands with their own times: the low one is thinner, the high one short
    const lowK = 1 - Math.exp((-2 * Math.PI * 250) / sr);
    const highK = 1 - Math.exp((-2 * Math.PI * 3200) / sr);
    const start = 0.012 * sr;
    const rise = 0.03 * sr;
    let low = 0, mid = 0;
    for (let i = Math.round(start); i < n; i++) {
      const x = rnd() * 2 - 1;
      low += lowK * (x - low);
      mid += highK * (x - mid);
      const t = (i - start) / sr;
      const fall = (share: number) => Math.exp((-6.9 * t) / (seconds * share));
      const body = 0.5 * low * fall(0.75) + (mid - low) * fall(0.95) + 0.55 * (x - mid) * fall(0.32);
      out[i] = body * Math.min(1, (i - start) / rise) * Math.min(1, (n - 1 - i) / (0.05 * sr));
    }
    for (let k = 0; k < 9; k++) {
      const at = Math.round((0.007 + 0.062 * ((k + rnd()) / 9) ** 1.3) * sr);
      const g = (0.5 * (1 - k / 11)) * (rnd() < 0.5 ? -1 : 1);
      // each reflection smeared over a few samples: walls are not mirrors
      for (let j = 0; j < 5; j++) if (at + j < n) out[at + j] += g * [0.2, 0.6, 1, 0.6, 0.2][j];
    }
    return out;
  };
  return [side(71), side(1913)];
}
