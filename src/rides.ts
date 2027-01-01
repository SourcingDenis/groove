import { arrBars, BAR_STEPS, blockAt, blockEnd, cleanMarks, eraseRange, placeBlock } from './arrangement';
import { envelopesOf, storedValue } from './automation';
import { trackLength } from './engine/sequencer';
import { same } from './history';
import { between, endOf, freeScene, type Place, placesOf, rideIn, stateOf } from './map';
import { emptyPattern, PATTERN_NAMES, type Pattern, type Project, type RideOrder, rideOrder, type RideShape, type State, type Track } from './model';
import { type Part, partEnd, type PartError, parts, removePart, type SongEdit } from './parts';

/**
 * The song as a way across the map: it stays at places, and rides take it from one to the next. Nothing new is stored. A ride is a
 * part of the song that plays a scene worked out from its two neighbours; it takes its bars from the end of the part before it, so
 * whatever comes next stays on its bar.
 */
type Song = Pick<Project, 'arr' | 'marks' | 'arrLoop' | 'patterns' | 'tracks'>;

/** What a change of the way writes: the timeline, and the scenes of rides that were made or given up. */
export interface RouteEdit extends SongEdit { scenes: { scene: number; pattern: Pattern }[] }
/** short: the part before the ride is not longer than the ride · scenes: how many more empty scenes it takes · few: there is one place only */
export type RouteNo = PartError | 'short' | 'few' | { scenes: number };
export const refused = (x: RouteEdit | RouteNo): x is RouteNo => typeof x === 'string' || !('arr' in x);

export const rideName = (a: string, b: string) => `${a} → ${b}`.slice(0, 40);

const nameOf = (p: Song, x: Part) => x.label ?? p.patterns[x.scene]?.name ?? '';
/** The parts of the song that are a place, not a ride and not silence. */
const isStay = (p: Song, x: Part | undefined): x is Part => !!x && x.scene >= 0 && rideIn(p, x) === null;

/** The scenes with these ones emptied. */
const vacant = (p: Song, scenes: number[]) => p.patterns.map((pt, s) => (scenes.includes(s) ? emptyPattern(PATTERN_NAMES[s] ?? pt.name, p.tracks.length) : pt));

const used = (p: Pick<Song, 'arr'>, s: number) => p.arr.some((b) => b.scene === s);
/** The scenes once the song `was` has become `now`: rides that only it played are given back empty. */
export const songOver = (was: Song, now: Song): Pattern[] => vacant(now, now.patterns.flatMap((pt, s) => (pt.between && used(was, s) && !used(now, s) ? [s] : [])));

/** The song taken off, the scenes of its rides given back: a new way can be laid on it. */
export const withoutRides = (p: Song): Song =>
  ({ ...p, arr: [], marks: [], arrLoop: null, patterns: vacant(p, p.patterns.flatMap((pt, s) => (pt.between && used(p, s) ? [s] : []))) });

/** What is written: the scenes that changed, and the timeline. */
export function written(was: Song, now: Song): RouteEdit {
  const patterns = songOver(was, now);
  const scenes = patterns.flatMap((pattern, scene) => (pattern === was.patterns[scene] ? [] : [{ scene, pattern }]));
  return { scenes, arr: now.arr, marks: now.marks ?? [], arrLoop: now.arrLoop ?? null };
}

/** Ride `i` goes, and the part before it plays on over its bars. */
function giveBack(p: Song, i: number): Song {
  const all = parts(p);
  const x = all[i], before = all[i - 1];
  const scene = rideIn(p, x);
  let arr = p.arr;
  x.clips.forEach((clip, t) => {
    if (clip !== scene && clip === before.clips[t]) return;
    arr = eraseRange(arr, t, x.start, partEnd(x));
    const b = before.clips[t] === null ? undefined : blockAt(arr, t, x.start - 1);
    if (b) arr = arr.map((o) => (o === b ? { ...o, bars: o.bars + x.bars } : o));
  });
  return { ...p, arr, marks: (p.marks ?? []).filter((m) => m.bar !== x.start) };
}

