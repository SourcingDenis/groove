import { describe, expect, it } from 'vitest';
import { defaultProject, hit } from '../src/model';
import { armedScene, barNotes, beatsLeft, laneOf, pads, rackOf, sidechain, sounding } from '../src/rack';

const at = (clip: number | null, pos: number) => ({ clip, queued: null, pos });
const track = (p: ReturnType<typeof defaultProject>, name: string) => p.tracks.findIndex((t) => t.name === name);

describe('the devices of the rack', () => {
  it('are the parts that were written, the drums as one machine, and the rest is spare', () => {
    const p = defaultProject();
    const { units, spare } = rackOf(p);
    expect(units.map((u) => u.name)).toEqual(['Drums', 'Bass', 'Chord']);
    expect(units[0].tracks).toHaveLength(6);
    expect(spare.map((t) => p.tracks[t].name)).toEqual(['Lead', 'Bell', 'Sample']);
  });
  it('leave out a drum that has no clip', () => {
    const p = defaultProject();
    const tom = track(p, 'Tom');
    p.patterns[0].has[tom] = false;
    p.patterns[0].steps[tom].forEach((s) => (s.on = false));
    const { units, spare } = rackOf(p);
    expect(units[0].tracks).not.toContain(tom);
    expect(spare).toContain(tom);
  });
  it('start the preferred scene that has a clip, else the first one', () => {
    const p = defaultProject();
    const [drums] = rackOf(p).units;
    expect(armedScene(p, drums, [3, 0])).toBe(0);
    p.patterns[3].has[drums.tracks[0]] = true;
    expect(armedScene(p, drums, [3, 0])).toBe(3);
    expect(armedScene(p, drums, [7])).toBe(0);
  });
});

describe('the display', () => {
  it('shows the bar that is played, and the first one while the track is silent', () => {
    const p = defaultProject();
    expect(laneOf(p, 0, at(0, 128 + 35), 0)).toMatchObject({ at: 35, bar: 2, bars: 8, scene: 0 });
    expect(laneOf(p, 0, at(null, -1), 0)).toMatchObject({ at: -1, bar: 0, scene: 0 });
    expect(laneOf(p, 0, undefined, 0).at).toBe(-1);
  });
  it('has no pads past the end of a short loop', () => {
    const p = defaultProject();
    p.patterns[0].trackLen[0] = 20;
    const row = pads(p, laneOf(p, 0, at(0, 17), 0));
    expect(row.slice(0, 5)).toEqual([1, 0, 0, 0, null]);
    expect(row).toHaveLength(16);
  });
  it('carries a long note over the bar line and names what sounds', () => {
    const p = defaultProject();
    const chord = track(p, 'Chord');
    p.patterns[0].steps[chord][12] = { ...hit([60, 64]), len: 8 };
    p.patterns[0].steps[chord][16].on = false;
    const l = laneOf(p, chord, at(0, 17), 0);
    expect(barNotes(p, l).notes.filter((n) => n.on)).toMatchObject([{ x: 0, w: 4, pitch: 60 }, { x: 0, w: 4, pitch: 64 }]);
    expect(sounding(p, l)).toEqual([60, 64]);
  });
  it('cuts a bass note where the next one starts', () => {
    const p = defaultProject();
    const bass = track(p, 'Bass');
    p.patterns[0].steps[bass][0].len = 16;
    expect(sounding(p, laneOf(p, bass, at(0, 5), 0))).toEqual([33]);
    expect(barNotes(p, laneOf(p, bass, at(0, 5), 0)).notes[0]).toMatchObject({ x: 0, w: 6 });
  });
});

describe('the wires', () => {
  it('count the beats to a launch', () => {
    expect(beatsLeft(0, 16)).toBe(4);
    expect(beatsLeft(13, 16)).toBe(1);
    expect(beatsLeft(18, 64)).toBe(12);
    expect(beatsLeft(5, 1)).toBe(1);
  });
  it('run the side chain from the kick to what it ducks, and not from a muted kick', () => {
    const p = defaultProject();
    const { units } = rackOf(p);
    expect(sidechain(p, units)).toEqual({ from: 'beat', to: units.slice(1).map((u) => u.id) });
    p.tracks[0].muted = true;
    expect(sidechain(p, units)).toBeNull();
  });
});
