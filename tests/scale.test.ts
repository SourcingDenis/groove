import { describe, expect, it } from 'vitest';
import { diatonicTriad, inScale, snapToScale, transposeInScale } from '../src/notes';
import type { Key } from '../src/model';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const aMinor: Key = { root: 9, scale: 'minor' };
const chromatic: Key = { root: 0, scale: 'chromatic' };

describe('scales', () => {
  it('knows which notes are in A minor', () => {
    expect([57, 59, 60, 62, 64, 65, 67].every((n) => inScale(n, aMinor))).toBe(true);
    expect(inScale(61, aMinor)).toBe(false);
  });

  it('snaps to the nearest key note, lower on a tie', () => {
    expect(snapToScale(61, aMinor)).toBe(60); // C# -> C (C and D are both 1 away)
    expect(snapToScale(63, { root: 0, scale: 'major' })).toBe(62);
  });

  it('moves by degrees across octaves', () => {
    expect(transposeInScale(57, 1, aMinor)).toBe(59);
    expect(transposeInScale(67, 1, aMinor)).toBe(69); // G -> A
    expect(transposeInScale(57, -1, aMinor)).toBe(55);
    expect(transposeInScale(57, 7, aMinor)).toBe(69);
    expect(transposeInScale(60, 1, chromatic)).toBe(61);
  });

  it('builds triads from the key', () => {
    expect(diatonicTriad(57, aMinor)).toEqual([57, 60, 64]); // Am
    expect(diatonicTriad(65, aMinor)).toEqual([65, 69, 72]); // F
  });
});

describe('transpose', () => {
  it('moves melodic tracks only, in key, as one undo step', () => {
    const s = new Store(plainProject());
    s.setKey(aMinor);
    const before = structuredClone(s.get().patterns[0].steps);
    s.transpose(1, 'step');
    s.transpose(1, 'step');
    const pt = s.get().patterns[0];
    expect(pt.steps[5][0].notes).toEqual([60, 64, 67]); // Am -> C (two degrees up)
    expect(pt.steps[0]).toEqual(before[0]); // kick untouched
    s.undo();
    expect(s.get().patterns[0].steps[5][0].notes).toEqual(before[5][0].notes);
  });

  it('moves by octaves', () => {
    const s = new Store(plainProject());
    const bass = s.get().patterns[0].steps[3][0].notes[0];
    s.transpose(-1, 'octave');
    expect(s.get().patterns[0].steps[3][0].notes[0]).toBe(bass - 12);
  });
});