/** Puts a ride into the last bars of part `i`, to the one after it. */
function carve(p: Song, i: number, bars: number, shape: RideShape, order: RideOrder = {}): Song | RouteNo {
  const all = parts(p);
  const x = all[i], next = all[i + 1];
  if (!isStay(p, x) || !isStay(p, next)) return 'same';
  if (x.bars <= bars) return 'short';
  const ride = { a: endOf(p, x), b: endOf(p, next), shape, ...rideOrder(order, p.tracks.length) };
  const from = stateOf(p, ride.a), to = stateOf(p, ride.b);
  if (from.join() === to.join() && shape !== 'drop') return 'same';
  // the same ride is made once, however often the song takes it
  let scene = p.patterns.findIndex((pt) => pt.length === bars * BAR_STEPS && same(pt.between, ride));
  let patterns = p.patterns;
  if (scene < 0) {
    scene = freeScene(p);
    if (scene < 0) return { scenes: 1 };
    const made = between(p, ride.a, ride.b, bars, shape, rideName(nameOf(p, x), nameOf(p, next)), order);
    if (!made.has.some(Boolean)) return 'same';
    patterns = p.patterns.map((pt, s) => (s === scene ? made : pt));
  }
  const { has } = patterns[scene];
  const end = partEnd(x);
  let arr = p.arr;
  p.tracks.forEach((_, track) => {
    if (from[track] === to[track] && !has[track]) return;
    arr = eraseRange(arr, track, end - bars, end);
    if (has[track]) arr = placeBlock(arr, { track, scene, start: end - bars, bars });
  });
  return { ...p, patterns, arr };
}

/** A ride of `bars` from part `i` to the next one, instead of the ride that is there. */
export function setRide(p: Song, i: number, bars: number, shape: RideShape, order: RideOrder = {}): RouteEdit | RouteNo {
  const next = parts(p)[i + 1];
  const now = carve(next && rideIn(p, next) !== null ? giveBack(p, i + 1) : p, i, bars, shape, order);
  return typeof now === 'string' || !('arr' in now) ? now : written(p, now);
}

/** Ride `i` goes: the part before it is as long as it was. */
export function dropRide(p: Song, i: number): RouteEdit | RouteNo {
  const x = parts(p)[i];
  return !x || !i || rideIn(p, x) === null ? 'same' : written(p, giveBack(p, i));
}

/** After parts came, went or changed places: every ride joins the two it stands between now; one that has lost an end is gone. */
function heal(p: Song): Song {
  for (let turn = 0; turn < 64; turn++) {
    const all = parts(p);
    const i = all.findIndex((x, k) => {
      const s = rideIn(p, x);
      if (s === null) return false;
      if (!isStay(p, all[k - 1]) || !isStay(p, all[k + 1])) return true;
      const r = p.patterns[s].between!;
      return !same(r.a, endOf(p, all[k - 1])) || !same(r.b, endOf(p, all[k + 1]));
    });
    if (i < 0) return p;
    const x = all[i];
    const ride = p.patterns[rideIn(p, x)!].between!;
    if (!isStay(p, all[i - 1])) { p = { ...p, ...(removePart(p, i) as SongEdit) }; continue; }
    const joined = isStay(p, all[i + 1]);
    p = giveBack(p, i);
    const again = joined ? carve(p, i - 1, x.bars, ride.shape, ride) : 'same';
    if (typeof again !== 'string' && 'arr' in again) p = again;
  }
  return p;
}

