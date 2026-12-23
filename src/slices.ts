import type { Pattern, Track } from './model';

/**
 * Where a sampler track's audio is cut. Even slices need only their number (`slices`); once a cut is moved, added or
 * taken away, `cuts` holds all of them as parts of the whole (0..1), and `slices` stays one more than there are cuts.
 */
type Sliced = Pick<Track, 'slices' | 'cuts'>;

export const MAX_SLICES = 16;
/** Two cuts can't be closer than this many seconds: shorter is a click, not a slice. */
export const MIN_SLICE = 0.01;

const count = (t: Sliced) => Math.max(1, t.slices);

export function cutsOf(t: Sliced): number[] {
  return t.cuts ?? Array.from({ length: count(t) - 1 }, (_, i) => (i + 1) / count(t));
}

/** From and to of slice `i`; past the last one it is the last one. */
export function sliceAt(t: Sliced, i: number): [number, number] {
  const cuts = cutsOf(t);
  const k = Math.min(cuts.length, Math.max(0, i));
  return [cuts[k - 1] ?? 0, cuts[k] ?? 1];
}

/** The slice that place `x` is in. */
export const sliceOf = (t: Sliced, x: number): number => cutsOf(t).filter((c) => c <= x).length;

/** The cut nearest to `x`, if one is within `reach`. */
export function cutNear(t: Sliced, x: number, reach: number): number {
  let best = -1;
  cutsOf(t).forEach((c, i, all) => { if (Math.abs(c - x) <= reach && (best < 0 || Math.abs(c - x) < Math.abs(all[best] - x))) best = i; });
  return best;
}

/** Can slice at `x` be cut there, leaving both parts at least `min` long? */
export function canCut(t: Sliced, x: number, min: number): boolean {
  const [a, b] = sliceAt(t, sliceOf(t, x));
  return count(t) < MAX_SLICES && x - a >= min && b - x >= min;
}

export function moveCut(t: Sliced, i: number, x: number, min: number): number[] {
  const cuts = [...cutsOf(t)];
  const lo = (cuts[i - 1] ?? 0) + min, hi = (cuts[i + 1] ?? 1) - min;
  if (i in cuts && lo <= hi) cuts[i] = Math.min(hi, Math.max(lo, x));
  return cuts;
}

export const validCuts = (cuts: unknown, slices: number): cuts is number[] =>
  Array.isArray(cuts) && cuts.length === slices - 1 && cuts.every((c, i) => typeof c === 'number' && c > (i ? cuts[i - 1] : 0) && c < 1);

/** Slices got other numbers: the steps of `track` go on playing the audio they played. */
export function renumber(patterns: Pattern[], track: number, slices: number, to: (slice: number) => number) {
  for (const p of patterns) for (const s of p.steps[track] ?? []) if (s.notes.length) s.notes = s.notes.map((n) => to(Math.min(slices - 1, Math.max(0, n))));
}
