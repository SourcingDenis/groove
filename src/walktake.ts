import { MAX_BARS } from './arrangement';
import { blend, freeScene, type Mixed, type Place, placesOf, sceneState, stateOf, tuneOf } from './map';
import type { Project, RideShape, State } from './model';
import { freeName } from './place';
import { type Halt, layHalts, type RouteEdit, withoutRides, written } from './rides';

/**
 * A walk over the map written down as a song. The walk is heard bar by bar (`Mixed[]`: which places, and how much of each);
 * what comes out is the song the map already knows: halts at places and rides between them, so it can be edited and follows
 * its places like any route. Standing at a place is a part of it, the way from one to the next a ride, a long stay between
 * places a new place, and a short swerve there and back is smoothed over. Pure; the engine listens, the store writes.
 */
type Song = Pick<Project, 'patterns' | 'tracks' | 'arr' | 'marks' | 'arrLoop'>;

/** A place is stood at when it is this much of what is heard. */
export const AT = 0.75;
/** Between places the walk is a halt of its own when it stays this many bars. */
export const HOVER = 4;
/** The same spot: no share differs by more than this. */
const NEAR = 0.12;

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
const near = (a: Mixed[], b: Mixed[]) => [...a, ...b].every((m) => Math.abs(weight(a, m.state) - weight(b, m.state)) <= NEAR);

type Stretch =
  | { kind: 'stay'; state: State; bars: number; /** not a place yet: what was heard there */ made?: Mixed[] }
  | { kind: 'move'; mixes: Mixed[][] };

function stretches(bars: Mixed[][], hover: boolean): Stretch[] {
  const out: Stretch[] = [];
  for (let i = 0; i < bars.length; ) {
    const last = out[out.length - 1];
    const state = stoodAt(bars[i]);
    if (state) {
      if (last?.kind === 'stay' && !last.made && key(last.state) === key(state)) last.bars++;
      else out.push({ kind: 'stay', state, bars: 1 });
      i++;
      continue;
    }
    let j = i + 1;
    while (j < bars.length && !stoodAt(bars[j]) && near(bars[i], bars[j])) j++;
    if (hover && j - i >= HOVER) {
      out.push({ kind: 'stay', state: [], bars: j - i, made: bars[i + ((j - i) >> 1)] });
      i = j;
    } else {
      if (last?.kind === 'move') last.mixes.push(bars[i]);
      else out.push({ kind: 'move', mixes: [bars[i]] });
      i++;
    }
  }
  return out;
}

/** The ride a way from `a` to `b` was: as long as it took, up to eight bars, and late when most of it came at the end. */
function rideOf(mixes: Mixed[][], a: State, b: State): { bars: number; shape: RideShape } {
  const bars = [8, 4, 2, 1].find((n) => n <= mixes.length)!;
  const far = mixes.flatMap((m) => {
    const [x, y] = [weight(m, a), weight(m, b)];
    return x + y ? [y / (x + y)] : [];
  });
  const mean = far.reduce((n, v) => n + v, 0) / (far.length || 1);
  return { bars, shape: mixes.length > 1 && mean < 0.38 ? 'late' : 'even' };
}

function lay(p: Song & Pick<Project, 'bpm'>, places: Place[], bars: Mixed[][], hover: boolean) {
  const work = withoutRides(p);
  const patterns = [...work.patterns];
  const now = { ...work, patterns };
  const known: { mix: Mixed[]; state: State }[] = [];
  let made = 0;
  let dropped = 0;
  let stretch = stretches(bars, hover);
  // never anywhere long enough to be there: the middle of the walk is the place
  if (!stretch.some((s) => s.kind === 'stay')) stretch = [{ kind: 'stay', state: [], bars: bars.length, made: bars[bars.length >> 1] }];

  /** A place of its own for what was heard between places; the nearest one when no scene is empty. */
  function placeFor(mix: Mixed[]): State {
    const again = known.find((k) => near(k.mix, mix));
    if (again) return again.state;
    const scene = freeScene(now);
    if (scene < 0) { dropped++; return mix[0].state; }
    const named = mix.slice(0, 2).map((m) => nameOf(m.state)).join(' × ');
    const pattern = blend(now, mix, tuneOf(now, mix), freeName(patterns, named.slice(0, 36)));
    // where it was heard on the map
    let [x, y, all] = [0, 0, 0];
    for (const m of mix) {
      const q = places.find((o) => key(o.state) === key(m.state));
      if (q) { x += m.w * q.x; y += m.w * q.y; all += m.w; }
    }
    if (all) pattern.at = [Math.round((x / all) * 1000) / 1000, Math.round((y / all) * 1000) / 1000];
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

  const halts: Halt[] = [];
  /** bars walked before anywhere was reached */
  let before = 0;
  stretch.forEach((s, k) => {
    const last = halts[halts.length - 1];
    if (s.kind === 'stay') {
      if (last && !last.ride && key(last.state) === key(s.state)) last.bars += s.bars + before;
      else halts.push({ state: s.state, name: nameOf(s.state), bars: s.bars + before });
      before = 0;
    } else if (!last) before += s.mixes.length;
    else {
      // a ride takes the end of the part before it, so the way is counted into that part
      last.bars += s.mixes.length;
      const next = stretch[k + 1];
      if (next?.kind === 'stay' && key(next.state) !== key(last.state)) last.ride = rideOf(s.mixes, last.state, next.state);
    }
  });
  const { song, lost } = layHalts(now, halts);
  return { song, made, dropped, lost, rides: halts.filter((h) => h.ride).length - lost };
}

/** The song of a walk heard as `heard`, one mix a bar. Null: nothing was recorded. */
export function routeOfWalk(p: Song & Pick<Project, 'bpm'>, heard: Mixed[][]): Take | null {
  // a clip or a track may have gone while walking
  const bars = heard.slice(0, MAX_BARS)
    .map((mix) => mix.map((m) => ({ w: m.w, state: stateOf(p, m.state) })).filter((m) => m.state.some((s) => s !== null)))
    .filter((mix) => mix.length);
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
