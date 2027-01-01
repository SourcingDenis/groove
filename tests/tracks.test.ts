import { describe, expect, it } from 'vitest';
import { defaultProject, type Project } from '../src/model';
import { addTrack, moveTrack, removeTrack, renameTrack, MAX_TRACKS, uniqueName } from '../src/tracks';
import { Store } from '../src/store/store';
import { migrate } from '../src/model';
import { defaultDevice } from '../src/devices';
import { plainProject } from './fixtures';

function rich(): Project {
  const p = plainProject();
  const n = p.tracks.length;
  p.patterns[0].steps[3][0].on = true; // Bass
  p.patterns[0].steps[3][0].notes = [40];
  p.patterns[0].auto = [{ track: 3, param: 'vol', points: [{ t: 0, v: -6 }] }, { track: 5, param: 'pan', points: [{ t: 0, v: 0.2 }] }];
  p.arr = [{ track: 3, scene: 0, start: 0, bars: 2 }, { track: 5, scene: 1, start: 2, bars: 1 }, { track: 0, scene: 0, start: 0, bars: 1 }];
  p.muteScenes[0] = { muted: Array.from({ length: n }, (_, i) => i === 3), solo: Array.from({ length: n }, () => false) };
  return p;
}
const consistent = (p: Project) => {
  const n = p.tracks.length;
  for (const pt of p.patterns) {
    expect(pt.steps.length).toBe(n); expect(pt.trackLen.length).toBe(n); expect(pt.has.length).toBe(n);
    for (const e of pt.auto ?? []) expect(e.track).toBeLessThan(n);
  }
  for (const b of p.arr) expect(b.track).toBeLessThan(n);
  for (const m of p.muteScenes) if (m) { expect(m.muted.length).toBe(n); expect(m.solo.length).toBe(n); }
};

describe('track management', () => {
  it('adds a track with an empty row in every scene, and respects the limit', () => {
    const p = rich();
    const n = p.tracks.length;
    expect(addTrack(p, 'bass')).toBe(true);
    expect(p.tracks.length).toBe(n + 1);
    expect(p.tracks[n].name).toBe('Bass 2');
    consistent(p);
    expect(p.patterns[0].has[n]).toBe(false);
    while (p.tracks.length < MAX_TRACKS) addTrack(p, 'hat');
    expect(addTrack(p, 'hat')).toBe(false);
    consistent(p);
    expect(migrate(JSON.parse(JSON.stringify(p)))).not.toBeNull();
  });

  it('removes a track and its clips, automation and blocks; the rest shift down', () => {
    const p = rich();
    expect(removeTrack(p, 3)).toBe(true);
    consistent(p);
    expect(p.tracks.some((t) => t.kind === 'bass')).toBe(false);
    expect(p.patterns[0].auto).toEqual([{ track: 4, param: 'pan', points: [{ t: 0, v: 0.2 }] }]);
    expect(p.arr).toEqual([{ track: 4, scene: 1, start: 2, bars: 1 }, { track: 0, scene: 0, start: 0, bars: 1 }]);
    expect(p.muteScenes[0]!.muted.some(Boolean)).toBe(false);
  });

  it('will not remove the last track', () => {
    const p = plainProject();
    while (p.tracks.length > 1) removeTrack(p, 0);
    expect(removeTrack(p, 0)).toBe(false);
  });

  it('moves a track and everything that points at it', () => {
    const p = rich();
    expect(moveTrack(p, 3, 0)).toBe(true);
    consistent(p);
    expect(p.tracks[0].kind).toBe('bass');
    expect(p.patterns[0].steps[0][0].notes).toEqual([40]);
    expect(p.patterns[0].auto!.map((e) => e.track).sort()).toEqual([0, 5]);
    expect(p.arr.find((b) => b.bars === 2)!.track).toBe(0);
    expect(p.arr.find((b) => b.scene === 1)!.track).toBe(5);
    expect(p.arr.find((b) => b.scene === 0 && b.bars === 1)!.track).toBe(1); // the kick moved from 0 to 1
    expect(p.muteScenes[0]!.muted[0]).toBe(true);
    expect(moveTrack(p, 0, 0)).toBe(false);
    expect(moveTrack(p, 0, 99)).toBe(false);
  });

  it('renames, trims and refuses empty names; unique names count up', () => {
    const p = plainProject();
    expect(renameTrack(p, 0, '  Sub kick  ')).toBe(true);
    expect(p.tracks[0].name).toBe('Sub kick');
    expect(renameTrack(p, 0, '   ')).toBe(false);
    expect(uniqueName(p, 'Sub kick')).toBe('Sub kick 2');
  });

  it('is one undo step and undo restores every structure', () => {
    const st = new Store(rich());
    const before = JSON.stringify(st.get());
    st.removeTrack(3);
    expect(st.get().tracks.length).toBe(7);
    st.undo();
    expect(JSON.stringify(st.get())).toBe(before);
    st.moveTrack(3, 0); st.undo();
    expect(JSON.stringify(st.get())).toBe(before);
    st.addTrack('lead'); st.undo();
    expect(JSON.stringify(st.get())).toBe(before);
  });
});

describe('the order of a ride', () => {
  it('and what a compressor listens to move together', () => {
    const p = plainProject();
    const d = defaultDevice('comp', 'c');
    d.params.key = 1;
    p.tracks[3].devices = [d];
    p.patterns[2] = { ...p.patterns[0], name: 'ride', between: { a: 0, b: 1, shape: 'even', first: [0], last: [3] } };
    moveTrack(p, 0, 3);
    expect(p.tracks[2].devices[0].params.key).toBe(4);
    expect(p.patterns[2].between).toMatchObject({ first: [3], last: [2] });
  });
  it('goes with its tracks when they move or go, and what is no order is dropped on load', () => {
    const p = plainProject();
    p.patterns[2] = { ...p.patterns[0], name: 'ride', between: { a: 0, b: 1, shape: 'even', first: [0, 2], last: [3] } };
    moveTrack(p, 0, 3);
    expect(p.patterns[2].between).toMatchObject({ first: [1, 3], last: [2] });
    removeTrack(p, 3);
    expect(p.patterns[2].between).toMatchObject({ first: [1], last: [2] });
    removeTrack(p, 2);
    expect(p.patterns[2].between!.last).toBeUndefined();
    const raw = JSON.parse(JSON.stringify(p));
    raw.patterns[2].between.first = [1, 1, -1, 99, 'x'];
    raw.patterns[2].between.last = [1, 0];
    expect(migrate(raw)!.patterns[2].between).toMatchObject({ first: [1], last: [0] });
    raw.patterns[2].between.first = 'no';
    raw.patterns[2].between.last = [];
    expect(Object.keys(migrate(raw)!.patterns[2].between!)).toEqual(['a', 'b', 'shape']);
  });
});
