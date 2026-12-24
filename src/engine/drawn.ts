/**
 * A wave drawn by hand: one cycle as 64 points of 64 levels, kept in the patch as 64 characters. Pure, so it is tested in Node.
 */
export const DRAWN_POINTS = 64;
const N = DRAWN_POINTS;
const LEVELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export const isDrawn = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{64}$/.test(v);
const clamp = (v: number) => Math.min(1, Math.max(-1, v));
/** Points of -1..1 as text; what goes beyond is cut off. */
export const encodeWave = (points: number[]) => points.map((v) => LEVELS[Math.round(((clamp(v) + 1) / 2) * 63)]).join('');
export const decodeWave = (s: string) => [...s].map((c) => (LEVELS.indexOf(c) / 63) * 2 - 1);

/** The cycle of a plain oscillator, to start drawing from. It begins where `harmonics` in synth.ts begins it. */
export function plainWave(osc: 'sine' | 'triangle' | 'sawtooth' | 'square'): number[] {
  return Array.from({ length: N }, (_, i) => {
    const t = i / N;
    switch (osc) {
      case 'sine': return Math.sin(2 * Math.PI * t);
      case 'triangle': return 1 - 4 * Math.abs(((t + 0.25) % 1) - 0.5);
      case 'sawtooth': return i ? 1 - 2 * t : 0;
      case 'square': return i % (N / 2) === 0 ? 0 : t < 0.5 ? 0.7 : -0.7;
    }
  });
}

/** Sine and cosine parts of the points, harmonic by harmonic up to half their number (0 is unused). */
export function partials(points: number[]): { sin: number[]; cos: number[] } {
  const sin = new Array<number>(N / 2).fill(0);
  const cos = new Array<number>(N / 2).fill(0);
  for (let n = 1; n < N / 2; n++) {
    for (let i = 0; i < N; i++) {
      sin[n] += (points[i] * Math.sin((2 * Math.PI * n * i) / N) * 2) / N;
      cos[n] += (points[i] * Math.cos((2 * Math.PI * n * i) / N) * 2) / N;
    }
  }
  return { sin, cos };
}
export const strength = (p: { sin: number[]; cos: number[] }) => p.sin.map((s, n) => Math.hypot(s, p.cos[n]));

/** The points with harmonic `n` made exactly `level` strong; the others stay. One that was not there comes in as a sine. */
export function withPartial(points: number[], n: number, level: number): number[] {
  const p = partials(points);
  const was = Math.hypot(p.sin[n], p.cos[n]);
  const [s, c] = was > 1e-4 ? [(p.sin[n] / was) * level, (p.cos[n] / was) * level] : [level, 0];
  return points.map((v, i) => {
    const a = (2 * Math.PI * n * i) / N;
    return v + (s - p.sin[n]) * Math.sin(a) + (c - p.cos[n]) * Math.cos(a);
  });
}

/** As tall as the pad allows: a wave put together from harmonics may have grown past it, or shrunk. */
export function fitted(points: number[]): number[] {
  const mid = points.reduce((a, b) => a + b, 0) / N;
  const top = Math.max(...points.map((v) => Math.abs(v - mid)));
  return top < 1e-3 ? points.map(() => 0) : points.map((v) => (v - mid) / top);
}

/** A finger went from one place to another (x 0..1, y -1..1): every point in between lies on its path. */
export function stroke(points: number[], from: { x: number; y: number }, to: { x: number; y: number }): number[] {
  const at = (x: number) => Math.min(N - 1, Math.max(0, Math.floor(x * N)));
  const [a, b] = [at(from.x), at(to.x)];
  const out = [...points];
  const steps = Math.abs(b - a);
  for (let k = 0; k <= steps; k++) out[a + Math.sign(b - a) * k] = clamp(steps ? from.y + ((to.y - from.y) * k) / steps : to.y);
  return out;
}

/** The place under the finger is pulled by `dy`, and its neighbours follow, less the further they are. The cycle has no ends. */
export function bend(points: number[], x: number, dy: number, reach = 5): number[] {
  const at = x * N - 0.5;
  return points.map((v, i) => {
    const d = Math.abs(i - at);
    return clamp(v + dy * Math.exp(-((Math.min(d, N - d) / reach) ** 2)));
  });
}

export const smooth = (points: number[]) => points.map((v, i) => (points[(i + N - 1) % N] + 2 * v + points[(i + 1) % N]) / 4);

const ready = new Map<string, { sin: Float64Array; cos: Float64Array }>();
/**
 * The harmonics of a drawn wave, as many as asked: the points are joined by straight lines, so there are more of them than
 * half the points. Every drawing comes out about as loud as the plain oscillators, a bright one with less power.
 */
export function drawnHarmonics(s: string, count: number): { sin: Float64Array; cos: Float64Array } {
  const key = `${count}${s}`;
  let h = ready.get(key);
  if (h) return h;
  const p = partials(decodeWave(s));
  const [sin, cos] = [new Float64Array(count), new Float64Array(count)];
  let loud = 0;
  for (let n = 1; n < count; n++) {
    const m = n % N;
    const back = m > N / 2;
    const k = back ? N - m : m;
    if (!k || k === N / 2) continue;
    const x = (Math.PI * n) / N;
    const line = (Math.sin(x) / x) ** 2;
    sin[n] = p.sin[k] * line * (back ? -1 : 1);
    cos[n] = p.cos[k] * line;
    loud += (sin[n] ** 2 + cos[n] ** 2) * (1 + 2 * Math.min(1, (n - 1) / 7));
  }
  // next to nothing stays quiet, it is not blown up into a hiss
  const gain = Math.sqrt(0.9 / Math.max(loud, 0.01));
  for (let n = 1; n < count; n++) { sin[n] *= gain; cos[n] *= gain; }
  if (ready.size > 24) ready.delete(ready.keys().next().value!);
  ready.set(key, (h = { sin, cos }));
  return h;
}

/** Where a picture of a running sound starts so that it stands still: the steepest rise through zero in its first half. */
export function steadyStart(wave: ArrayLike<number>): number {
  let [best, at] = [0, 0];
  for (let i = 8; i < wave.length / 2; i++) {
    if (wave[i - 1] > 0 || wave[i] <= 0) continue;
    let rise = 0;
    for (let k = 1; k <= 8; k++) rise += wave[i + k] - wave[i - k];
    if (rise > best) [best, at] = [rise, i];
  }
  return at;
}
