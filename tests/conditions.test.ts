import { describe, expect, it } from 'vitest';
import { defaultProject, emptyStep, type Step } from '../src/model';
import { condLabel, stepPlays, triggerForTrack } from '../src/engine/sequencer';

const on = (extra: Partial<Step> = {}): Step => ({ ...emptyStep(), on: true, ...extra });
const passes = (s: Step, n = 8, fill = false) => Array.from({ length: n }, (_, i) => stepPlays(s, i, fill));

describe('step conditions', () => {
  it('a:b plays on the a-th of every b passes', () => {
    expect(passes(on({ every: [1, 2] }), 4)).toEqual([true, false, true, false]);
    expect(passes(on({ every: [2, 2] }), 4)).toEqual([false, true, false, true]);
    expect(passes(on({ every: [3, 4] }))).toEqual([false, false, true, false, false, false, true, false]);
  });

  it('first / not first', () => {
    expect(passes(on({ cond: 'first' }), 3)).toEqual([true, false, false]);
    expect(passes(on({ cond: 'notfirst' }), 3)).toEqual([false, true, true]);
  });

  it('combines FILL with a cycle, and ignores switched-off steps', () => {
    const s = on({ cond: 'fill', every: [1, 2] });
    expect(passes(s, 2, false)).toEqual([false, false]);
    expect(passes(s, 2, true)).toEqual([true, false]);
    expect(stepPlays({ ...emptyStep(), every: [1, 2] }, 0, false)).toBe(false);
  });

  it('clamps an out-of-range cycle', () => {
    expect(passes(on({ every: [5, 4] }), 4)).toEqual([false, false, false, true]);
    expect(stepPlays(on({ every: [1, 99] }), 8, false)).toBe(true);
  });

  it('labels conditions for the grid', () => {
    expect(condLabel(on())).toBe('');
    expect(condLabel(on({ every: [1, 4] }))).toBe('1:4');
    expect(condLabel(on({ cond: 'first' }))).toBe('1st');
    expect(condLabel(on({ cond: 'nofill', every: [2, 2] }))).toBe('¬F 2:2');
  });

  it('counts passes per track loop, so polymeter tracks cycle on their own length', () => {
    const p = defaultProject();
    const pt = p.patterns[0];
    pt.steps.forEach((row) => row.fill(emptyStep()));
    pt.trackLen[0] = 16;
    pt.trackLen[1] = 12;
    pt.steps[0][0] = on({ every: [1, 2] });
    pt.steps[1][0] = on({ every: [2, 2] });
    const fires = (track: number, pos: number) => triggerForTrack(p, 0, track, pos) !== null;
    expect([0, 16, 32].map((x) => fires(0, x))).toEqual([true, false, true]);
    expect([0, 12, 24, 36].map((x) => fires(1, x))).toEqual([false, true, false, true]);
  });
});
