import { describe, expect, it, vi } from 'vitest';
import { emptyScene } from '../src/arrangement';
import { envelopesOf } from '../src/automation';
import { mixOf, placesOf, rideIn, sceneState, sharesAt } from '../src/map';
import { emptyPattern, hit, type Project } from '../src/model';
import { neighbours } from '../src/neighbours';
import { parts, removePart, type SongEdit } from '../src/parts';
import { placeAt, seenAt, turned } from '../src/place';
import { refused, setRide, suggestRoute } from '../src/rides';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const [KICK, , HAT, BASS, LEAD, CHORD] = [0, 1, 2, 3, 4, 5];
const NAMES = { bare: 'Bare', denser: 'Denser', darker: 'Darker', contrast: 'Contrast' };

/** scene 0 as it is; scene 1 without kick and lead, eight bars of the song each */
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
const curve = (p: Project, scene: number, track: number, param: string) => envelopesOf(p.patterns[scene], track).find((e) => e.param === param)?.points;

describe('a knob turned at a place', () => {
  it('changes that place alone', () => {
    const p = two();
    const s = new Store(p);
    s.here = sceneState(p, 0);
    const [vol, tone] = [p.tracks[BASS].vol, p.tracks[BASS].params.tone];
    s.setMix(BASS, 'vol', -20);
    s.setParam(BASS, 'tone', 0.3);
    expect(curve(s.get(), 0, BASS, 'vol')).toEqual([{ t: 0, v: -20 }]);
    expect(curve(s.get(), 0, BASS, 'tone')).toEqual([{ t: 0, v: 0.3 }]);
    expect(s.get().tracks[BASS]).toMatchObject({ vol, params: { tone } });
    expect(s.get().patterns[1]).toBe(p.patterns[1]);
    // what the panel shows there, and what it shows at the other one
    expect(seenAt(s.get(), sceneState(s.get(), 0)).tracks[BASS]).toMatchObject({ vol: -20, params: { tone: 0.3 } });
    expect(seenAt(s.get(), sceneState(s.get(), 1)).tracks[BASS]).toMatchObject({ vol, params: { tone } });
  });
  it('and an effect too, but its on and off are for the whole track', () => {
    const p = two();
    const s = new Store(p);
    const id = s.addDevice(CHORD, 'filter')!;
    s.here = sceneState(p, 0);
    const own = s.get().tracks[CHORD].devices[0].params.cutoff;
    s.setDeviceParam(CHORD, id, 'cutoff', 500);
    expect(s.get().tracks[CHORD].devices[0].params.cutoff).toBe(own);
    expect(curve(s.get(), 0, CHORD, `d:${id}.cutoff`)).toEqual([{ t: 0, v: 500 }]);
    s.toggleDevice(CHORD, id);
    expect(s.get().tracks[CHORD].devices[0].on).toBe(false);
  });
  it('several knobs of an effect turned at once are one step, and what no curve can move stays the track\'s', () => {
    const p = two();
    const s = new Store(p);
    const id = s.addDevice(CHORD, 'comp')!;
    const before = s.get();
    const own = before.tracks[CHORD].devices[0].params;
    s.here = sceneState(before, 0);
    // a handle dragged: two knobs a move, and the track to listen to untouched among them
    for (const threshold of [-30, -36]) s.setDeviceParams(CHORD, id, { threshold, ratio: 8, key: own.key });
    expect(curve(s.get(), 0, CHORD, `d:${id}.threshold`)).toEqual([{ t: 0, v: -36 }]);
    expect(curve(s.get(), 0, CHORD, `d:${id}.ratio`)).toEqual([{ t: 0, v: 8 }]);
    expect(curve(s.get(), 0, CHORD, `d:${id}.key`)).toBeUndefined();
    expect(s.get().tracks[CHORD].devices[0].params).toEqual(own);
    s.undo();
    expect(s.get()).toBe(before);
    s.setDeviceParams(CHORD, id, { key: 1 });
    expect(s.get().tracks[CHORD].devices[0].params.key).toBe(1);
  });
  it('back where the track has it, nothing is left of it', () => {
    const p = two();
    const s = new Store(p);
    s.here = sceneState(p, 0);
    s.setMix(BASS, 'vol', -20);
    s.setMix(BASS, 'vol', p.tracks[BASS].vol);
    expect(s.get().patterns[0].auto).toBeUndefined();
  });
  it('is one undo step however long it is dragged', () => {
    const p = two();
    const s = new Store(p);
    s.here = sceneState(p, 0);
    for (const v of [-10, -12, -15]) s.setMix(BASS, 'vol', v);
    s.undo();
    expect(s.get()).toBe(p);
  });
  it('a curve keeps its shape, also when it was pushed against the end and back', () => {
    const p = two();
    p.patterns[0].auto = [{ track: BASS, param: 'tone', points: [{ t: 0, v: 0.5 }, { t: 16, v: 0.9 }] }];
    const s = new Store(p);
    s.here = sceneState(p, 0);
    s.setParam(BASS, 'tone', 0.9);
    expect(curve(s.get(), 0, BASS, 'tone')).toEqual([{ t: 0, v: 0.9 }, { t: 16, v: 1 }]);
    s.setParam(BASS, 'tone', 0.4);
    expect(curve(s.get(), 0, BASS, 'tone')).toEqual([{ t: 0, v: 0.4 }, { t: 16, v: 0.8 }]);
  });
  it('a track that is silent there, and a knob no curve can move, are the track\'s own', () => {
    const p = two();
    const s = new Store(p);
    s.here = sceneState(p, 1);
    s.setMix(KICK, 'vol', -20);
    expect(s.get().tracks[KICK].vol).toBe(-20);
    s.setDuck(BASS, 0.9);
    expect(s.get().tracks[BASS].duck).toBe(0.9);
    expect(turned(p.patterns[0], p.tracks[BASS], BASS, 'nonsense', 1)).toEqual([]);
  });
  it('while a take records, the take writes it', () => {
    const p = two();
    const s = new Store(p);
    s.here = sceneState(p, 0);
    s.takeKey = () => 'autorec:1';
    s.paramHook = (t, param, v) => s.recordMove(0, t, param, 4, v, 1);
    s.setMix(BASS, 'vol', -20);
    expect(curve(s.get(), 0, BASS, 'vol')).toEqual([{ t: 4, v: -20 }]);
    // nothing is recorded before the first step is heard: it is a knob like any other
    s.paramHook = vi.fn();
    s.setMix(BASS, 'pan', 0.5);
    expect(curve(s.get(), 0, BASS, 'pan')).toEqual([{ t: 0, v: 0.5 }]);
  });
});

