import { blockAt, blockEnd, cleanMarks, BAR_STEPS, barOfClip, emptyScene, placeBlock } from '../arrangement';
import { setPoint, valueAt } from '../automation';
import { emptyPattern, emptyStep, type ArrBlock, isMelodic, LENGTHS, type Mark, type Pattern, type Project, type Step, type TrackKind } from '../model';
import { type Part, partEnd, parts } from '../parts';
import { setTimbre } from '../timbre';

/**
 * The commands of the Board that write: a part gets denser or sparser, or builds up to the next one. Only that part changes.
 * A clip that plays elsewhere too is copied into a scene of the part's own first. Pure: the store writes the result as one undo step.
 */
export interface Change { scenes: { scene: number; pattern: Pattern }[]; arr: ArrBlock[]; marks: Mark[] }
/** same: nothing left to change · scene: no empty scene to put the copies in */
export type No = 'same' | 'scene';
type Song = Pick<Project, 'arr' | 'marks' | 'arrLoop' | 'patterns' | 'tracks'>;

const copy = (s: Step): Step => ({ ...s, notes: [...s.notes], locks: s.locks ? { ...s.locks } : undefined });
const length = (s: Step) => Math.max(1, s.len ?? 1);
/** how much a 16th carries the bar: 4 the first beat … 0 between the eighths */
export const beatWeight = (i: number) => (i % 16 === 0 ? 4 : i % 8 === 0 ? 3 : i % 4 === 0 ? 2 : i % 2 === 0 ? 1 : 0);
/** the hits of every bar of a clip */
const bars = (row: Step[], n: number) =>
  Array.from({ length: Math.ceil(n / BAR_STEPS) }, (_, b) => Array.from({ length: Math.min(BAR_STEPS, n - b * BAR_STEPS) }, (_, i) => b * BAR_STEPS + i).filter((i) => row[i]?.on));

/**
 * About a quarter more hits, at the same places in every bar. The kick stays (it is the floor), a sampler too (its slices are a
 * recording); a snare gets quiet ghost notes and keeps its beat; the others fill the strongest free places with the note before.
 * Null when nothing fits.
 */
export function denserRow(row: Step[], n: number, kind: TrackKind, rng: () => number): Step[] | null {
  if (kind === 'kick' || kind === 'sampler') return null;
  const hits = Array.from({ length: n }, (_, i) => i).filter((i) => row[i]?.on);
  if (!hits.length) return null;
  const taken = new Set<number>();
  for (const i of hits) for (let k = 0; k < (isMelodic(kind) ? length(row[i]) : 1); k++) taken.add((i + k) % n);
  const order = Array.from({ length: BAR_STEPS }, (_, i) => ({ i, v: (kind === 'snare' ? -beatWeight(i) : beatWeight(i)) + rng() * 0.9 })).sort((a, b) => b.v - a.v).map((x) => x.i);
  const out = row.map(copy);
  let any = false;
  bars(row, n).forEach((own, b) => {
    let left = own.length ? Math.max(1, Math.round(own.length / 4)) : 0;
    for (const i of order) {
      const at = b * BAR_STEPS + i;
      if (!left) break;
      if (at >= n || taken.has(at) || (kind === 'snare' && beatWeight(i) > 1)) continue;
      const from = row[[...hits].reverse().find((h) => h < at) ?? hits[hits.length - 1]];
      const vel = kind === 'snare' ? 0.3 : Math.round(Math.min(1, Math.max(0.2, from.vel * 0.75)) * 100) / 100;
      out[at] = { ...copy(from), vel, len: undefined, slide: undefined, accent: undefined, nudge: 0, played: undefined, ratchet: 1 };
      left--;
      any = true;
    }
  });
  return any ? out : null;
}

/** About a third fewer: the weakest places of every bar go first. Every bar keeps a hit, kick and snare keep the beats. Null when nothing more can go. */
export function sparserRow(row: Step[], n: number, kind: TrackKind): Step[] | null {
  if (kind === 'sampler') return null;
  const out = row.map(copy);
  let any = false;
  for (const own of bars(row, n)) {
    const drum = kind === 'kick' || kind === 'snare';
    const can = own.filter((i) => !drum || beatWeight(i) < 2).sort((a, b) => beatWeight(a) + row[a].vel - beatWeight(b) - row[b].vel || b - a);
    const count = Math.min(can.length, own.length - 1, Math.max(1, Math.round(own.length / 3)));
    for (const i of can.slice(0, Math.max(0, count))) { out[i] = emptyStep(); any = true; }
  }
  return any ? out : null;
}

