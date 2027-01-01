import { MAX_BARS } from './arrangement';
import { type Mixed, type Place, placesOf, sceneState, stateOf } from './map';
import type { Project, RideShape, State } from './model';
import { placeOfMix, spotIn } from './place';
import { type Halt, layHalts, type RouteEdit, withoutRides, written } from './rides';

/**
 * A walk over the map written down as a song. The walk is heard bar by bar (`Heard`: which places and how much of each, and
 * whether a tap still had the dot on its way); what comes out is the song the map already knows: halts at places and rides
 * between them, so it can be edited and follows its places like any route. Standing at a place is a part of it, the way from
 * one to the next a ride as long as the way took, a long stay between places a new place, and a short swerve there and back
 * is smoothed over. Pure; the engine listens, the store writes.
 */
type Song = Pick<Project, 'patterns' | 'tracks' | 'arr' | 'marks' | 'arrLoop'>;

/** A place is stood at when it is this much of what is heard. */
export const AT = 0.75;
/** Between places the walk is a halt of its own when it stays this many bars. */
export const HOVER = 4;
/** The same spot: no share differs by more than this. */
const NEAR = 0.12;
/** The dot did not move: no share changed by more than this. */
const STILL = 0.03;

/** A bar of the walk: what was heard, and whether the dot was still flying to where a tap sent it. */
export interface Heard { mix: Mixed[]; going?: boolean }

export interface Take extends RouteEdit {
  bars: number;
  /** places that were made on the way */
  places: number;
  rides: number;
  /** places and rides there was no empty scene for */
  lost: number;
}

const key = (s: State) => s.join();
const stoodAt = (mix: Mixed[]) => (mix[0].w >= AT ? mix[0].state : null);
const weight = (mix: Mixed[], state: State) => mix.find((m) => key(m.state) === key(state))?.w ?? 0;
const near = (a: Mixed[], b: Mixed[], by = NEAR) => [...a, ...b].every((m) => Math.abs(weight(a, m.state) - weight(b, m.state)) <= by);

/**
 * The bars that were part of a way: the dot flying, or a mix that is not the one of the bar before, nor of the bar after. So the
 * first step off a place counts, and resting a little beside one does not.
 */
function onWay(bars: Heard[]): boolean[] {
  const changed = (i: number, j: number) => !bars[j] || !near(bars[i].mix, bars[j].mix, STILL);
  return bars.map((b, i) => !!b.going || (b.mix.length > 1 && changed(i, i - 1) && changed(i, i + 1)));
}

type Stay = { kind: 'stay'; state: State; /** its first bar */ at: number; bars: number; /** not a place yet: what was heard there */ made?: Mixed[] };
type Stretch = Stay | { kind: 'move'; mixes: Mixed[][] };

function stretches(bars: Heard[], hover: boolean): Stretch[] {
  const out: Stretch[] = [];
  for (let i = 0; i < bars.length; ) {
    const last = out[out.length - 1];
    const state = stoodAt(bars[i].mix);
    if (state) {
      if (last?.kind === 'stay' && !last.made && key(last.state) === key(state)) last.bars++;
      else out.push({ kind: 'stay', state, at: i, bars: 1 });
      i++;
      continue;
    }
    let j = i + 1;
    while (j < bars.length && !bars[j].going && !stoodAt(bars[j].mix) && near(bars[i].mix, bars[j].mix)) j++;
    // a dot that is still flying has not stopped anywhere
    if (hover && !bars[i].going && j - i >= HOVER) {
      out.push({ kind: 'stay', state: [], at: i, bars: j - i, made: bars[i + ((j - i) >> 1)].mix });
      i = j;
    } else {
      if (last?.kind === 'move') last.mixes.push(bars[i].mix);
      else out.push({ kind: 'move', mixes: [bars[i].mix] });
      i++;
    }
  }
  return out;
}

/**
 * The ride a way from `a` to `b` was: the length nearest to what it took (the longer of two as near), shorter than the part of
 * `room` bars it ends, and late when most of it came at the end.
 */
function rideOf(mixes: Mixed[][], a: State, b: State, room: number): { bars: number; shape: RideShape } | undefined {
  let bars = [8, 4, 2, 1].reduce((best, n) => (Math.abs(n - mixes.length) < Math.abs(best - mixes.length) ? n : best));
  while (bars >= room) bars /= 2;
  if (bars < 1) return;
  const far = mixes.flatMap((m) => {
    const [x, y] = [weight(m, a), weight(m, b)];
    return x + y ? [y / (x + y)] : [];
  });
  const mean = far.reduce((n, v) => n + v, 0) / (far.length || 1);
  return { bars, shape: mixes.length > 1 && mean < 0.38 ? 'late' : 'even' };
}

