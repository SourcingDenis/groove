import { arrBars, BAR_STEPS, blockAt, blockEnd, cleanMarks, eraseRange, MAX_BARS, placeBlock } from './arrangement';
import { cleanRisers } from './risers';
import type { Riser } from './model';
import type { ArrBlock, ArrLoop, Mark, Project } from './model';

/**
 * The phone's view of the song: parts one under another instead of a timeline. Nothing new is stored. A part is the
 * stretch between two neighbouring edges (a block's start or end, or a section marker), so inside a part every track
 * plays one clip or nothing. The edits below change whole parts and close the gap or make the room for them.
 */
export interface Part {
  start: number;
  bars: number;
  /** the section marker on its first bar, if there is one */
  label: string | null;
  /** the scene most of its tracks play, -1 = silence */
  scene: number;
  /** per track: the scene its clip comes from, null = silent */
  clips: (number | null)[];
}

type Song = Pick<Project, 'arr' | 'marks' | 'risers' | 'arrLoop' | 'patterns' | 'tracks'>;
/** What an edit leaves on the timeline (`Store.arrSetSong` writes it as one undo step). */
export interface SongEdit { arr: ArrBlock[]; marks: Mark[]; arrLoop: ArrLoop | null; risers?: Riser[] }
/** full: over the timeline's end · empty: the scene has no clips · last: the song would lose its last part · same: nothing to change */
export type PartError = 'full' | 'empty' | 'last' | 'same';

export const partEnd = (x: Part) => x.start + x.bars;

export function parts(p: Song): Part[] {
  const total = arrBars(p.arr);
  if (!total) return [];
  const marks = new Map((p.marks ?? []).map((m) => [m.bar, m.label]));
  const edges = [...new Set([0, total, ...p.arr.flatMap((b) => [b.start, blockEnd(b)]), ...marks.keys()])]
    .filter((x) => x <= total)
    .sort((a, b) => a - b);
  return edges.slice(0, -1).map((start, i) => {
    const clips = p.tracks.map((_, t) => blockAt(p.arr, t, start)?.scene ?? null);
    const count = new Map<number, number>();
    for (const s of clips) if (s !== null) count.set(s, (count.get(s) ?? 0) + 1);
    const scene = [...count].reduce((best, x) => (x[1] > best[1] ? x : best), [-1, 0])[0];
    return { start, bars: edges[i + 1] - start, label: marks.get(start) ?? null, scene, clips };
  });
}

/** The loop belongs to bars: an edit that changes bars before its end leaves it pointing at other music, so it goes. */
const keepLoop = (loop: ArrLoop | null | undefined, from: number) => (loop && from >= loop.start + loop.bars ? { ...loop } : null);

/** Takes bars [from, to) out and closes the gap. `join` keeps a block that runs across them in one piece. */
function cut(arr: ArrBlock[], from: number, to: number, join: boolean): ArrBlock[] {
  const n = to - from;
  return arr.flatMap((o) => {
    const head = Math.max(0, Math.min(blockEnd(o), from) - o.start);
    const tail = Math.max(0, blockEnd(o) - Math.max(o.start, to));
    if (join && head && tail) return [{ ...o, bars: head + tail }];
    const out: ArrBlock[] = [];
    if (head) out.push({ ...o, bars: head });
    if (tail) out.push({ ...o, start: Math.max(o.start, to) - n, bars: tail });
    return out;
  });
}
const cutMarks = (marks: Mark[], from: number, to: number) =>
  marks.filter((m) => m.bar < from || m.bar >= to).map((m) => (m.bar >= to ? { ...m, bar: m.bar - (to - from) } : m));

const cutRisers = (risers: Riser[], from: number, to: number) =>
  risers.filter((r) => r.bar < from || r.bar >= to).map((r) => (r.bar >= to ? { ...r, bar: r.bar - (to - from) } : r));