/** A song that was edited part by part (`parts.ts`), and scenes of it that were (`live/change.ts`), with the rides seen to. */
export function throughRides(p: Song, edit: SongEdit & Partial<RouteEdit>): RouteEdit {
  const own = new Map((edit.scenes ?? []).map((x) => [x.scene, x.pattern]));
  const put = (by: Map<number, Pattern>, to: Song): Song => (by.size ? { ...to, patterns: to.patterns.map((pt, s) => by.get(s) ?? pt) } : to);
  const now = put(own, { ...p, arr: edit.arr, marks: edit.marks, arrLoop: edit.arrLoop });
  return written(p, heal(put(freshRides(p, now), now)));
}

/** Every ride of the song made anew, with the blocks it takes: which tracks have a part in it is not what it was. */
export function remadeRides(p: Song): RouteEdit {
  const all = parts(p);
  const rides = all.flatMap((x, i) => {
    const s = i && isStay(p, all[i - 1]) && isStay(p, all[i + 1]) ? rideIn(p, x) : null;
    return s === null ? [] : [{ i, s, bars: x.bars, ride: p.patterns[s].between! }];
  });
  // from the last one on, so the parts before it keep their numbers
  let now = [...rides].reverse().reduce((q, r) => giveBack(q, r.i), p);
  now = { ...now, patterns: vacant(now, rides.map((r) => r.s)) };
  rides.forEach((r, k) => { r.i -= k + 1; });
  for (const r of [...rides].reverse()) {
    const next = carve(now, r.i, r.bars, r.ride.shape, r.ride);
    if (typeof next !== 'string' && 'arr' in next) now = next;
  }
  return written(p, now);
}

// --- a way laid out for you ---

interface Stop { place: Place; /** its share of the whole, in sixteenths */ share: number; ride?: { bars: number; shape: RideShape } }

/** Where to go first, where to be loudest, where to breathe: by where the places lie on the map. */
function stops(places: Place[]): Stop[] {
  const by = [...places].sort((a, b) => a.x - b.x);
  const low = by[0], top = by[by.length - 1];
  const rest = by.slice(1, -1);
  // the break is the darkest of the others, the way up goes over the fullest of what is left
  const rests = rest.length > 1 ? rest.reduce((a, b) => (b.y < a.y ? b : a)) : null;
  const left = rest.filter((q) => q !== rests);
  const mid = left[left.length - 1] ?? null;
  const second = left.length > 1 ? left[0] : top;
  const quiet = rests ?? mid ?? low;
  const up = { bars: 4, shape: 'drop' as const };
  if (!mid) return [{ place: low, share: 3, ride: up }, { place: top, share: 4, ride: { bars: 2, shape: 'late' } }, { place: low, share: 2, ride: up }, { place: top, share: 5, ride: { bars: 4, shape: 'even' } }, { place: low, share: 2 }];
  return [
    { place: low, share: 2, ride: { bars: 4, shape: 'even' } },
    { place: mid, share: 2, ride: up },
    { place: top, share: 4, ride: { bars: 2, shape: 'late' } },
    { place: quiet, share: 2, ride: up },
    { place: second, share: 4, ride: { bars: 4, shape: 'even' } },
    { place: low, share: 2 },
  ];
}

/** A stretch of the song at one state of the track, and the ride from it to the next. */
export interface Halt { state: State; name: string; bars: number; ride?: { bars: number; shape: RideShape } }

/** The timeline as halts one after another, with the rides between them. `lost`: rides there was no empty scene for. */
export function layHalts(p: Song, halts: Halt[]): { song: Song; lost: number } {
  let now: Song = { ...p, arr: [], marks: [], arrLoop: null };
  let at = 0;
  for (const s of halts) {
    s.state.forEach((scene, track) => {
      if (scene === null) return;
      // a pinned track goes on in one piece
      const on = now.arr.find((b) => b.track === track && b.scene === scene && blockEnd(b) === at);
      now.arr = on ? now.arr.map((b) => (b === on ? { ...b, bars: b.bars + s.bars } : b)) : placeBlock(now.arr, { track, scene, start: at, bars: s.bars });
    });
    now.marks = cleanMarks([...(now.marks ?? []), { bar: at, label: s.name }]);
    at += s.bars;
  }
  let lost = 0;
  let i = 0;
  for (const s of halts) {
    if (s.ride) {
      const next = carve(now, i, s.ride.bars, s.ride.shape);
      if (typeof next !== 'string' && 'arr' in next) { now = next; i++; }
      else if (typeof next !== 'string') lost++;
    }
    i++;
  }
  return { song: now, lost };
}

