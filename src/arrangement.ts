import type { ArrBlock, ArrLoop, Pattern, Project } from './model';

/** Arrangement bars are 16 steps; the timeline is at most this long. */
export const BAR_STEPS = 16;
export const MAX_BARS = 64;

export const blockEnd = (b: ArrBlock) => b.start + b.bars;

/** Length of the arrangement in bars (the end of the last block). 0 when empty. */
export function arrBars(arr: ArrBlock[]): number {
  return arr.reduce((m, b) => Math.max(m, blockEnd(b)), 0);
}

/** The block of this track that covers `bar`, if any. */
export function blockAt(arr: ArrBlock[], track: number, bar: number): ArrBlock | undefined {
  return arr.find((b) => b.track === track && bar >= b.start && bar < blockEnd(b));
}

/** Bars a clip takes when played once: its own length, rounded up to whole bars. */
export function clipBars(pattern: Pattern | undefined, track: number): number {
  if (!pattern) return 1;
  return Math.max(1, Math.ceil(Math.min(pattern.trackLen[track] ?? pattern.length, pattern.length) / BAR_STEPS));
}

const sorted = (arr: ArrBlock[]) => [...arr].sort((a, b) => a.track - b.track || a.start - b.start);

/**
 * Puts a block on its track, overwriting whatever it covers: blocks it overlaps are trimmed, or split
 * in two when the new one lands in the middle. The block is clamped into 0..MAX_BARS.
 */
export function placeBlock(arr: ArrBlock[], block: ArrBlock): ArrBlock[] {
  const start = Math.max(0, Math.min(MAX_BARS - 1, Math.round(block.start)));
  const bars = Math.max(1, Math.min(MAX_BARS - start, Math.round(block.bars)));
  const nb: ArrBlock = { ...block, start, bars };
  const out: ArrBlock[] = [];
  for (const o of arr) {
    if (o.track !== nb.track || blockEnd(o) <= nb.start || o.start >= blockEnd(nb)) { out.push(o); continue; }
    if (o.start < nb.start) out.push({ ...o, bars: nb.start - o.start });
    if (blockEnd(o) > blockEnd(nb)) out.push({ ...o, start: blockEnd(nb), bars: blockEnd(o) - blockEnd(nb) });
  }
  out.push(nb);
  return sorted(out);
}

/** Moves the block at (track, start) by `delta` bars. */
export function moveBlock(arr: ArrBlock[], track: number, start: number, delta: number): ArrBlock[] {
  const b = arr.find((x) => x.track === track && x.start === start);
  if (!b) return arr;
  const to = Math.max(0, Math.min(MAX_BARS - b.bars, b.start + delta));
  if (to === b.start) return arr;
  return placeBlock(arr.filter((x) => x !== b), { ...b, start: to });
}

/** Changes the length of the block at (track, start); a longer block takes over what follows. */
export function resizeBlock(arr: ArrBlock[], track: number, start: number, bars: number): ArrBlock[] {
  const b = arr.find((x) => x.track === track && x.start === start);
  if (!b) return arr;
  return placeBlock(arr.filter((x) => x !== b), { ...b, bars });
}

export function removeBlock(arr: ArrBlock[], track: number, start: number): ArrBlock[] {
  return arr.filter((b) => !(b.track === track && b.start === start));
}

/** Drops blocks whose scene no longer exists or holds no clip for the track. */
export function validBlocks(arr: ArrBlock[], patterns: Pattern[]): ArrBlock[] {
  return arr.filter((b) => !!patterns[b.scene]);
}

/**
 * Old projects had a song chain (scenes with repeats). Each entry becomes a stretch of blocks, one per
 * track that has a clip in that scene, as long as the scene's bar times its repeats.
 */
export function arrFromSong(song: { pattern: number; repeats: number }[], p: Pick<Project, 'patterns' | 'tracks'>): ArrBlock[] {
  let bar = 0;
  let arr: ArrBlock[] = [];
  for (const e of song) {
    const pt = p.patterns[e.pattern];
    if (!pt) continue;
    const bars = Math.max(1, Math.ceil(pt.length / BAR_STEPS)) * Math.max(1, e.repeats);
    if (bar >= MAX_BARS) break;
    p.tracks.forEach((_, track) => {
      if (pt.has?.[track]) arr = placeBlock(arr, { track, scene: e.pattern, start: bar, bars });
    });
    bar += bars;
  }
  return arr;
}

export interface ArrangementState {
  /** bar of the loop being played (0-based) */
  bar: number;
  /** per track: the scene whose clip plays and the global step that clip started on; null scene = silent */
  tracks: { scene: number | null; started: number }[];
}

/** The loop range if it is usable (inside the timeline, at least a bar), else null. */
export function validLoop(loop: ArrLoop | null | undefined): ArrLoop | null {
  if (!loop) return null;
  const start = Math.max(0, Math.min(MAX_BARS - 1, Math.round(loop.start)));
  const bars = Math.max(0, Math.min(MAX_BARS - start, Math.round(loop.bars)));
  return bars >= 1 ? { start, bars } : null;
}

/** The loop between two bars that were dragged across, in either direction (both included). */
export const loopBetween = (a: number, b: number): ArrLoop => ({ start: Math.min(a, b), bars: Math.abs(a - b) + 1 });

/**
 * What the timeline plays at global step `g`. The arrangement loops over its own length, or over `loop`
 * when one is set. A clip restarts at the beginning of its block, so `started` is the block's first step
 * in the current pass (before the loop's start when the loop begins inside the block).
 */
export function arrangementAt(arr: ArrBlock[], trackCount: number, g: number, loop?: ArrLoop | null): ArrangementState {
  const lp = validLoop(loop);
  const from = lp ? lp.start : 0;
  const total = lp ? lp.bars : Math.max(1, arrBars(arr));
  const loopSteps = total * BAR_STEPS;
  const inLoop = g % loopSteps;
  const base = g - inLoop - from * BAR_STEPS;
  const bar = from + Math.floor(inLoop / BAR_STEPS);
  return {
    bar,
    tracks: Array.from({ length: trackCount }, (_, track) => {
      const b = blockAt(arr, track, bar);
      return b ? { scene: b.scene, started: base + b.start * BAR_STEPS } : { scene: null, started: 0 };
    }),
  };
}

/**
 * Recording Session launches: `scene` played on `track` during `bar`. The block that ends right there with
 * the same scene grows by a bar; anything else starts a one-bar block (overwriting what was under it).
 */
export function recordBar(arr: ArrBlock[], track: number, scene: number, bar: number): ArrBlock[] {
  if (bar < 0 || bar >= MAX_BARS) return arr;
  const cur = blockAt(arr, track, bar);
  // already covered by a block of this scene (grown earlier in this take, or an older one): keep it
  if (cur && cur.scene === scene) return arr;
  const prev = arr.find((b) => b.track === track && blockEnd(b) === bar && b.scene === scene);
  if (prev) return placeBlock(arr.filter((b) => b !== prev), { ...prev, bars: prev.bars + 1 });
  return placeBlock(arr, { track, scene, start: bar, bars: 1 });
}