describe('a place made where you stand', () => {
  it('goes into an empty scene, at that point, and is all that is heard there', () => {
    const p = two();
    const made = placeAt(p, placesOf(p), [0.5, 0.5])!;
    expect(made.scene).toBe(2);
    expect(made.pattern).toMatchObject({ at: [0.5, 0.5] });
    expect(made.pattern.name).toMatch(/^(Calm × .+|.+ × Calm)$/);
    const s = new Store(p);
    s.addPlaces([made], made.scene);
    expect(s.get().current).toBe(2);
    const places = placesOf(s.get());
    expect(mixOf(places, sharesAt(places, 0.5, 0.5))).toEqual([{ state: sceneState(s.get(), 2), w: 1 }]);
    s.undo();
    expect(s.get()).toBe(p);
  });
  it('has a name of its own, and needs an empty scene', () => {
    const p = two();
    const a = placeAt(p, placesOf(p), [0.5, 0.5])!;
    p.patterns[a.scene] = a.pattern;
    p.patterns[a.scene].at = [0.5, 0.05];
    const b = placeAt(p, placesOf(two()), [0.5, 0.5])!;
    expect(b.pattern.name).toBe(`${a.pattern.name} 2`);
    p.patterns = p.patterns.map((pt) => (pt.has.some(Boolean) ? pt : { ...p.patterns[0], at: undefined }));
    expect(placeAt(p, placesOf(p), [0.5, 0.5])).toBeNull();
  });
  it('is dragged in one step, and let go to where its sound puts it', () => {
    const s = new Store(two());
    const was = s.get();
    for (let i = 1; i <= 5; i++) s.movePlace(1, [i / 10, 0.2], '7');
    expect(placesOf(s.get()).find((q) => q.scene === 1)).toMatchObject({ x: 0.5, y: 0.2 });
    s.movePlace(1, null);
    expect(s.get().patterns[1].at).toBeUndefined();
    s.undo();
    s.undo();
    expect(s.get()).toBe(was);
  });
});

