/** Fader law: position 0..1 (bottom to top) <-> dB. 0 dB sits at 3/4 of the travel, +6 at the top, the bottom is silence. */
const POINTS: [number, number][] = [[0, -60], [0.25, -36], [0.5, -18], [0.75, 0], [1, 6]];
export const FADER_MIN = -60;
export const FADER_MAX = 6;

export function faderToDb(f: number): number {
  const x = Math.min(1, Math.max(0, f));
  for (let i = 1; i < POINTS.length; i++) {
    const [f1, d1] = POINTS[i];
    if (x <= f1) {
      const [f0, d0] = POINTS[i - 1];
      return d0 + ((x - f0) / (f1 - f0)) * (d1 - d0);
    }
  }
  return FADER_MAX;
}

export function dbToFader(db: number): number {
  const d = Math.min(FADER_MAX, Math.max(FADER_MIN, db));
  for (let i = 1; i < POINTS.length; i++) {
    const [f1, d1] = POINTS[i];
    if (d <= d1) {
      const [f0, d0] = POINTS[i - 1];
      return f0 + ((d - d0) / (d1 - d0)) * (f1 - f0);
    }
  }
  return 1;
}

/** The marks beside a fader, in dB; its meter is drawn on the same scale. */
export const FADER_MARKS = [6, 0, -6, -12, -18, -24, -36, -48];

/** What a meter remembers: `max` since it was reset, and the `line` that stays on a peak for a while and then falls. */
export interface PeakHold { max: number; line: number; since: number }
export const PEAK_HOLD_MS = 1200;
/** dB per second the line falls once it was held long enough */
export const PEAK_FALL = 30;
export const noPeak = (): PeakHold => ({ max: -Infinity, line: -Infinity, since: 0 });
/** `h` after a reading of `db` at `now` ms, `dt` ms after the one before. */
export function holdPeak(h: PeakHold, db: number, now: number, dt: number): PeakHold {
  const max = Math.max(h.max, db);
  if (db >= h.line) return { max, line: db, since: now };
  if (now - h.since < PEAK_HOLD_MS) return { ...h, max };
  const line = Math.max(db, h.line - (PEAK_FALL * dt) / 1000);
  return { max, line: line <= FADER_MIN ? -Infinity : line, since: h.since };
}

/** Readout: "-∞" at the bottom, one decimal otherwise. */
export function formatDb(db: number): string {
  if (db <= FADER_MIN) return '−∞';
  const r = Math.round(db * 10) / 10;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(1)}`;
}

/** Fader values snap to half a dB, and to exactly 0 dB near it. */
export function snapDb(db: number): number {
  if (db <= FADER_MIN + 0.5) return FADER_MIN;
  if (Math.abs(db) < 0.4) return 0;
  return Math.round(db * 2) / 2;
}

/** Input range the soft clipper's curve covers: the shaper is fed the signal divided by this. */
export const CLIP_RANGE = 2;
/** Below this level (≈ −6 dBFS) the clipper passes the signal untouched. */
export const CLIP_KNEE = 0.5;

/** The soft clipper's transfer for one sample: straight up to the knee, then a tanh shoulder towards ±1. */
export function softClip(x: number): number {
  const a = Math.abs(x);
  if (a <= CLIP_KNEE) return x;
  const r = 1 - CLIP_KNEE;
  return Math.sign(x) * (CLIP_KNEE + r * Math.tanh((a - CLIP_KNEE) / r));
}

/** WaveShaper curve of `n` points over the input range ±`range`. */
function curveOf(f: (x: number) => number, n: number, range = CLIP_RANGE): Float32Array {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = f(((i / (n - 1)) * 2 - 1) * range);
  return c;
}
export const softClipCurve = (n = 4096): Float32Array => curveOf(softClip, n);

const TAPE_DRIVE = 0.8;
const TAPE_BIAS = 0.1;
/** Tape-like saturation: bends from the first dB on, a little more on one side (the even harmonics that read as warmth). Quiet sounds keep their level. */
export const tape = (x: number): number =>
  (Math.tanh(TAPE_DRIVE * x + TAPE_BIAS) - Math.tanh(TAPE_BIAS)) / (TAPE_DRIVE * (1 - Math.tanh(TAPE_BIAS) ** 2));
/** an odd count: silence must land on a point of the curve that is exactly zero */
export const tapeCurve = (n = 4097): Float32Array => curveOf(tape, n);

/** An echo's trip over the tape: loud parts round off, quiet ones pass as they are, so a loop never grows. For signals up to `head`. */
export function softenCurve(amount: number, head: number, n = 4097): Float32Array {
  const d = 1.6 * amount;
  return curveOf((x) => (d > 0.01 ? Math.tanh(d * x * head) / (d * head) : x), n, 1);
}
/** Rounds to the levels a sampler with `bits` bits has. For signals up to `head`. */
export function crushCurve(bits: number, head: number, n = 32769): Float32Array {
  const levels = 2 ** (bits - 1) * head;
  return curveOf((x) => Math.round(x * levels) / levels, n, 1);
}
