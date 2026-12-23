/**
 * Measuring sound the way broadcasters do (ITU BS.1770: LUFS), and where in the spectrum its energy sits.
 * Pure maths on samples, so it is tested in Node.
 */
type Biquad = [b0: number, b1: number, b2: number, a1: number, a2: number];

/** The two filters of the K curve, for any sample rate: the head's lift of the top, and no lows below hearing. */
export function kWeighting(sr: number): [shelf: Biquad, lowCut: Biquad] {
  const shelf = ((): Biquad => {
    const K = Math.tan((Math.PI * 1681.974450955533) / sr), Q = 0.7071752369554196;
    const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416;
    const a0 = 1 + K / Q + K * K;
    return [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  })();
  const K = Math.tan((Math.PI * 38.13547087602444) / sr), Q = 0.5003270373238773;
  const a0 = 1 + K / Q + K * K;
  return [shelf, [1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0]];
}

function run(x: Float32Array | Float64Array, [b0, b1, b2, a1, a2]: Biquad): Float64Array {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

export const powerToLufs = (p: number) => (p > 0 ? -0.691 + 10 * Math.log10(p) : -Infinity);
const lufsToPower = (l: number) => 10 ** ((l + 0.691) / 10);

/** Loudness over a stretch from the powers of its 400 ms blocks: silence does not count, nor does what is 10 LU under the rest. */
export function gated(blocks: number[]): number {
  const loud = blocks.filter((p) => p > lufsToPower(-70));
  if (!loud.length) return -Infinity;
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const gate = mean(loud) / 10;
  return powerToLufs(mean(loud.filter((p) => p > gate)));
}

/** K-weighted power of every 400 ms, a tenth of a second apart, all sides together. */
function blocksOf(sides: Float32Array[], sr: number): number[] {
  const [shelf, low] = kWeighting(sr);
  const ks = sides.map((s) => run(run(s, shelf), low));
  const size = Math.round(0.4 * sr), hop = Math.round(0.1 * sr);
  const blocks: number[] = [];
  const n = ks[0]?.length ?? 0;
  for (let at = 0; at + size <= n; at += hop) {
    let p = 0;
    for (const k of ks) for (let i = at; i < at + size; i++) p += k[i] * k[i];
    blocks.push(p / size);
  }
  return blocks;
}

/** Integrated loudness of a sound in LUFS. */
export const lufs = (sides: Float32Array[], sr: number) => gated(blocksOf(sides, sr));

/** Loudness of the strongest tenth of a sound: how loud its hits are, however seldom they come. */
export function hitLufs(sides: Float32Array[], sr: number): number {
  const b = blocksOf(sides, sr).sort((x, y) => y - x);
  const top = b.slice(0, Math.max(1, Math.round(b.length / 10)));
  return top.length ? powerToLufs(top.reduce((s, v) => s + v, 0) / top.length) : -Infinity;
}

/** Mean power below `hz` and of the whole, sides together (a fourth-order low-pass). */
export function lowPower(sides: Float32Array[], sr: number, hz: number): { low: number; all: number } {
  const lp = (Q: number): Biquad => {
    const K = Math.tan((Math.PI * hz) / sr), a0 = 1 + K / Q + K * K;
    return [(K * K) / a0, (2 * K * K) / a0, (K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  };
  let low = 0, all = 0;
  for (const s of sides) {
    const y = run(run(s, lp(0.5412)), lp(1.3066));
    for (let i = 0; i < s.length; i++) { low += y[i] * y[i]; all += s[i] * s[i]; }
  }
  const n = Math.max(1, sides[0]?.length ?? 0);
  return { low: low / n, all: all / n };
}

export const peakOf = (sides: Float32Array[]) => {
  let p = 0;
  for (const s of sides) for (const v of s) p = Math.max(p, Math.abs(v));
  return p;
};