describe('a pinned track', () => {
  const bars = (p: Project, t: number) => p.arr.filter((b) => b.track === t).sort((a, b) => a.start - b.start).map((b) => `${p.patterns[b.scene].between ? '~' : b.scene}:${b.start}+${b.bars}`);
  it('plays its clip everywhere, and has no part in the rides of the song', () => {
    const p = two();
    const s = new Store(p);
    const ride = setRide(p, 0, 4, 'even');
    if (refused(ride)) throw new Error('no ride');
    s.setRoute(ride);
    expect(bars(s.get(), HAT)[1]).toBe('~:4+4');
    s.pinTrack(HAT, 0);
    expect(placesOf(s.get()).every((q) => q.state[HAT] === 0)).toBe(true);
    // the hat goes on over the bars of the ride
    expect(bars(s.get(), HAT)[0]).toBe('1:0+8');
    expect(bars(s.get(), KICK)[0]).toBe('~:4+4');
    expect(parts(s.get()).filter((x) => rideIn(s.get(), x) !== null).length).toBe(1);
    s.pinTrack(HAT, null);
    expect(bars(s.get(), HAT)[1]).toBe('~:4+4');
    expect(s.get().tracks[HAT]).not.toHaveProperty('pin');
    s.undo();
    s.undo();
    s.undo();
    expect(s.get()).toBe(p);
  });
});

describe('the song across the map', () => {
  const ridden = () => {
    const s = new Store(two());
    const ride = setRide(s.get(), 0, 4, 'even');
    if (refused(ride)) throw new Error('no ride');
    s.setRoute(ride);
    return s;
  };
  const rideOf = (p: Project) => p.patterns.find((pt) => pt.between);
  it('a ride follows an edit of its place, in the same undo step', () => {
    const s = ridden();
    const was = s.get();
    s.setRow(HAT, was.patterns[0].steps[HAT].map((x, i) => (i % 2 ? hit([], 1) : { ...x, on: false })), 'roll:1');
    expect(s.get().current).toBe(0);
    expect(rideOf(s.get())!.steps[HAT]).not.toEqual(rideOf(was)!.steps[HAT]);
    s.undo();
    expect(s.get()).toBe(was);
  });
  it('and a knob of the place, or of the whole track', () => {
    const s = ridden();
    s.here = sceneState(s.get(), 0);
    s.setMix(CHORD, 'vol', -30);
    const end = () => envelopesOf(rideOf(s.get()), CHORD).find((e) => e.param === 'vol')!.points.at(-1)!.v;
    expect(end()).toBe(-30);
    s.here = null;
    s.setMix(BASS, 'vol', -30);
    // both ends have the bass where the track has it: the ride has no need of a curve
    expect(envelopesOf(rideOf(s.get()), BASS)).toEqual([]);
  });
  it('changed by hand it is a scene like any other, and stays', () => {
    const s = ridden();
    const scene = s.get().patterns.findIndex((pt) => pt.between);
    s.selectPattern(scene);
    s.toggleStep(KICK, 3);
    expect(s.get().patterns[scene].between).toBeUndefined();
    const by = s.get().patterns[scene];
    s.selectPattern(0);
    s.toggleStep(HAT, 1);
    expect(s.get().patterns[scene]).toEqual(by);
  });
  it('tracks that change places take the ride along', () => {
    const s = ridden();
    s.moveTrack(HAT, 1);
    expect(rideOf(s.get())!.between).toEqual({ a: 1, b: 0, shape: 'even' });
  });
  it('a part taken out of the song leaves no ride to nowhere', () => {
    const s = ridden();
    expect(s.arrSetSong(removePart(s.get(), 2) as SongEdit, true)).toBe(true);
    expect(rideOf(s.get())).toBeUndefined();
  });
  it('a command of the Board on a part moves the ride before it to its new clips', () => {
    const s = ridden();
    const [, , drop] = parts(s.get());
    const own = structuredClone(s.get().patterns[0]);
    own.name = 'Own';
    s.applyChange({ scenes: [{ scene: 9, pattern: { ...own, at: undefined } }], arr: s.get().arr.map((b) => (b.start === drop.start ? { ...b, scene: 9 } : b)), marks: [] });
    expect(rideOf(s.get())!.between).toEqual({ a: 1, b: 9, shape: 'even' });
    expect(s.get().patterns.filter((pt) => pt.between).length).toBe(1);
  });
  it('is laid out over the neighbours of a loop, and plays', () => {
    const s = new Store(plainProject());
    const made = neighbours(s.get(), 0, 1, NAMES);
    if (typeof made === 'number') throw new Error('full');
    s.addPlaces(made);
    const way = suggestRoute(s.get());
    if (refused(way)) throw new Error('no way');
    expect(s.setRoute(way, true)).toBe(true);
    expect(s.get().mode).toBe('arrangement');
    expect(parts(s.get()).length).toBe(11);
    // the same again: rides that are as they were stay rides
    const again = suggestRoute(s.get());
    if (refused(again)) throw new Error('no way');
    s.setRoute(again, true);
    expect(s.get().patterns.filter((pt) => pt.between).length).toBeGreaterThan(2);
    const p = s.get();
    for (const x of parts(p)) if (rideIn(p, x) !== null) expect(p.patterns[rideIn(p, x)!].length).toBe(x.bars * 16);
  });
  it('another song gives the scenes of its rides back, and undo brings them again', () => {
    const s = ridden();
    const was = s.get();
    s.arrFromScenes([0, 1]);
    expect(rideOf(s.get())).toBeUndefined();
    expect(s.get().patterns.filter((pt) => pt.has.some(Boolean)).length).toBe(2);
    s.undo();
    expect(s.get()).toBe(was);
    s.arrClear();
    expect(rideOf(s.get())).toBeUndefined();
  });
  it('a ride taken off the timeline by hand can be put back; its scene is used again when no other is empty', () => {
    const s = ridden();
    const ride = s.get().patterns.findIndex((pt) => pt.between);
    for (const b of s.get().arr.filter((x) => x.scene === ride)) s.arrRemove(b.track, b.start);
    expect(s.get().patterns[ride].between).toBeTruthy();
    const p = structuredClone(s.get());
    p.patterns = p.patterns.map((pt) => (pt.has.some(Boolean) ? pt : { ...structuredClone(p.patterns[0]), at: undefined }));
    expect(emptyScene(p.patterns)).toBe(-1);
    expect(placeAt(p, placesOf(p), [0.5, 0.5])!.scene).toBe(ride);
    const again = setRide({ ...p, arr: two().arr }, 0, 2, 'late');
    if (refused(again)) throw new Error('no ride');
    expect(again.scenes.map((x) => x.scene)).toEqual([ride]);
  });
  it('a sketch session does not let the song that is there go', () => {
    const s = ridden();
    s.sketchUntil = Date.now() + 1e6;
    expect(s.setRoute({ scenes: [], arr: [], marks: [], arrLoop: null }, true)).toBe(false);
    expect(s.get().arr.length).toBeGreaterThan(0);
  });
});