/** Makes room for `n` bars at `at` and puts `blocks` and `marks` (counted from 0) there; a block running across is split. */
function insert(p: Song, at: number, n: number, blocks: ArrBlock[], marks: Mark[], risers: Riser[] = []): SongEdit | PartError {
  const total = arrBars(p.arr);
  if (total + n > MAX_BARS) return 'full';
  const arr = p.arr.flatMap((o) => {
    if (blockEnd(o) <= at) return [{ ...o }];
    if (o.start >= at) return [{ ...o, start: o.start + n }];
    return [{ ...o, bars: at - o.start }, { ...o, start: at + n, bars: blockEnd(o) - at }];
  });
  const old = p.marks ?? [];
  // markers waiting past the end of the song would cut the new part in pieces
  const rest = at >= total ? old.filter((m) => m.bar < at || m.bar >= at + n) : old.map((m) => (m.bar >= at ? { ...m, bar: m.bar + n } : m));
  return {
    arr: blocks.reduce((a, b) => placeBlock(a, { ...b, start: b.start + at }), arr),
    marks: cleanMarks([...rest, ...marks.map((m) => ({ ...m, bar: m.bar + at }))]),
    arrLoop: keepLoop(p.arrLoop, at),
    risers: cleanRisers([...(p.risers ?? []).map((r) => (r.bar >= at ? { ...r, bar: r.bar + n } : r)), ...risers.map((r) => ({ ...r, bar: r.bar + at }))]),
  };
}

/** The blocks of a part, counted from its first bar. */
const blocksOf = (x: Part): ArrBlock[] =>
  x.clips.flatMap((scene, track) => (scene === null ? [] : [{ track, scene, start: 0, bars: x.bars }]));
/** Its marker; silence has no edges of its own, so it always gets one. */
const marksOf = (x: Part, silence: string): Mark[] =>
  x.label !== null ? [{ bar: 0, label: x.label }] : x.scene < 0 ? [{ bar: 0, label: silence }] : [];

/** The risers that end inside a part, counted from its first bar. */
const risersOf = (p: Song, x: Part): Riser[] =>
  (p.risers ?? []).filter((r) => r.bar >= x.start && r.bar < partEnd(x)).map((r) => ({ ...r, bar: r.bar - x.start }));

/** A scene as a new part before bar `at` (the song's length = at the end), as long as the scene. */
export function insertScene(p: Song, scene: number, at: number): SongEdit | PartError {
  const pt = p.patterns[scene];
  const tracks = p.tracks.map((_, t) => t).filter((t) => pt?.has[t]);
  if (!tracks.length) return 'empty';
  const bars = Math.max(1, Math.ceil(pt.length / BAR_STEPS));
  return insert(p, at, bars, tracks.map((track) => ({ track, scene, start: 0, bars })), []);
}

/** The part again, right after itself. */
export function duplicatePart(p: Song, i: number, silence = 'Silence'): SongEdit | PartError {
  const x = parts(p)[i];
  if (!x) return 'same';
  return insert(p, partEnd(x), x.bars, blocksOf(x), marksOf(x, silence), risersOf(p, x));
}

/** Takes the part out; what follows moves up. */
export function removePart(p: Song, i: number): SongEdit | PartError {
  const x = parts(p)[i];
  if (!x) return 'same';
  return {
    arr: cut(p.arr, x.start, partEnd(x), false),
    marks: cutMarks(p.marks ?? [], x.start, partEnd(x)),
    risers: cutRisers(p.risers ?? [], x.start, partEnd(x)),
    arrLoop: keepLoop(p.arrLoop, x.start),
  };
}

/** Puts part `i` in place `to` of the list. */
export function movePart(p: Song, i: number, to: number, silence = 'Silence'): SongEdit | PartError {
  const all = parts(p);
  const x = all[i];
  if (!x || to === i || to < 0 || to >= all.length) return 'same';
  const target = to > i ? partEnd(all[to]) - x.bars : all[to].start;
  const without = removePart(p, i) as SongEdit;
  const r = insert({ ...p, ...without }, target, x.bars, blocksOf(x), marksOf(x, silence), risersOf(p, x));
  if (typeof r === 'string') return r;
  // silence cannot be the last part: the song ends with its last block
  if (arrBars(r.arr) !== arrBars(p.arr)) return 'last';
  return { ...r, arrLoop: keepLoop(p.arrLoop, Math.min(x.start, target)) };
}

