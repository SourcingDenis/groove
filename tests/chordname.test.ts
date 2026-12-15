import { describe, expect, it } from 'vitest';
import { chordName } from '../src/notes';

describe('chordName', () => {
  it('names chords the app can build, in any octave and inversion', () => {
    expect(chordName([57, 60, 64, 67])).toBe('Am7'); // A3 C4 E4 G4
    expect(chordName([60, 64, 67])).toBe('C');
    expect(chordName([64, 67, 72])).toBe('C'); // first inversion
    expect(chordName([62, 65, 69])).toBe('Dm');
    expect(chordName([55, 59, 62, 65])).toBe('G7');
    expect(chordName([60, 65, 67])).toBe('Csus4');
  });
  it('gives nothing for single notes, intervals and unknown shapes', () => {
    expect(chordName([60])).toBeNull();
    expect(chordName([60, 67])).toBeNull();
    expect(chordName([60, 61, 62])).toBeNull();
  });
});