describe('a copy of a place', () => {
  it('has the music, and stands where its scene stood', () => {
    const s = new Store(two());
    s.copyPattern();
    s.selectPattern(3);
    s.pastePattern();
    expect(s.get().patterns[3].at).toBeUndefined();
    expect(s.get().patterns[3].steps).toEqual(s.get().patterns[0].steps);
    s.selectPattern(1);
    s.pastePattern();
    expect(s.get().patterns[1].at).toEqual([0.2, 0.3]);
  });
  it('of a ride is a scene like any other', () => {
    const p = two();
    const ride = setRide(p, 0, 4, 'even');
    if (refused(ride)) throw new Error('no ride');
    const s = new Store(p);
    s.setRoute(ride);
    s.selectPattern(ride.scenes[0].scene);
    s.copyPattern();
    s.selectPattern(5);
    s.pastePattern();
    expect(s.get().patterns[5].between).toBeUndefined();
    expect(s.get().patterns[5].has.some(Boolean)).toBe(true);
  });
});

describe('a scene that was emptied', () => {
  it('forgets where it stood', () => {
    const s = new Store(two());
    s.deleteClips([HAT], 1);
    expect(s.get().patterns[1].at).toEqual([0.2, 0.3]);
    s.deleteClips(s.get().tracks.map((_, t) => t), 1);
    expect(s.get().patterns[1].at).toBeUndefined();
  });
  it('takes no place on the map', () => {
    const p = two();
    p.patterns[1] = emptyPattern('Calm', p.tracks.length);
    expect(placesOf({ ...p, arr: [] }).map((q) => q.scene)).toEqual([0]);
  });
});
