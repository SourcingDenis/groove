import { describe, expect, it } from 'vitest';
import { dotAt, heardOf, sharesOf, standing, type Where } from '../src/dot';
import { placesOf, rideAt, sceneState } from '../src/map';
import type { Project } from '../src/model';
import { refused, setRide } from '../src/rides';
import { plainProject } from './fixtures';

const [KICK, LEAD] = [0, 4];

/** scene 0 as it is at [0.8, 0.7]; scene 1 without kick and lead at [0.2, 0.3]; the song goes 1, 0, 1 in eights */
function two(): Project {
  const p = plainProject();
  const q = structuredClone(p.patterns[0]);
  Object.assign(q, { name: 'Calm', at: [0.2, 0.3] });
  for (const t of [KICK, LEAD]) { q.has[t] = false; q.steps[t] = q.steps[t].map((s) => ({ ...s, on: false })); }
  p.patterns[0].at = [0.8, 0.7];
  p.patterns[1] = q;
  p.arr = [1, 0, 1].flatMap((scene, i) => p.tracks.flatMap((_, track) => (p.patterns[scene].has[track] ? [{ track, scene, start: i * 8, bars: 8 }] : [])));
  return p;
}
const where = (p: Project, more: Partial<Where> = {}): Where => ({ project: p, places: placesOf(p), bar: -1, step: 0, clips: [], ...more });
const pointAt = (p: Project, more: Partial<Where> = {}) => dotAt(where(p, more))?.at ?? null;
const near = (at: [number, number] | null, x: number, y: number) => {
  expect(at![0]).toBeCloseTo(x);
  expect(at![1]).toBeCloseTo(y);
};

describe('the dot of the map', () => {
  it('stands at the open scene while nothing plays', () => {
    const p = two();
    p.current = 0;
    near(pointAt(p), 0.8, 0.7);
    p.current = 1;
    near(pointAt(p), 0.2, 0.3);
    // a scene with nothing in it is no place: the first one then
    p.current = 5;
    near(pointAt(p), 0.8, 0.7);
  });
  it('is under the finger, else where the walk is heard, else where it was left', () => {
    const p = two();
    expect(pointAt(p, { drag: [0.1, 0.9], roam: [0.5, 0.5], bar: 3, rest: [0.4, 0.4] })).toEqual([0.1, 0.9]);
    expect(pointAt(p, { roam: [0.5, 0.5], bar: 3, rest: [0.4, 0.4] })).toEqual([0.5, 0.5]);
    expect(pointAt(p, { rest: [0.4, 0.4] })).toEqual([0.4, 0.4]);
  });
  it('goes where the song is', () => {
    const p = two();
    near(pointAt(p, { bar: 2, rest: [0.4, 0.4] }), 0.2, 0.3);
    near(pointAt(p, { bar: 9 }), 0.8, 0.7);
  });
  it('rides from place to place inside a ride, also when nothing plays and its scene is open', () => {
    let p = two();
    const ride = setRide(p, 0, 4, 'late');
    if (refused(ride)) throw new Error('no ride');
    p = { ...p, arr: ride.arr, marks: ride.marks, patterns: p.patterns.map((pt, s) => ride.scenes.find((x) => x.scene === s)?.pattern ?? pt) };
    // bars 4 to 8 are the ride from the calm place to the full one
    const s = rideAt('late', 0.5);
    near(pointAt(p, { bar: 6 }), 0.2 + 0.6 * s, 0.3 + 0.4 * s);
    near(pointAt(p, { bar: 4, step: 0 }), 0.2, 0.3);
    p.current = ride.scenes[0].scene;
    near(pointAt(p), 0.2 + 0.6 * s, 0.3 + 0.4 * s);
    // what is heard there is made of the two ends alone, also with a third place next to the way
    p.patterns[9] = { ...structuredClone(p.patterns[0]), name: 'Aside', at: [0.5, 0.5] };
    const places = placesOf(p);
    const heard = heardOf(places, sharesOf(places, dotAt(where(p, { bar: 6 }))));
    expect(heard.map((x) => x.name)).toEqual(['Calm', places[0].name]);
    expect(heard[0].percent).toBe(Math.round((1 - s) * 100));
    expect(standing(sharesOf(places, dotAt(where(p, { bar: 4 }))))).toBe(places.findIndex((q) => q.name === 'Calm'));
  });
  it('is at the place whose clips play', () => {
    const p = two();
    p.current = 0;
    near(pointAt(p, { clips: sceneState(p, 1) }), 0.2, 0.3);
    // silence is no place: it stays where it was
    near(pointAt(p, { clips: p.tracks.map(() => null), rest: [0.4, 0.4] }), 0.4, 0.4);
  });
  it('says what is heard there, the loudest first', () => {
    const places = placesOf(two());
    const at = (x: number, y: number) => sharesOf(places, { at: [x, y], riding: null });
    expect(standing(at(0.8, 0.7))).toBe(0);
    expect(standing(at(0.5, 0.5))).toBe(-1);
    expect(standing(sharesOf(places, null))).toBe(-1);
    expect(heardOf(places, at(0.8, 0.7))).toEqual([{ name: places[0].name, percent: 100 }]);
    const between = heardOf(places, at(0.35, 0.4));
    expect(between.map((x) => x.name)).toEqual(['Calm', places[0].name]);
    expect(between[0].percent + between[1].percent).toBe(100);
  });
  it('has nowhere to be without places', () => {
    const p = two();
    p.patterns = p.patterns.map((pt) => ({ ...pt, has: pt.has.map(() => false), steps: pt.steps.map((row) => row.map((x) => ({ ...x, on: false }))) }));
    expect(dotAt(where(p))).toBeNull();
    expect(pointAt(p, { drag: [0.1, 0.2] })).toEqual([0.1, 0.2]);
  });
});