/** The next length for − and +: bar by bar up to 4, then in fours. */
export function stepBars(bars: number, dir: 1 | -1): number {
  if (dir > 0) return bars < 4 ? bars + 1 : (Math.floor(bars / 4) + 1) * 4;
  return bars <= 4 ? Math.max(1, bars - 1) : (Math.ceil(bars / 4) - 1) * 4;
}

/** Makes the part longer (its clips go on) or shorter (bars go from its end); what follows moves along. */
export function resizePart(p: Song, i: number, bars: number): SongEdit | PartError {
  const x = parts(p)[i];
  const want = Math.max(1, Math.round(bars));
  if (!x || want === x.bars) return 'same';
  const end = partEnd(x);
  const n = want - x.bars;
  if (n < 0) {
    // a riser into the part's end stays at its end
    const risers = (p.risers ?? []).map((r) => (r.bar === end - 1 ? { ...r, bar: end + n - 1 } : r));
    const kept = risers.filter((r) => r.bar < end + n || r.bar >= end);
    return { arr: cut(p.arr, end + n, end, true), marks: cutMarks(p.marks ?? [], end + n, end), arrLoop: keepLoop(p.arrLoop, end + n), risers: cleanRisers(cutRisers(kept, end + n, end)) };
  }
  const total = arrBars(p.arr);
  if (total + n > MAX_BARS) return 'full';
  return {
    arr: p.arr.map((o) => (o.start >= end ? { ...o, start: o.start + n } : blockEnd(o) >= end ? { ...o, bars: o.bars + n } : { ...o })),
    marks: cleanMarks((p.marks ?? []).map((m) => (m.bar >= end ? { ...m, bar: m.bar + n } : m))),
    arrLoop: keepLoop(p.arrLoop, end),
    risers: cleanRisers((p.risers ?? []).map((r) => (r.bar >= end - 1 ? { ...r, bar: r.bar + n } : r))),
  };
}

export function renamePart(p: Song, i: number, label: string): SongEdit | PartError {
  const x = parts(p)[i];
  if (!x || !label.trim() || label.trim() === x.label) return 'same';
  return { arr: p.arr, marks: cleanMarks([...(p.marks ?? []), { bar: x.start, label }]), arrLoop: p.arrLoop ?? null };
}

/** The scene a tap switches an instrument on with: the part's own when it has a clip there, else the first that has; -1 = no clips. */
export function cellScene(p: Song, x: Part, tracks: number[]): number {
  const has = (s: number) => tracks.some((t) => p.patterns[s]?.has[t]);
  return x.scene >= 0 && has(x.scene) ? x.scene : p.patterns.findIndex((_, s) => has(s));
}

/**
 * What an instrument (all its tracks) plays in part `i`: the clips of `scene`, or nothing (null). The part keeps its
 * edges even when they came from the very blocks that go: markers named by `name` hold them.
 */
export function setCell(p: Song, i: number, tracks: number[], scene: number | null, name: (x: Part) => string): SongEdit | PartError {
  const all = parts(p);
  const x = all[i];
  if (!x) return 'same';
  const end = partEnd(x);
  const add = scene === null ? [] : tracks.filter((t) => p.patterns[scene]?.has[t]);
  if (scene !== null && !add.length) return 'empty';
  if (tracks.every((t) => x.clips[t] === (add.includes(t) ? scene : null))) return 'same';
  let arr = tracks.reduce((a, t) => eraseRange(a, t, x.start, end), p.arr);
  arr = add.reduce((a, track) => placeBlock(a, { track, scene: scene!, start: x.start, bars: x.bars }), arr);
  if (arrBars(arr) < arrBars(p.arr)) return 'last';
  const marks = [...(p.marks ?? [])];
  for (const e of [x, all[i + 1]]) if (e && e.start > 0 && e.label === null) marks.push({ bar: e.start, label: name(e) });
  return { arr, marks: cleanMarks(marks), arrLoop: p.arrLoop ?? null };
}
