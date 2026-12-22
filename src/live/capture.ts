import { heldSteps } from '../engine/sequencer';

/**
 * Capture: turns what was just played by hand, with nothing recording, into loops.
 * Pure: the performer keeps the notes, the store writes the result.
 */
export interface Played {
  track: number;
  notes: number[];
  vel: number;
  /** seconds, when it went down */
  t: number;
  /** seconds it was held; null for a hit without a length (drums, slices, knocks) */
  held: number | null;
  /** which stretch of playing or stillness it belongs to: changes with every Play and Stop */
  run: number;
  /** steps since Play it was heard on, null when nothing was playing */
  step: number | null;
  /** how far off that step, in steps */
  nudge: number;
  /** a 16th at the tempo it was played at, seconds */
  stepSec: number;
}

/** `nudge`: how far off its step it was played */
export interface CapturedNote { step: number; notes: number[]; vel: number; nudge: number; len: number }
export interface Captured {
  /** 1, 2 or 4 */
  bars: number;
  /** steps since Play the loop's first bar began on, so it can go on in phase; 0 when nothing was playing */
  start: number;
  parts: { track: number; notes: CapturedNote[] }[];
}

const BAR = 16;
const MAX_BARS = 4;
const fits = (bars: number) => bars === 1 || bars === 2 || bars === 4;

interface Placed { step: number; e: Played; nudge: number }

/** The notes of the last phrase: back from the last one until a pause of a bar (two, when there was a beat to rest against). */
function lastPhrase(all: Played[]): Played[] {
  const last = all[all.length - 1];
  if (!last) return [];
  const placed = last.step !== null;
  const list = all.filter((e) => e.run === last.run && (e.step !== null) === placed);
  const pause = BAR * last.stepSec * (placed ? 2 : 1);
  let from = list.length - 1;
  let start = list[from].t;
  while (from > 0 && start - (list[from - 1].t + (list[from - 1].held ?? 0)) <= pause) start = list[--from].t;
  return list.slice(from);
}

/**
 * The last phrase as a loop of 1, 2 or 4 bars. With the beat running, notes stay where they were heard against it;
 * without it, the first note is beat one and the project's tempo is the ruler. `poly` says whether notes of a
 * track may sound together; `snap` measures lengths
 * from the grid rather than from where the key went down. Every note keeps how far off its step it was. Null when nothing was played.
 */
export function capturePhrase(all: Played[], poly: (track: number) => boolean, snap: boolean): Captured | null {
  const phrase = lastPhrase(all);
  if (!phrase.length) return null;
  const t0 = phrase[0].t;
  let placed: Placed[] = phrase.map((e) => {
    if (e.step !== null) return { step: e.step, e, nudge: e.nudge };
    const x = (e.t - t0) / e.stepSec;
    return { step: Math.round(x), e, nudge: x - Math.round(x) };
  });
  const bar = (p: Placed) => Math.floor(p.step / BAR);
  let first = Math.min(...placed.map(bar));
  let last = Math.max(...placed.map(bar));
  // an upbeat in the last beat before the phrase belongs to the end of the loop, not to an empty bar of its own
  if (last > first && fits(last - first) && placed.every((p) => bar(p) !== first || p.step % BAR >= BAR - 4)) first++;
  // a closing note on the next downbeat is the loop coming round
  if (last > first && fits(last - first) && !fits(last - first + 1) && placed.every((p) => bar(p) !== last || p.step % BAR === 0)) last--;
  // longer than a clip can be: the most recent bars
  if (last - first + 1 > MAX_BARS) {
    first = last - MAX_BARS + 1;
    placed = placed.filter((p) => bar(p) >= first);
  }
  const span = last - first + 1;
  const bars = span <= 2 ? span : MAX_BARS;
  const loop = bars * BAR;
  const start = first * BAR;

  const inside = (p: Placed) => p.step >= start && p.step < start + loop;
  const parts = new Map<number, Map<number, CapturedNote>>();
  // notes folded in from outside go last and never push out one that was played there
  for (const p of [...placed.filter(inside), ...placed.filter((x) => !inside(x))]) {
    const { track } = p.e;
    const step = (((p.step - start) % loop) + loop) % loop;
    const row = parts.get(track) ?? new Map<number, CapturedNote>();
    parts.set(track, row);
    const len = p.e.held === null ? 1 : Math.min(loop - step, heldSteps(p.e.held, p.e.stepSec, p.nudge, !snap));
    const nudge = Math.max(-0.5, Math.min(0.5, p.nudge));
    const there = row.get(step);
    if (there && poly(track)) {
      there.notes = [...new Set([...there.notes, ...p.e.notes])].sort((a, b) => a - b);
      there.vel = Math.max(there.vel, p.e.vel);
      there.len = Math.max(there.len, len);
    } else if (!there || inside(p)) row.set(step, { step, notes: [...p.e.notes], vel: p.e.vel, nudge, len });
  }
  return {
    bars,
    start: phrase[0].step === null ? 0 : start,
    parts: [...parts].sort((a, b) => a[0] - b[0]).map(([track, row]) => ({ track, notes: [...row.values()].sort((a, b) => a.step - b.step) })),
  };
}
