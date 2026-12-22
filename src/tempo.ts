/** Tap tempo: the average gap of the last taps. A pause longer than RESET_MS starts a new count. */
export const TAP_RESET_MS = 2000;
export const TAP_WINDOW = 6;
export const BPM_MIN = 30;
export const BPM_MAX = 300;

export interface Tap { taps: number[]; bpm: number | null }

/** Add a tap at `now` (ms). `bpm` is null until there are two taps. */
export function tapTempo(taps: number[], now: number): Tap {
  const kept = taps.length && now - taps[taps.length - 1] <= TAP_RESET_MS ? taps : [];
  const next = [...kept, now].slice(-TAP_WINDOW);
  if (next.length < 2) return { taps: next, bpm: null };
  const gap = (next[next.length - 1] - next[0]) / (next.length - 1);
  if (gap <= 0) return { taps: next, bpm: null };
  return { taps: next, bpm: Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(60000 / gap))) };
}
