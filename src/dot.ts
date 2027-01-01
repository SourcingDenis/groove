import { type Place, rideAt, sharesAt, stateOf } from './map';
import type { End, Project, State } from './model';
import { parts } from './parts';

/**
 * Where the amber dot of the map is. It is moved by the finger, by the walk the engine plays, by the song (it rides from place to
 * place) or by the clips; and when nothing plays it stands where it was, else at the open scene. Pure, so it is tested.
 */
export type Point = [number, number];

export interface Where {
  project: Pick<Project, 'patterns' | 'tracks' | 'arr' | 'marks' | 'current'>;
  places: Place[];
  /** under the finger, while it is dragged */
  drag?: Point | null;
  /** the point of the walk that is heard */
  roam?: Point;
  /** the bar of the song that plays, -1 when it does not; `step` within it */
  bar: number;
  step: number;
  /** the clip every track plays, null where it is silent; empty when nothing plays */
  clips: (number | null)[];
  /** where the walk was left, while it is still the one that plays */
  rest?: Point | null;
}

const key = (s: State) => s.join();
const of = (q: Place): Point => [q.x, q.y];

function placeOfEnd(where: Where, e: End): Place | undefined {
  if (typeof e === 'number') return where.places.find((q) => q.scene === e);
  const want = key(stateOf(where.project, e));
  return where.places.find((q) => key(q.state) === want);
}

/** A ride that is being heard: its two places (numbers in the list of places) and how much of the second one is in it. */
export interface Riding { a: number; b: number; share: number }

/** Between the two ends of a ride, `x` of its way through. */
function along(where: Where, scene: number, x: number): Riding | null {
  const ride = where.project.patterns[scene]?.between;
  if (!ride) return null;
  const a = placeOfEnd(where, ride.a), b = placeOfEnd(where, ride.b);
  return a && b ? { a: where.places.indexOf(a), b: where.places.indexOf(b), share: rideAt(ride.shape, Math.min(1, Math.max(0, x))) } : null;
}

function pointOf(places: Place[], { a, b, share }: Riding): Point {
  const p = places[a], q = places[b];
  return [p.x + (q.x - p.x) * share, p.y + (q.y - p.y) * share];
}

/** The place that shares most clips with what plays; null when none shares any. */
function placeLike(places: Place[], clips: (number | null)[]): Place | null {
  const score = (q: Place) => q.state.reduce<number>((n, s, t) => n + (s === (clips[t] ?? null) ? (s === null ? 0.1 : 1) : 0), 0);
  let best: Place | null = null;
  for (const q of places) if (clips.some((s) => s !== null) && score(q) >= 1 && (!best || score(q) > score(best))) best = q;
  return best;
}

export interface Dot {
  at: Point;
  /** set while a ride is what is heard: it is made of its two ends, whatever lies near its way on the map */
  riding: Riding | null;
}

const plain = (at: Point): Dot => ({ at, riding: null });

export function dotAt(where: Where): Dot | null {
  const { project: p, places } = where;
  const onWay = (riding: Riding): Dot => ({ at: pointOf(places, riding), riding });
  if (where.drag) return plain(where.drag);
  if (where.roam) return plain(where.roam);
  if (!places.length) return null;
  if (where.bar >= 0) {
    const part = parts(p).find((x) => where.bar >= x.start && where.bar < x.start + x.bars);
    if (part) {
      const ride = p.arr.find((b) => p.patterns[b.scene]?.between && where.bar >= b.start && where.bar < b.start + b.bars);
      const on = ride && along(where, ride.scene, (where.bar - ride.start + Math.max(0, where.step) / 16) / ride.bars);
      if (on) return onWay(on);
      const here = stateOf(p, part.clips);
      const q = places.find((x) => key(x.state) === key(here)) ?? places.find((x) => x.scene === part.scene) ?? placeLike(places, here);
      if (q) return plain(of(q));
    }
  }
  const playing = placeLike(places, where.clips);
  if (playing) return plain(of(playing));
  if (where.rest) return plain(where.rest);
  const current = places.find((q) => q.scene === p.current);
  if (current) return plain(of(current));
  const open = along(where, p.current, 0.5);
  return open ? onWay(open) : plain(of(places[0]));
}

/** How much of every place is heard at the dot. */
export function sharesOf(places: Place[], dot: Dot | null): number[] {
  if (!dot) return [];
  const { riding } = dot;
  if (!riding) return sharesAt(places, ...dot.at);
  return places.map((_, i) => (i === riding.a ? 1 - riding.share : 0) + (i === riding.b ? riding.share : 0));
}

/** The place that is all that is heard; -1 between places. */
export const standing = (shares: number[]): number => shares.indexOf(1);

/** The places heard with their shares in percent, the loudest first. */
export function heardOf(places: Place[], shares: number[]): { name: string; percent: number }[] {
  return shares
    .map((w, i) => ({ name: places[i].name, percent: Math.round(w * 100) }))
    .filter((x) => x.percent > 0)
    .sort((a, b) => b.percent - a.percent);
}