function lay(p: Song & Pick<Project, 'bpm'>, places: Place[], bars: Heard[], hover: boolean) {
  const work = withoutRides(p);
  const patterns = [...work.patterns];
  const now = { ...work, patterns };
  const known: { mix: Mixed[]; state: State }[] = [];
  let made = 0;
  let dropped = 0;
  let stretch = stretches(bars, hover);
  // never anywhere long enough to be there: the middle of the walk is the place
  if (!stretch.some((s) => s.kind === 'stay')) stretch = [{ kind: 'stay', state: [], at: 0, bars: bars.length, made: bars[bars.length >> 1].mix }];

  /** A place of its own for what was heard between places; the nearest one when no scene is empty. */
  function placeFor(mix: Mixed[]): State {
    const again = known.find((k) => near(k.mix, mix));
    if (again) return again.state;
    // where it was heard on the map
    const put = placeOfMix(now, places, mix, spotIn(places, mix));
    if (!put) { dropped++; return mix[0].state; }
    const { scene, pattern } = put;
    patterns[scene] = pattern;
    made++;
    const state = sceneState(now, scene);
    known.push({ mix, state });
    return state;
  }
  function nameOf(state: State): string {
    const q = places.find((o) => key(o.state) === key(state));
    const scene = state.find((s) => s !== null);
    return q?.name ?? (scene == null ? '' : patterns[scene].name);
  }

  for (const s of stretch) if (s.kind === 'stay' && s.made) s.state = placeFor(s.made);

  const way = onWay(bars);
  const mixes = (from: number, n: number) => bars.slice(from, from + n).map((b) => b.mix);
  const halts: Halt[] = [];
  /** bars walked before anywhere was reached */
  let before = 0;
  /** the stay left last, how many of its first bars were still the way to it, and the way walked since */
  let left: { stay: Stay; lead: number } | null = null;
  let moved: Mixed[][] = [];
  for (const s of stretch) {
    const last = halts[halts.length - 1];
    if (s.kind === 'move') {
      if (last) moved.push(...s.mixes);
      else before += s.mixes.length;
      continue;
    }
    let lead = 0;
    if (!last || !left) {
      halts.push({ state: s.state, name: nameOf(s.state), bars: s.bars + before });
    } else if (key(last.state) === key(s.state)) {
      last.bars += moved.length + s.bars;
    } else {
      const { stay } = left;
      let trail = 0;
      while (trail < stay.bars - left.lead && way[stay.at + stay.bars - 1 - trail]) trail++;
      while (lead < s.bars - 1 && way[s.at + lead]) lead++;
      // a ride takes the end of the part before it, so the part lasts until the dot has arrived
      last.bars += moved.length + lead;
      const walked = [...mixes(stay.at + stay.bars - trail, trail), ...moved, ...mixes(s.at, lead)];
      if (walked.length) last.ride = rideOf(walked, last.state, s.state, last.bars);
      halts.push({ state: s.state, name: nameOf(s.state), bars: s.bars - lead });
    }
    left = { stay: s, lead };
    moved = [];
  }
  // a walk that ended on the way somewhere
  if (halts.length) halts[halts.length - 1].bars += moved.length;
  const { song, lost } = layHalts(now, halts);
  return { song, made, dropped, lost, rides: halts.filter((h) => h.ride).length - lost };
}

/** The song of a walk heard as `heard`, one mix a bar. Null: nothing was recorded. */
export function routeOfWalk(p: Song & Pick<Project, 'bpm'>, heard: Heard[]): Take | null {
  // a clip or a track may have gone while walking
  const bars = heard.slice(0, MAX_BARS)
    .map(({ mix, going }) => ({ going, mix: mix.map((m) => ({ w: m.w, state: stateOf(p, m.state) })).filter((m) => m.state.some((s) => s !== null)) }))
    .filter(({ mix }) => mix.length);
  if (!bars.length) return null;
  const places = placesOf(p);
  let got = lay(p, places, bars, true);
  let missing = 0;
  // scenes are few: then the halts between places are walked through after all, which leaves the rides their room
  if ((got.dropped || got.lost) && got.made) {
    const plain = lay(p, places, bars, false);
    if (plain.lost + plain.dropped < got.lost + got.dropped + got.made) {
      missing = got.made + got.dropped - plain.made;
      got = plain;
    }
  }
  const { song, made, rides } = got;
  return { ...written(p, song), bars: bars.length, places: made, rides, lost: Math.max(0, missing) + got.lost + got.dropped };
}
