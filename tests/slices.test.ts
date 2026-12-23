import { describe, expect, it } from 'vitest';
import { migrate } from '../src/model';
import { canCut, cutNear, cutsOf, moveCut, sliceAt, sliceOf } from '../src/slices';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const SAMPLER = 7;
function sampler() {
  const s = new Store(plainProject());
  s.setSlices(SAMPLER, 4);
  for (let i = 0; i < 4; i++) s.toggleStep(SAMPLER, i, i);
  const notes = () => s.get().patterns[s.get().current].steps[SAMPLER].slice(0, 4).map((x) => x.notes[0]);
  return { s, notes, track: () => s.get().tracks[SAMPLER] };
}

describe('slices', () => {
  it('are even until cut by hand', () => {
    expect(cutsOf({ slices: 4 })).toEqual([0.25, 0.5, 0.75]);
    expect(sliceAt({ slices: 4 }, 1)).toEqual([0.25, 0.5]);
    expect(sliceAt({ slices: 4 }, 9)).toEqual([0.75, 1]);
    expect(sliceAt({ slices: 1 }, 0)).toEqual([0, 1]);
    const t = { slices: 3, cuts: [0.1, 0.7] };
    expect([sliceAt(t, 0), sliceAt(t, 1), sliceAt(t, 2)]).toEqual([[0, 0.1], [0.1, 0.7], [0.7, 1]]);
    expect([0, 0.1, 0.69, 0.9].map((x) => sliceOf(t, x))).toEqual([0, 1, 1, 2]);
  });

  it('a cut is found near the pointer and cannot pass its neighbours', () => {
    const t = { slices: 3, cuts: [0.4, 0.5] };
    expect(cutNear(t, 0.46, 0.1)).toBe(1);
    expect(cutNear(t, 0.2, 0.1)).toBe(-1);
    expect(moveCut(t, 0, 0.9, 0.01)[0]).toBeCloseTo(0.49);
    expect(moveCut(t, 1, -1, 0.01)[1]).toBeCloseTo(0.41);
    expect(canCut(t, 0.405, 0.01)).toBe(false);
    expect(canCut({ slices: 16 }, 0.5, 0.001)).toBe(false);
  });

  it('steps keep their audio when a cut is added or removed', () => {
    const { s, notes, track } = sampler();
    expect(s.addCut(SAMPLER, 0.3, 0.01)).toBe(true);
    expect(track()).toMatchObject({ slices: 5, cuts: [0.25, 0.3, 0.5, 0.75] });
    expect(notes()).toEqual([0, 1, 3, 4]);
    s.removeCut(SAMPLER, 1);
    expect(track().cuts).toEqual([0.25, 0.5, 0.75]);
    expect(notes()).toEqual([0, 1, 2, 3]);
    s.undo();
    s.undo();
    expect(track().cuts).toBeUndefined();
    expect(notes()).toEqual([0, 1, 2, 3]);
  });

  it('a drag is one undo step; a number of slices or another sample starts even again', () => {
    const { s, track } = sampler();
    s.moveCut(SAMPLER, 0, 0.2, 0.01, 'a');
    s.moveCut(SAMPLER, 0, 0.1, 0.01, 'a');
    expect(track().cuts).toEqual([0.1, 0.5, 0.75]);
    s.undo();
    expect(track().cuts).toBeUndefined();
    s.redo();
    s.setSample(SAMPLER, 'x', 'x.wav');
    expect(track().cuts).toBeUndefined();
    s.moveCut(SAMPLER, 0, 0.2, 0.01, 'b');
    s.setSample(SAMPLER, null, '');
    expect(track()).toMatchObject({ sample: null, sampleName: '' });
    s.undo();
    expect(track()).toMatchObject({ sample: 'x', cuts: [0.2, 0.5, 0.75] });
    s.setSlices(SAMPLER, 8);
    expect(track().cuts).toBeUndefined();
  });

  it('broken cuts in a file are dropped, good ones kept', () => {
    const p = plainProject();
    p.tracks[SAMPLER].slices = 3;
    for (const [cuts, ok] of [[[0.2, 0.6], true], [[0.6, 0.2], false], [[0.2], false], [[0.2, 1.5], false], ['x', false]] as const) {
      const q = JSON.parse(JSON.stringify(p));
      q.tracks[SAMPLER].cuts = cuts;
      expect(migrate(q)!.tracks[SAMPLER].cuts !== undefined, String(cuts)).toBe(ok);
    }
  });
});