const audible = (p: Song) => p.tracks.map((t) => !t.muted && (t.solo || !p.tracks.some((x) => x.solo)));
const pad = (row: Step[], n: number) => (row.length >= n ? row : [...row, ...Array.from({ length: n - row.length }, emptyStep)]);

/** Puts new clips over bars [from, to): into a scene that plays nowhere else, or into an empty one. */
function place(p: Song, from: number, to: number, name: string, clips: { track: number; row: Step[]; n: number; auto: NonNullable<Pattern['auto']>; timbre?: NonNullable<Pattern['timbre']>[number] }[], fresh: boolean): Change | No {
  const need = Math.max(...clips.map((c) => c.n));
  const own = fresh ? -1 : p.patterns.findIndex((pt, s) =>
    pt.length >= need && p.arr.some((b) => b.scene === s) && p.arr.every((b) => b.scene !== s || (b.start >= from && blockEnd(b) <= to))
    && clips.every((c) => !pt.has[c.track]));
  const scene = own >= 0 ? own : emptyScene(p.patterns);
  if (scene < 0) return 'scene';
  const pattern = own >= 0 ? structuredClone(p.patterns[own]) : emptyPattern(name, p.tracks.length, LENGTHS.find((l) => l >= need) ?? need);
  let arr = p.arr;
  for (const { track, row, n, auto } of clips) {
    pattern.steps[track] = pad(row, pattern.length);
    pattern.trackLen[track] = n;
    pattern.has[track] = true;
    setTimbre(pattern, track, clips.find((c) => c.track === track)!.timbre, p.tracks.length);
    pattern.auto = [...(pattern.auto ?? []).filter((e) => e.track !== track), ...auto];
    arr = placeBlock(arr, { track, scene, start: from, bars: to - from });
  }
  if (!pattern.auto?.length) delete pattern.auto;
  return { scenes: [{ scene, pattern }], arr, marks: p.marks ?? [] };
}

/** The clip a track plays in a part, begun where the part finds it; its curves turn along. */
function clipOf(p: Song, x: Part, track: number) {
  const b = blockAt(p.arr, track, x.start)!;
  const pt = p.patterns[b.scene];
  const n = Math.min(pt.trackLen[track] ?? pt.length, pt.steps[track].length);
  const off = ((x.start - b.start) * BAR_STEPS) % n;
  const row = Array.from({ length: n }, (_, i) => copy(pt.steps[track][(i + off) % n]));
  const auto = (pt.auto ?? []).filter((e) => e.track === track && e.points.length).map((e) => {
    if (!off) return structuredClone(e);
    let points = e.points.filter((q) => q.t < n).map((q) => ({ t: (q.t - off + n) % n, v: q.v }));
    points = setPoint(points.sort((a, c) => a.t - c.t), 0, valueAt(e.points, off)!);
    return { ...e, points };
  });
  return { track, scene: b.scene, row, n, auto, timbre: structuredClone(pt.timbre?.[track] ?? null) };
}

type Op = (row: Step[], n: number, kind: TrackKind) => Step[] | null;

/** `op` over every clip heard in part `i` of the song. */
export function changePart(p: Song, i: number, op: Op, name: string): Change | No {
  const x = parts(p)[i];
  if (!x) return 'same';
  const heard = audible(p), end = partEnd(x);
  const scenes = new Map<number, Pattern>();
  const moved: Parameters<typeof place>[4] = [];
  x.clips.forEach((scene, track) => {
    if (scene === null || !heard[track] || !p.patterns[scene]?.has[track]) return;
    const clip = clipOf(p, x, track);
    if (p.arr.every((b) => b.scene !== scene || b.track !== track || (b.start >= x.start && blockEnd(b) <= end))) {
      // it plays only here: it can change where it is
      const pt = scenes.get(scene) ?? structuredClone(p.patterns[scene]);
      const row = op(pt.steps[track], clip.n, p.tracks[track].kind);
      if (row) { pt.steps[track] = row; scenes.set(scene, pt); }
      return;
    }
    const row = op(clip.row, clip.n, p.tracks[track].kind);
    if (row) moved.push({ track, row, n: clip.n, auto: clip.auto, timbre: clip.timbre });
  });
  const here = [...scenes].map(([scene, pattern]) => ({ scene, pattern }));
  if (!moved.length) return here.length ? { scenes: here, arr: p.arr, marks: p.marks ?? [] } : 'same';
  const changed = { ...p, patterns: p.patterns.map((pt, s) => scenes.get(s) ?? pt) };
  const put = place(changed, x.start, end, name, moved, false);
  if (typeof put === 'string') return put;
  return { ...put, scenes: [...here.filter((h) => h.scene !== put.scenes[0].scene), ...put.scenes] };
}

