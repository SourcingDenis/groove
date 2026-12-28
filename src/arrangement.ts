import { emptyStep, type ArrBlock, type ArrLoop, type Mark, type Pattern, type Project, type Step, type TrackKind } from './model';

/** Arrangement bars are 16 steps; the timeline is at most this long: over two minutes at any tempo up to 300. */
export const BAR_STEPS = 16;
export const MAX_BARS = 160;

export const blockEnd = (b: ArrBlock) => b.start + b.bars;
/** Bars the block's clip has run by song bar `bar`, counted from the clip's beginning. */
export const clipBar = (b: ArrBlock, bar: number) => bar - b.start + (b.from ?? 0);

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

/**
 * Splits the block that covers bar `at` in two at the start of that bar. The second half goes on in the clip where the
 * first one stops, so the song sounds as before. The same array when there is nothing to split.
 */
export function splitBlock(arr: ArrBlock[], track: number, at: number): ArrBlock[] {
  const b = blockAt(arr, track, at);
  if (!b || at <= b.start) return arr;
  const head = at - b.start;
  return sorted([...arr.filter((x) => x !== b), { ...b, bars: head }, { ...b, start: at, bars: b.bars - head, from: clipBar(b, at) }]);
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
 * in the current pass (before the loop's start when the loop begins inside the block). A block split off another begins
 * inside its clip: `started` is earlier by the bars it skips.
 */
export function arrangementAt(arr: ArrBlock[], trackCount: number, g: number, loop?: ArrLoop | null): ArrangementState {
  const lp = validLoop(loop);
  const from = lp ? lp.start : 0;
  const total = lp ? lp.bars : Math.max(1, arrBars(arr));
  const loopSteps = total * BAR_STEPS;
  const inLoop = g % loopSteps;
  return songAt(arr, trackCount, g, from * BAR_STEPS + inLoop);
}

/** What the timeline plays when its step `pos` falls on global step `g`. */
export function songAt(arr: ArrBlock[], trackCount: number, g: number, pos: number): ArrangementState {
  const bar = Math.floor(pos / BAR_STEPS);
  return {
    bar,
    tracks: Array.from({ length: trackCount }, (_, track) => {
      const b = blockAt(arr, track, bar);
      return b ? { scene: b.scene, started: g - pos - clipBar(b, 0) * BAR_STEPS } : { scene: null, started: 0 };
    }),
  };
}

/** Whether the song can be at step `pos`: before its end, or anywhere up to the end of the loop. */
const inSong = (arr: ArrBlock[], loop: ArrLoop | null, pos: number) =>
  pos >= 0 && (pos < Math.max(1, arrBars(arr)) * BAR_STEPS || (!!loop && pos < (loop.start + loop.bars) * BAR_STEPS));

/** The step Play starts the song from: bar `from` when one is chosen and is still there, else the loop's start, else the beginning. */
export function songStart(arr: ArrBlock[], loop: ArrLoop | null | undefined, from: number | null): number {
  const lp = validLoop(loop);
  if (from !== null && inSong(arr, lp, from * BAR_STEPS)) return from * BAR_STEPS;
  return lp ? lp.start * BAR_STEPS : 0;
}

/**
 * The step after `pos`. Reaching the loop's end goes back to its start, so a song started before the loop runs into it and
 * one started after it plays on; the end of the song goes back to the beginning.
 */
export function songNext(arr: ArrBlock[], loop: ArrLoop | null | undefined, pos: number): number {
  const lp = validLoop(loop);
  if (lp && pos + 1 === (lp.start + lp.bars) * BAR_STEPS) return lp.start * BAR_STEPS;
  return inSong(arr, lp, pos + 1) ? pos + 1 : 0;
}

/** The loop was changed, or bars were taken away, while the song was at `pos`: past the loop's end it goes in, on the same beat. */
export function songMoved(arr: ArrBlock[], loop: ArrLoop | null | undefined, pos: number): number {
  const lp = validLoop(loop);
  if (lp && pos >= (lp.start + lp.bars) * BAR_STEPS) return lp.start * BAR_STEPS + (pos % BAR_STEPS);
  return inSong(arr, lp, pos) ? pos : pos % BAR_STEPS;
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

// --- arranging by subtraction (after "Making Music", D. DeSantis: maximal density, formal skeletons, layering) ---

/** The scene a track takes its clip from: `scene` when it holds one there, else the first scene that does; -1 = none. */
export function sceneFor(p: Pick<Project, 'patterns'>, track: number, scene: number): number {
  if (p.patterns[scene]?.has[track]) return scene;
  return p.patterns.findIndex((pt) => pt.has[track]);
}

/**
 * Maximal density: every track that has a clip anywhere plays through bars 0..bars at once (from `scene`
 * where it has a clip there). The rest of the work is taking things away.
 */
export function fillAll(p: Pick<Project, 'patterns' | 'tracks'>, scene: number, bars: number): ArrBlock[] {
  const n = Math.max(1, Math.min(MAX_BARS, Math.round(bars)));
  return p.tracks.flatMap((_, track) => {
    const s = sceneFor(p, track, scene);
    return s < 0 ? [] : [{ track, scene: s, start: 0, bars: n }];
  });
}

/** Cuts bars [from, to) out of a track's blocks: blocks are trimmed, or split around the hole. */
export function eraseRange(arr: ArrBlock[], track: number, from: number, to: number): ArrBlock[] {
  const a = Math.max(0, Math.min(from, to));
  const b = Math.min(MAX_BARS, Math.max(from, to));
  if (b <= a) return arr;
  const out: ArrBlock[] = [];
  for (const o of arr) {
    if (o.track !== track || blockEnd(o) <= a || o.start >= b) { out.push(o); continue; }
    if (o.start < a) out.push({ ...o, bars: a - o.start });
    if (blockEnd(o) > b) out.push({ ...o, start: b, bars: blockEnd(o) - b });
  }
  return sorted(out);
}

export type FormId = 'song' | 'dance' | 'arc';
/** Section names and their share of the whole. */
export const FORMS: Record<FormId, [string, number][]> = {
  song: [['Intro', 1], ['Verse', 1], ['Chorus', 1], ['Verse', 1], ['Chorus', 1], ['Bridge', 1], ['Chorus', 1], ['Outro', 1]],
  dance: [['Intro', 2], ['Build', 2], ['Drop', 4], ['Break', 2], ['Build', 2], ['Drop', 2], ['Outro', 2]],
  arc: [['Exposition', 3], ['Climax', 3], ['Resolution', 2]],
};

/**
 * Markers for a form over `bars` bars. Sections are whole multiples of 4 bars where the length allows
 * (else whole bars); the last section takes what is left. Every marker starts on its own bar.
 */
export function skeleton(form: FormId, bars: number): Mark[] {
  const total = Math.max(1, Math.min(MAX_BARS, Math.round(bars)));
  const parts = FORMS[form];
  const weight = parts.reduce((s, [, w]) => s + w, 0);
  const unit = total >= parts.length * 4 ? 4 : 1;
  const out: Mark[] = [];
  let at = 0;
  parts.forEach(([label, w], i) => {
    if (at >= total) return;
    out.push({ bar: at, label });
    if (i === parts.length - 1) return;
    const len = Math.max(1, Math.round((total * w) / weight / unit)) * unit;
    at = Math.min(total, at + len);
  });
  return out;
}

/** Order tracks come in for a layering form: the pulse first, the top line last. */
const ENTRY: Record<TrackKind, number> = { kick: 0, hat: 1, bass: 2, snare: 3, chord: 4, sampler: 5, lead: 6, bell: 7 };

/**
 * A layering form: the tracks that have a clip come in one at a time every `every` bars (pulse first),
 * all play in the middle, then leave in reverse order (last in, first out) so the track ends as it began.
 * `every` shrinks so the whole thing fits in `bars`.
 */
export function layering(p: Pick<Project, 'patterns' | 'tracks'>, scene: number, bars: number, every = 4): ArrBlock[] {
  const total = Math.max(1, Math.min(MAX_BARS, Math.round(bars)));
  const ts = p.tracks
    .map((t, i) => ({ i, s: sceneFor(p, i, scene), rank: ENTRY[t.kind] ?? 9 }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.rank - b.rank || a.i - b.i);
  if (!ts.length) return [];
  const step = Math.max(1, Math.min(every, Math.floor(total / (2 * ts.length))));
  return sorted(
    ts.flatMap(({ i, s }, k) => {
      const start = k * step;
      const end = total - k * step;
      return end > start ? [{ track: i, scene: s, start, bars: end - start }] : [];
    }),
  );
}

/** Sorted, one marker per bar (a later one replaces an earlier one on the same bar), inside the timeline. */
export function cleanMarks(marks: Mark[]): Mark[] {
  const by = new Map<number, string>();
  for (const m of marks) {
    const bar = Math.round(m.bar);
    const label = m.label.trim().slice(0, 40);
    if (bar >= 0 && bar < MAX_BARS && label) by.set(bar, label);
  }
  return [...by].map(([bar, label]) => ({ bar, label })).sort((a, b) => a.bar - b.bar);
}

// --- finishing: endings and one-off events ---

/** The blocks that play in `bar`. */
export const blocksAt = (arr: ArrBlock[], bar: number): ArrBlock[] => arr.filter((b) => bar >= b.start && bar < blockEnd(b));

/**
 * The 16 steps a clip plays in the `k`-th bar since its beginning (`clipBar`): it loops on its own
 * length `n`, so a 3-bar clip or a 12-step one comes out right.
 */
export function barOfClip(row: Step[], n: number, k: number): Step[] {
  const len = Math.max(1, Math.min(n, row.length));
  const from = (k * BAR_STEPS) % len;
  return Array.from({ length: BAR_STEPS }, (_, i) => {
    const s = row[(from + i) % len] ?? emptyStep();
    return { ...s, notes: [...s.notes], locks: s.locks ? { ...s.locks } : undefined };
  });
}

/** A last chord: only the first hit of the bar, on the downbeat, a melodic note ringing through the bar. */
export function stopHit(bar: Step[], melodic: boolean): Step[] {
  const first = bar.findIndex((s) => s.on);
  const out = Array.from({ length: BAR_STEPS }, emptyStep);
  if (first < 0) return out;
  const s = bar[first];
  out[0] = { ...s, notes: [...s.notes], nudge: 0, played: undefined, prob: 1, cond: undefined, every: undefined, ratchet: 1, slide: undefined, accent: true, len: melodic ? BAR_STEPS : s.len };
  return out;
}

/** Leaving order for a strip-down ending: the top line first, the pulse last. */
export function leavingOrder(tracks: { track: number; kind: TrackKind }[]): number[] {
  return [...tracks].sort((a, b) => (ENTRY[b.kind] ?? 9) - (ENTRY[a.kind] ?? 9) || b.track - a.track).map((t) => t.track);
}

/**
 * A strip-down ending after bar `at`: every track that was playing goes on, and one leaves every `every`
 * bars (top line first) until only the pulse is left, which plays `every` bars on its own.
 */
export function stripDown(arr: ArrBlock[], tracks: { track: number; kind: TrackKind; scene: number }[], at: number, every = 1): ArrBlock[] {
  const order = leavingOrder(tracks);
  let out = arr;
  order.forEach((track, k) => {
    const scene = tracks.find((t) => t.track === track)!.scene;
    const bars = Math.min(MAX_BARS - at, (k + 1) * every);
    if (bars >= 1) out = placeBlock(out, { track, scene, start: at, bars });
  });
  return out;
}

/** The first scene with no clip at all, or -1. */
export const emptyScene = (patterns: Pattern[]): number => patterns.findIndex((pt) => pt.has.every((h) => !h));
