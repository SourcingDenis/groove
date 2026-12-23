import { yin, hzToMidi } from './analysis';

/**
 * A single sound made ready to be played as an instrument: where it begins, how loud it is and which note it is.
 * Pure maths, tested in Node.
 */

/** Seconds of near-silence before the sound (an MP3 always has some), kept a hair short so the attack stays whole. */
export function soundStart(x: Float32Array, sr: number): number {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (peak < 1e-4) return 0;
  const i = x.findIndex((v) => Math.abs(v) > peak * 0.02);
  return Math.max(0, i / sr - 0.002);
}

const FRAMES = 40;

/**
 * The note a sound is, as a MIDI number with cents (57.3), or null when it has no clear pitch: noise, a drum, a chord.
 * The median of the readings over its first seconds, and most of them have to agree on it.
 */
export function rootOfSound(x: Float32Array, sr: number): number | null {
  // half the rate is enough for a pitch and four times quicker
  const y = new Float32Array(Math.floor(x.length / 2));
  for (let i = 0; i < y.length; i++) y[i] = (x[2 * i] + x[2 * i + 1]) / 2;
  const rate = sr / 2;
  const size = 2048;
  const from = Math.round((soundStart(x, sr) + 0.03) * rate);
  const hop = Math.max(256, Math.min(1024, Math.floor((y.length - size - from) / FRAMES)));
  let peak = 0;
  for (const v of y) peak = Math.max(peak, Math.abs(v));
  const read: number[] = [];
  let loud = 0;
  for (let s = from, k = 0; s + size <= y.length && k < FRAMES; s += hop, k++) {
    const f = y.subarray(s, s + size);
    let sum = 0;
    for (const v of f) sum += v * v;
    if (Math.sqrt(sum / size) < peak * 0.03) continue;
    loud++;
    const hz = yin(f, rate, 30, 2000);
    if (hz) read.push(hzToMidi(hz));
  }
  if (read.length < 2 || read.length < loud * 0.5) return null;
  const mid = [...read].sort((a, b) => a - b)[Math.floor(read.length / 2)];
  const near = read.filter((m) => Math.abs(m - mid) < 0.6);
  if (near.length < loud * 0.5) return null;
  return Math.round((near.reduce((a, b) => a + b, 0) / near.length) * 100) / 100;
}

/** Seconds the seam of a loop is blended over. */
const SEAM = 0.12;

/**
 * A sound that can go round without a click. It plays once from the top as it is; its last moment is blended into the
 * one after its first, and from `from` to `to` (seconds) it repeats.
 */
export function loopReady(sides: Float32Array[], sr: number): { sides: Float32Array<ArrayBuffer>[]; from: number; to: number } {
  const start = Math.round(Math.min(...sides.map((x) => soundStart(x, sr))) * sr);
  // an MP3 ends on silence too
  const end = sides[0].length - Math.round(Math.min(...sides.map((x) => soundStart(x.slice().reverse(), sr))) * sr);
  const n = Math.max(1, end - start);
  const seam = Math.min(Math.round(SEAM * sr), Math.floor(n / 4));
  const body = n - seam;
  return {
    sides: sides.map((x) => {
      const out = new Float32Array(x.subarray(start, end));
      for (let i = 0; i < seam; i++) {
        const k = (i / seam) * (Math.PI / 2);
        out[body + i] = x[start + body + i] * Math.cos(k) + x[start + i] * Math.sin(k);
      }
      return out;
    }),
    from: seam / sr,
    to: n / sr,
  };
}
