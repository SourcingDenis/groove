import { describe, expect, it } from 'vitest';
import { arrBars, blockEnd } from '../src/arrangement';
import { BEATS } from '../src/beats/catalogue';
import { beatProject } from '../src/beats/project';
import { rideIn } from '../src/map';
import { emptyPattern, hit, type Project } from '../src/model';
import { neighbours } from '../src/neighbours';
import { insertScene, movePart, type PartError, parts, removePart, resizePart, type SongEdit } from '../src/parts';
import { dropRide, freshRides, refused, type RouteEdit, type RouteNo, setRide, suggestRoute, throughRides } from '../src/rides';
import { oneBarProject } from './fixtures';

const NAMES = { bare: 'Bare', denser: 'Denser', darker: 'Darker', contrast: 'Contrast' };
const put = (p: Project, e: RouteEdit | RouteNo): Project => {
  if (refused(e)) throw new Error(JSON.stringify(e));
  return { ...p, arr: e.arr, marks: e.marks, arrLoop: e.arrLoop, patterns: p.patterns.map((pt, s) => e.scenes.find((x) => x.scene === s)?.pattern ?? pt) };
};
/** scenes 0, 1 and 2 (bare, full, bare again) for eight bars each */
function song(): Project {
  const p = oneBarProject();
  p.patterns[1] = { ...p.patterns[0], name: 'Full' };
  const bare = emptyPattern('Bare', p.tracks.length);
  bare.steps[0] = [...p.patterns[1].steps[0]];
  bare.has[0] = true;
  p.patterns[0] = bare;
  p.arr = [0, 1, 0].flatMap((scene, i) => p.tracks.flatMap((_, track) => (p.patterns[scene].has[track] ? [{ track, scene, start: i * 8, bars: 8 }] : [])));
  p.marks = [{ bar: 0, label: 'In' }, { bar: 8, label: 'Drop' }, { bar: 16, label: 'Out' }];
  p.mode = 'arrangement';
  return p;
}
const through = (p: Project, e: SongEdit | PartError) => (typeof e === 'string' ? e : throughRides(p, e));
const shape = (p: Project) => parts(p).map((x) => `${rideIn(p, x) === null ? p.patterns[x.scene].name : '~'}${x.bars}`).join(' ');
const sorted = (p: Project) => [...p.arr].sort((a, b) => a.track - b.track || a.start - b.start);

