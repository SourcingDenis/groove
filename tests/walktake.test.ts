import { describe, expect, it } from 'vitest';
import { arrBars } from '../src/arrangement';
import { type Mixed, rideIn, sceneState } from '../src/map';
import { emptyPattern, hit, type Project } from '../src/model';
import { parts } from '../src/parts';
import { refused, setRide } from '../src/rides';
import { routeOfWalk, type Take } from '../src/walktake';
import { oneBarProject } from './fixtures';

/** scene 0 bare, scene 1 full */
function beat(): Project {
  const p = oneBarProject();
  p.patterns[1] = { ...p.patterns[0], name: 'Full' };
  const bare = emptyPattern('Bare', p.tracks.length);
  bare.steps[0] = [...p.patterns[1].steps[0]];
  bare.has[0] = true;
  p.patterns[0] = bare;
  return p;
}
const p0 = beat();
const A = sceneState(p0, 0), B = sceneState(p0, 1);
const at = (s: number): Mixed[] => [{ state: A, w: 1 - s }, { state: B, w: s }].filter((m) => m.w > 0).sort((x, y) => y.w - x.w);
const walk = (...bars: [number, number][]) => bars.flatMap(([s, n]) => Array.from({ length: n }, () => at(s)));
const take = (p: Project, heard: Mixed[][]): Take => {
  const got = routeOfWalk(p, heard);
  if (!got) throw new Error('nothing');
  return got;
};
const put = (p: Project, e: Take): Project =>
  ({ ...p, arr: e.arr, marks: e.marks, arrLoop: e.arrLoop, patterns: p.patterns.map((pt, s) => e.scenes.find((x) => x.scene === s)?.pattern ?? pt) });
const shape = (p: Project) => parts(p).map((x) => `${rideIn(p, x) === null ? p.patterns[x.scene].name : '~'}${x.bars}`).join(' ');

describe('a walk written down as a song', () => {
  it('is its halts with a ride where the way was walked, as long as the walk', () => {
    const t = take(beat(), walk([0, 8], [0.2, 1], [0.4, 1], [0.6, 1], [0.8, 1], [1, 8]));
    const q = put(beat(), t);
    // a bar that is mostly one place counts as standing there, so two bars are the way
    expect(shape(q)).toBe('Bare9 ~2 Full9');
    expect(arrBars(q.arr)).toBe(20);
    expect(t).toMatchObject({ bars: 20, rides: 1, places: 0, lost: 0 });
  });
  it('is a cut where the way took no bar', () => {
    const q = put(beat(), take(beat(), walk([0, 4], [1, 4])));
    expect(shape(q)).toBe('Bare4 Full4');
  });
  it('smooths over a swerve there and back', () => {
    const t = take(beat(), walk([0, 4], [0.4, 2], [0, 4]));
    expect(shape(put(beat(), t))).toBe('Bare10');
    expect(t).toMatchObject({ rides: 0, places: 0 });
  });
  it('makes a place where it stayed long between two', () => {
    const t = take(beat(), walk([0, 4], [0.5, 6], [1, 4]));
    const q = put(beat(), t);
    expect(t).toMatchObject({ places: 1, lost: 0, bars: 14 });
    expect(shape(q)).toMatch(/^Bare4 (Bare × Full|Full × Bare)6 Full4$/);
    const made = t.scenes.find((x) => x.pattern.name.includes('×'))!;
    expect(made.pattern.at).toBeDefined();
    expect(made.pattern.between).toBeUndefined();
  });
  it('comes late when most of the way was walked at its end', () => {
    const t = take(beat(), [...walk([0, 4], [0.28, 1], [0.3, 1], [0.32, 1], [0.5, 1]), ...walk([1, 4])]);
    expect(t.scenes.find((x) => x.pattern.between)?.pattern.between?.shape).toBe('late');
  });
  it('that was never anywhere is one place', () => {
    const t = take(beat(), walk([0.5, 2]));
    expect(t).toMatchObject({ places: 1, bars: 2 });
    expect(arrBars(t.arr)).toBe(2);
  });
  it('without an empty scene keeps its length and says what it lost', () => {
    const p = beat();
    p.patterns.forEach((pt, s) => { if (s > 1) { pt.steps[0][0] = hit(); pt.has[0] = true; } });
    const t = take(p, walk([0, 8], [0.4, 1], [0.6, 1], [1, 8], [0.5, 6], [0, 4]));
    expect(arrBars(t.arr)).toBe(28);
    expect(t.lost).toBeGreaterThan(0);
    expect(t.rides).toBe(0);
    expect(t.scenes).toEqual([]);
  });
  it('takes the place of the song that was there, and gives its rides’ scenes back', () => {
    let p = beat();
    p.patterns[2] = { ...p.patterns[0], name: 'Again' };
    const first = put(p, take(p, walk([0, 8], [1, 8])));
    const ride = setRide(first, 0, 4, 'even');
    if (refused(ride)) throw new Error('no ride');
    p = { ...first, arr: ride.arr, marks: ride.marks, patterns: first.patterns.map((pt, s) => ride.scenes.find((x) => x.scene === s)?.pattern ?? pt) };
    const q = put(p, take(p, walk([1, 4])));
    expect(shape(q)).toBe('Full4');
    expect(q.patterns.some((pt) => pt.between)).toBe(false);
  });
  it('of no bars is nothing', () => {
    expect(routeOfWalk(beat(), [])).toBeNull();
  });
});
