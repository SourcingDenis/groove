import { lufs, peakOf } from '../loudness';

/** Listening to a finished file before it leaves: what a label, a shop or a sound engineer would send back. Pure. */

export type Problem = 'silent' | 'clipped' | 'peaks' | 'late' | 'cut' | 'quiet' | 'mono' | 'dc' | 'broken';
/** mix: a file people listen to · part: a stem, whose level and silence are its own business */
export type FileKind = 'mix' | 'part';

export interface Report {
  seconds: number;
  /** integrated loudness, LUFS */
  loudness: number;
  /** highest point between the samples too, dBTP */
  peak: number;
  problems: Problem[];
}

/** Quieter than this is silence: -80 dB. */
const SILENCE = 1e-4;
/** Shops turn files into MP3 and AAC, which overshoot by up to this much. */
const PEAK_ROOM = -0.3;
const QUIET_LUFS = -20;
const LATE_SECONDS = 0.5;

const toDb = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);

// a windowed sinc that reads a quarter, a half and three quarters of the way between two samples
const HALF = 8;
const PHASES = [0.25, 0.5, 0.75].map((f) => Array.from({ length: HALF * 2 }, (_, i) => {
  const x = i - HALF + 1 - f;
  return (Math.sin(Math.PI * x) / (Math.PI * x)) * Math.cos((Math.PI * x) / (2 * (HALF + 1))) ** 2;
}));

/** The highest point of the wave the samples describe, not only of the samples. */
export function truePeak(sides: Float32Array[]): number {
  let peak = peakOf(sides);
  // only what is high already can go over the top between two samples
  const near = peak * 0.7;
  for (const s of sides) {
    for (let i = HALF - 1; i < s.length - HALF; i++) {
      if (Math.abs(s[i]) < near && Math.abs(s[i + 1]) < near) continue;
      for (const taps of PHASES) {
        let v = 0;
        for (let k = 0; k < taps.length; k++) v += taps[k] * s[i - HALF + 1 + k];
        if (Math.abs(v) > peak) peak = Math.abs(v);
      }
    }
  }
  return peak;
}

/** The first and the last sample that can be heard, over all sides; null: nothing can. */
export function soundSpan(sides: Float32Array[]): { from: number; to: number } | null {
  const n = sides[0]?.length ?? 0;
  const heard = (i: number) => sides.some((s) => Math.abs(s[i]) > SILENCE);
  let from = 0;
  while (from < n && !heard(from)) from++;
  if (from === n) return null;
  let to = n - 1;
  while (!heard(to)) to--;
  return { from, to };
}

/** The end of a file without the silence after its last sound, but never shorter than `least` samples. */
export const trimmedLength = (sides: Float32Array[], least: number): number =>
  Math.min(sides[0]?.length ?? 0, Math.max(least, (soundSpan(sides)?.to ?? -1) + 1));

export function checkSound(sides: Float32Array[], rate: number, kind: FileKind): Report {
  const n = sides[0]?.length ?? 0;
  const problems: Problem[] = [];
  const seconds = n / rate;
  if (sides.some((s) => s.some((v) => !Number.isFinite(v)))) return { seconds, loudness: -Infinity, peak: -Infinity, problems: ['broken'] };
  const span = soundSpan(sides);
  if (!span) return { seconds, loudness: -Infinity, peak: -Infinity, problems: ['silent'] };

  const peak = toDb(truePeak(sides));
  const loudness = lufs(sides, rate);
  // two full samples in a row are a flattened top; one alone may be a peak that just fits
  if (sides.some((s) => s.some((v, i) => Math.abs(v) >= 0.9999 && Math.abs(s[i + 1] ?? 0) >= 0.9999))) problems.push('clipped');
  else if (peak > PEAK_ROOM) problems.push('peaks');

  // still louder than -50 dB in its last 20 ms: the ringing was cut off
  const last = sides.map((s) => s.subarray(Math.max(0, n - Math.round(rate * 0.02))));
  if (peakOf(last) > 10 ** (-50 / 20)) problems.push('cut');
  if (sides.some((s) => Math.abs(s.reduce((a, v) => a + v, 0) / n) > 0.01)) problems.push('dc');
  if (kind === 'mix') {
    if (span.from / rate > LATE_SECONDS) problems.push('late');
    if (loudness < QUIET_LUFS) problems.push('quiet');
    if (sides.length === 2) {
      let mono = 0, stereo = 0;
      for (let i = 0; i < n; i++) {
        const [l, r] = [sides[0][i], sides[1][i]];
        mono += ((l + r) / 2) ** 2;
        stereo += (l * l + r * r) / 2;
      }
      // more than 6 dB gone on a phone or in a club that plays mono
      if (mono < stereo / 4) problems.push('mono');
    }
  }
  return { seconds, loudness, peak, problems };
}