describe('a ride in the song', () => {
  it('takes its bars from the end of the part before it, so the next one stays on its bar', () => {
    const p = song();
    const q = put(p, setRide(p, 0, 4, 'even'));
    expect(shape(q)).toBe('Bare4 ~4 Full8 Bare8');
    expect(arrBars(q.arr)).toBe(24);
    expect(q.marks).toEqual(p.marks);
    const ride = q.patterns[parts(q)[1].scene];
    expect(ride).toMatchObject({ name: 'In → Drop', length: 64, between: { a: 0, b: 1, shape: 'even' } });
  });
  it('keeps the order of its tracks when the song around it changes', () => {
    let p = song();
    p = put(p, setRide(p, 0, 4, 'even', { first: [1], last: [2] }));
    const order = () => p.patterns[parts(p)[1].scene].between!;
    expect(order()).toMatchObject({ first: [1], last: [2] });
    // the same ride asked for with another order is another scene
    p = put(p, setRide(p, 0, 4, 'even', { last: [1] }));
    expect(order()).toMatchObject({ last: [1] });
    expect(order().first).toBeUndefined();
    p = put(p, through(p, resizePart(p, 0, 12)));
    expect(order()).toMatchObject({ last: [1] });
    p.patterns[1].steps[1][2] = hit([], 0.9);
    p = { ...p, patterns: p.patterns.map((pt, s) => freshRides(song(), p).get(s) ?? pt) };
    expect(order()).toMatchObject({ last: [1] });
  });
  it('is another one when its length or shape changes, and the scene of the old one is free again', () => {
    let p = song();
    p = put(p, setRide(p, 0, 4, 'even'));
    p = put(p, setRide(p, 0, 2, 'late'));
    expect(shape(p)).toBe('Bare6 ~2 Full8 Bare8');
    expect(p.patterns.filter((pt) => pt.between).length).toBe(1);
    expect(p.patterns.filter((pt) => pt.has.some(Boolean)).length).toBe(3);
  });
  it('gone, it leaves the song as it was', () => {
    const p = song();
    for (const how of ['even', 'drop'] as const) {
      const q = put(p, dropRide(put(p, setRide(p, 1, 4, how)), 2));
      expect(shape(q)).toBe('Bare8 Full8 Bare8');
      expect(sorted(q)).toEqual(sorted(p));
      expect(q.patterns.some((pt) => pt.between)).toBe(false);
      expect(q.patterns[2].name).toBe(p.patterns[2].name);
    }
  });
  it('is made once for the same way, however often the song takes it', () => {
    let p = song();
    p = put(p, insertPart(p, 1));
    expect(shape(p)).toBe('Bare8 Full8 Bare8 Full1');
    p = put(p, setRide(p, 0, 4, 'even'));
    p = put(p, setRide(p, 3, 4, 'even'));
    expect(shape(p)).toBe('Bare4 ~4 Full8 Bare4 ~4 Full1');
    expect(p.patterns.filter((pt) => pt.between).length).toBe(1);
  });
  it('says no: the part is too short, there is nowhere to go, no scene is free', () => {
    const p = song();
    expect(setRide(p, 0, 8, 'even')).toBe('short');
    expect(setRide(p, 2, 4, 'even')).toBe('same');
    expect(setRide(p, 7, 4, 'even')).toBe('same');
    for (let s = 2; s < p.patterns.length; s++) p.patterns[s] = { ...p.patterns[1] };
    expect(setRide(p, 0, 4, 'even')).toEqual({ scenes: 1 });
  });
  const insertPart = (p: Project, scene: number) => through(p, insertScene(p, scene, arrBars(p.arr)));
});

describe('the rides after the parts have moved', () => {
  const ridden = () => { let p = song(); p = put(p, setRide(p, 0, 4, 'even')); return put(p, setRide(p, 2, 4, 'late')); };
  it('a part between two rides goes: they become one', () => {
    const p = ridden();
    expect(shape(p)).toBe('Bare4 ~4 Full4 ~4 Bare8');
    const q = put(p, through(p, removePart(p, 2)));
    // both ends are the same place now: nothing to ride
    expect(q.patterns.some((pt) => pt.between)).toBe(false);
    expect(shape(q).split(' ').every((x) => x.startsWith('Bare'))).toBe(true);
  });
  it('the last part goes, and the ride to it', () => {
    const p = ridden();
    const q = put(p, through(p, removePart(p, 4)));
    expect(shape(q)).toBe('Bare4 ~4 Full8');
  });
  it('a ride joins its new neighbours after a move', () => {
    const p = ridden();
    const other = emptyPattern('Other', p.tracks.length);
    other.steps[2] = other.steps[2].map((s, i) => (i % 4 === 2 ? hit([], 0.6) : s));
    other.has[2] = true;
    p.patterns[5] = other;
    const q = put(p, through(p, insertScene(p, 5, 24)));
    expect(shape(q)).toBe('Bare4 ~4 Full4 ~4 Bare8 Other1');
    const r = put(q, through(q, movePart(q, 5, 4)));
    expect(shape(r)).toBe('Bare4 ~4 Full4 ~4 Other1 Bare8');
    const last = r.patterns[parts(r)[3].scene];
    expect(last.between).toMatchObject({ a: 1, b: 5, shape: 'late' });
  });
  it('a longer part leaves its ride alone', () => {
    const p = ridden();
    const q = put(p, through(p, resizePart(p, 2, 8)));
    expect(shape(q)).toBe('Bare4 ~4 Full8 ~4 Bare8');
    expect(q.patterns).toEqual(p.patterns);
  });
});