/** The same over a whole scene (Session). */
export function changeScene(p: Song, scene: number, op: Op): Change | No {
  const pt = p.patterns[scene] && structuredClone(p.patterns[scene]);
  if (!pt) return 'same';
  const heard = audible(p);
  let any = false;
  pt.steps.forEach((row, t) => {
    const next = pt.has[t] && heard[t] ? op(row, Math.min(pt.trackLen[t] ?? pt.length, row.length), p.tracks[t].kind) : null;
    if (next) { pt.steps[t] = next; any = true; }
  });
  return any ? { scenes: [{ scene, pattern: pt }], arr: p.arr, marks: p.marks ?? [] } : 'same';
}

/** how many bars a part of this length builds up for */
export const buildBars = (n: number) => (n >= 8 ? 4 : n >= 3 ? 2 : 1);

/**
 * The last bars of part `i` build up to the next: a snare (else a hat) rolls in quarters, eighths and sixteenths, louder all the
 * way; the notes open up and go into the reverb; kick and bass are silent in the last bar, or in half of the only one.
 */
export function buildUp(p: Song, i: number, name: string): Change | No {
  const x = parts(p)[i];
  // the part after it is the build-up it was given
  if (!x || (p.marks ?? []).some((m) => m.bar === partEnd(x) && m.label === name)) return 'same';
  const n = buildBars(x.bars), end = partEnd(x), from = end - n;
  const steps = n * BAR_STEPS;
  const heard = audible(p);
  const drum = (kind: TrackKind) => p.tracks.flatMap((t, k) => (t.kind === kind && heard[k] && p.patterns.some((pt) => pt.has[k]) ? [k] : []));
  const first = (list: number[]) => list.find((t) => x.clips[t] !== null) ?? list[0];
  const roll = first(drum('snare')) ?? first(drum('hat'));
  const clips: Parameters<typeof place>[4] = [];
  if (roll !== undefined) {
    const last = x.clips[roll] === null ? null : clipOf(p, { ...x, start: end - 1 }, roll);
    // it rolls already
    if (last && barOfClip(last.row, last.n, 0).filter((s) => s.on).length >= 12) return 'same';
    const like = p.patterns.flatMap((pt) => (pt.has[roll] ? pt.steps[roll].filter((s) => s.on) : []))[0];
    const row = Array.from({ length: steps }, (_, k) => {
      const at = k / steps;
      const every = at < 0.5 ? 4 : at < 0.75 ? 2 : 1;
      return k % every ? emptyStep() : { ...emptyStep(), on: true, notes: [...(like?.notes ?? [])], vel: Math.round((0.35 + 0.65 * at) * 100) / 100 };
    });
    clips.push({ track: roll, row, n: steps, auto: [rise(roll, 'sendB', p.tracks[roll].sendB, steps)], timbre: last?.timbre });
  }
  x.clips.forEach((scene, track) => {
    const t = p.tracks[track];
    if (scene === null || track === roll || !heard[track]) return;
    const low = t.kind === 'kick' || t.kind === 'bass';
    const { row, n: len, auto, timbre } = clipOf(p, { ...x, start: from }, track);
    // curves of its own say already where it goes
    if (!low && (!isMelodic(t.kind) || auto.length)) return;
    if (low && auto.length && len !== steps) return;
    const long = Array.from({ length: n }, (_, k) => barOfClip(row, len, k)).flat();
    if (low) {
      const quiet = n > 1 ? steps - BAR_STEPS : BAR_STEPS / 2;
      for (let k = 0; k < steps; k++) {
        if (k >= quiet) long[k] = emptyStep();
        else if (long[k].on && k + length(long[k]) > quiet) long[k].len = quiet - k;
      }
      clips.push({ track, row: long, n: steps, auto, timbre });
    } else clips.push({ track, row: long, n: steps, timbre, auto: [rise(track, 'sendB', t.sendB, steps), ...(t.params.tone < 0.95 ? [rise(track, 'tone', t.params.tone, steps)] : [])] });
  });
  if (!clips.length) return 'same';
  const put = place(p, from, end, name, clips, true);
  if (typeof put === 'string') return put;
  const marks = put.marks.some((m) => m.bar === from) ? put.marks : cleanMarks([...put.marks, { bar: from, label: name }]);
  return { ...put, marks };
}
const rise = (track: number, param: string, v: number, steps: number) => ({ track, param, points: [{ t: 0, v }, { t: steps - 1, v: Math.round((v + (1 - v) * (param === 'tone' ? 0.8 : 0.45)) * 100) / 100 }] });