/** The whole song as a way over the places: from the emptiest up to the fullest, down for a breath, up again and home. Two to three minutes. */
export function suggestRoute(p: Song & Pick<Project, 'bpm'>): RouteEdit | RouteNo {
  const places = placesOf({ ...p, arr: [], marks: [] });
  if (places.length < 2) return 'few';
  // fast music has twice the bars in the same time
  const unit = p.bpm > 146 ? 8 : 4;
  // rides of the old way make room for the new ones
  const { song, lost } = layHalts(withoutRides(p), stops(places).map((s) => ({ state: s.place.state, name: s.place.name, bars: s.share * unit, ride: s.ride })));
  if (!arrBars(song.arr)) return 'few';
  return lost ? { scenes: lost } : written(p, song);
}

// --- rides that follow their places ---

const knobs = ['vol', 'pan', 'sendA', 'sendB', 'tone', 'decay', 'tune'];

/** The clip a track plays at an end, or the knobs it stands on, are not what they were. */
function moved(was: Song, now: Song, ride: Pattern, a: State, b: State, t: number): boolean {
  if (a[t] !== b[t]) return true;
  const s = b[t];
  if (s === null) return false;
  const x = was.patterns[s], y = now.patterns[s];
  if (x !== y && (trackLength(x, t) !== trackLength(y, t) || !same(x.steps[t], y.steps[t]) || !same(envelopesOf(x, t), envelopesOf(y, t)) || !same(x.timbre?.[t] ?? null, y.timbre?.[t] ?? null))) return true;
  const from = was.tracks[t], to = now.tracks[t];
  if (from === to) return false;
  const ids = new Set([...envelopesOf(y, t), ...envelopesOf(ride, t)].map((e) => e.param));
  return from.kind !== to.kind || (ids.size > 0 && [...knobs, ...ids].some((id) => (ids.has(id) || id === 'tune') && storedValue(from, id) !== storedValue(to, id)));
}

const whoIs = (t: Track) => `${t.kind}:${t.name}`;
const notes = (pt: Pattern) => [pt.length, pt.trackLen, pt.has, pt.steps, pt.auto ?? []];

/**
 * The rides of `now` that have to be written again: worked out anew where one of the two places changed since `was`; no ride any
 * more, only a scene, where somebody changed it by hand.
 */
export function freshRides(was: Song, now: Song): Map<number, Pattern> {
  const out = new Map<number, Pattern>();
  // tracks that came, went or changed places take their notes along: nothing is different in the music
  if (was.patterns.length !== now.patterns.length || !same(was.tracks.map(whoIs), now.tracks.map(whoIs))) return out;
  now.patterns.forEach((pt, scene) => {
    const old = was.patterns[scene];
    const ride = pt.between;
    // one that was just made is as it should be
    if (!ride || !same(old.between, ride)) return;
    if (pt !== old && !same(notes(old), notes(pt))) {
      const { between: _, ...own } = pt;
      out.set(scene, own);
      return;
    }
    const ends = [ride.a, ride.b].map((e) => [stateOf(was, e), stateOf(now, e)] as const);
    if (ends.some(([a, b]) => now.tracks.some((_, t) => moved(was, now, pt, a, b, t)))) out.set(scene, { ...pt, ...between(now, ride.a, ride.b, pt.length / BAR_STEPS, ride.shape, pt.name, ride) });
  });
  return out;
}
