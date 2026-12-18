import { describe, expect, it } from 'vitest';
import { Store } from '../src/store/store';

const ons = (r: { on: boolean }[], n = r.length) => r.slice(0, n).flatMap((s, i) => (s.on ? [i] : []));

describe('store: developing material', () => {
  it('transforms a clip in one undo step; augment grows the scene', () => {
    const s = new Store();
    s.transformClip(3, 0, 'augment');
    const pt = s.get().patterns[0];
    expect(pt.length).toBe(32);
    expect(pt.trackLen[3]).toBe(32);
    expect(ons(pt.steps[3], 32)).toEqual([0, 12, 20]);
    expect(pt.steps.every((r) => r.length >= 32)).toBe(true);
    s.undo();
    expect(s.get().patterns[0].length).toBe(16);
    expect(ons(s.get().patterns[0].steps[3])).toEqual([0, 6, 10]);
  });

  it('does nothing on an empty slot', () => {
    const s = new Store();
    s.transformClip(4, 0, 'invert');
    expect(s.canUndo).toBe(false);
  });

  it('writes variations into the empty scenes below, one undo step', () => {
    const s = new Store();
    const to = s.variationsBelow(3, 0, 'clones', 4, 42);
    expect(to).toEqual([1, 2, 3, 4]);
    const p = s.get();
    for (const i of to) {
      expect(p.patterns[i].has[3]).toBe(true);
      expect(JSON.stringify(p.patterns[i].steps[3])).not.toBe(JSON.stringify(p.patterns[0].steps[3]));
      expect(p.patterns[i].has[0]).toBe(false);
    }
    // the same seed gives the same variations
    const t = new Store();
    t.variationsBelow(3, 0, 'clones', 4, 42);
    expect(JSON.stringify(t.get().patterns[2].steps[3])).toBe(JSON.stringify(p.patterns[2].steps[3]));
    s.undo();
    expect(s.get().patterns[1].has[3]).toBe(false);
    // skips filled slots
    s.duplicateClip(3, 0);
    expect(s.variationsBelow(3, 0, 'chain', 2, 1)).toEqual([2, 3]);
  });

  it('kick + bass, linear drums and split line are one step each', () => {
    const s = new Store();
    s.kickBass(0, 0, 3, 'duck');
    expect(ons(s.get().patterns[0].steps[3])).toEqual([6, 10]);
    s.linearDrums(0, [0, 1, 2], false);
    const pt = s.get().patterns[0];
    for (let i = 0; i < 16; i++) expect([0, 1, 2].filter((t) => pt.steps[t][i].on).length).toBeLessThanOrEqual(1);
    s.splitLine(0, 5, 6, 'alternate');
    expect(ons(s.get().patterns[0].steps[5])).toEqual([0]);
    expect(ons(s.get().patterns[0].steps[6])).toEqual([8]);
    expect(s.get().patterns[0].has[6]).toBe(true);
    s.undo(); s.undo(); s.undo();
    expect(ons(s.get().patterns[0].steps[3])).toEqual([0, 6, 10]);
  });
});
