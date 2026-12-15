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

/** WaveShaper curve of `n` points over the input range ±CLIP_RANGE (see `softClip`). */
export function softClipCurve(n = 4096): Float32Array {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) c[i] = softClip(((i / (n - 1)) * 2 - 1) * CLIP_RANGE);
  return c;
}