describe('a way laid out for you', () => {
  const around = (p: Project) => {
    const made = neighbours(p, 0, 3, NAMES);
    if (typeof made === 'number') throw new Error('full');
    return { ...p, patterns: p.patterns.map((pt, s) => made.find((m) => m.scene === s)?.pattern ?? pt) };
  };
  it('needs two places', () => expect(suggestRoute(oneBarProject())).toBe('few'));
  it('with two goes there and back, twice', () => {
    const p = { ...song(), arr: [], marks: [] };
    const q = put(p, suggestRoute(p));
    expect(parts(q).filter((x) => rideIn(q, x) === null).map((x) => q.patterns[x.scene].name)).toEqual(['Bare', 'Full', 'Bare', 'Full', 'Bare']);
  });
  it('makes a whole song of every beat of the shelf: places joined by rides, no hole, two or three minutes', () => {
    for (const b of BEATS) {
      const p = around(beatProject(b));
      const q = put(p, suggestRoute(p));
      const all = parts(q);
      const rides = all.filter((x) => rideIn(q, x) !== null);
      expect(rides.length).toBe(5);
      expect(all.length).toBe(11);
      all.forEach((x, i) => expect(rideIn(q, x) !== null).toBe(i % 2 === 1));
      expect(all.every((x) => x.scene >= 0)).toBe(true);
      const seconds = (arrBars(q.arr) * 240) / b.bpm;
      expect(seconds).toBeGreaterThan(100);
      expect(seconds).toBeLessThan(220);
      expect(q.marks!.length).toBe(6);
      // one clip at a time on a track
      for (let t = 0; t < q.tracks.length; t++) {
        const own = q.arr.filter((x) => x.track === t).sort((x, y) => x.start - y.start);
        own.forEach((x, i) => { if (i) expect(x.start).toBeGreaterThanOrEqual(blockEnd(own[i - 1])); });
      }
      const again = put(q, suggestRoute(q));
      expect(parts(again).length).toBe(11);
      expect(again.patterns.filter((pt) => pt.between).length).toBe(q.patterns.filter((pt) => pt.between).length);
    }
  }, 20_000); // the whole shelf: over the default 5 s on a busy runner
});

describe('a ride follows its places', () => {
  const ridden = () => { const p = song(); return put(p, setRide(p, 0, 4, 'even')); };
  const at = (p: Project) => parts(p)[1].scene;
  it('is worked out again when a clip of one of them changes', () => {
    const p = ridden();
    const q = structuredClone(p);
    const hat = q.tracks.findIndex((t) => t.kind === 'hat');
    q.patterns[1].steps[hat] = q.patterns[1].steps[hat].map((s, i) => (i % 4 === 0 ? hit([], 0.9) : { ...s, on: false }));
    const now = freshRides(p, q);
    expect([...now.keys()]).toEqual([at(p)]);
    expect(now.get(at(p))!.between).toEqual(p.patterns[at(p)].between);
    expect(now.get(at(p))!.steps[hat]).not.toEqual(p.patterns[at(p)].steps[hat]);
  });
  it('stays as it is when something else changes', () => {
    const p = ridden();
    const q = structuredClone(p);
    q.patterns[1].name = 'New name';
    q.patterns[4].steps[0][3] = hit([], 1);
    q.patterns[4].has[0] = true;
    q.tracks[0].preset = 'other';
    q.bpm = 99;
    expect(freshRides(p, q).size).toBe(0);
  });
  it('is only a scene once somebody has changed it by hand', () => {
    const p = ridden();
    const q = structuredClone(p);
    q.patterns[at(p)].steps[0][3] = hit([], 1);
    const now = freshRides(p, q);
    expect(now.get(at(p))!.between).toBeUndefined();
    expect(now.get(at(p))!.steps[0][3].on).toBe(true);
  });
  it('turns with a knob it moves', () => {
    const p = ridden();
    const q = structuredClone(p);
    const bass = q.tracks.findIndex((t) => t.kind === 'bass');
    q.tracks[bass].vol = -20;
    const now = freshRides(p, q).get(at(p))!;
    const vol = now.auto!.find((e) => e.track === bass && e.param === 'vol')!;
    expect(vol.points[vol.points.length - 1].v).toBeLessThan(-19);
  });
});
