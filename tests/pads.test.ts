import { describe, expect, it } from 'vitest';
import { chordLabel, hasKeys, padColumns, padsOf, pianoKeys, scaleChords, scaleNotes, velocityAt } from '../src/live/pads';
import { defaultProject, type Key } from '../src/model';
import { inScale, SCALES } from '../src/notes';
import { plainProject } from './fixtures';

const Am: Key = { root: 9, scale: 'minor' };

describe('pads: what they play', () => {
  it('a kit has a pad per drum, whichever drum was chosen', () => {
    const p = defaultProject();
    expect(padsOf(p, 0, 3).map((x) => x.track)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(padsOf(p, 4, 3)).toEqual(padsOf(p, 0, 3));
    expect(padsOf(p, 0, 3).every((x) => !x.notes.length)).toBe(true);
  });

  it('a synth has sixteen notes of the key, rising from its tonic', () => {
    const p = plainProject();
    p.key = Am;
    const pads = padsOf(p, 3, 1);
    expect(pads).toHaveLength(16);
    expect(pads[0]).toMatchObject({ label: 'A1', notes: [33], tonic: true });
    const notes = pads.map((x) => x.notes[0]);
    expect(notes).toEqual([...notes].sort((a, b) => a - b));
    expect(notes.every((n) => inScale(n, Am))).toBe(true);
    expect(pads.filter((x) => x.tonic).map((x) => x.label)).toEqual(['A1', 'A2', 'A3']);
  });

  it('a chord instrument has a chord of the key on each pad', () => {
    const p = plainProject();
    p.key = Am;
    const pads = padsOf(p, p.tracks.findIndex((t) => t.kind === 'chord'), 3);
    expect(pads.slice(0, 7).map((x) => x.label)).toEqual(['Am', 'B°', 'C', 'Dm', 'Em', 'F', 'G']);
    expect(pads.every((x) => x.notes.length === 3)).toBe(true);
  });

  it('no scale gives clusters instead of chords', () => {
    for (const scale of Object.keys(SCALES) as Key['scale'][]) {
      for (const ch of scaleChords({ root: 0, scale }, 3)) {
        const [a, b, c] = ch;
        expect(b - a, `${scale} ${chordLabel(ch)}`).toBeGreaterThanOrEqual(3);
        expect(c - b).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('audio has a pad per slice', () => {
    const p = plainProject();
    const i = p.tracks.findIndex((t) => t.kind === 'sampler');
    expect(padsOf(p, i, 3).map((x) => x.notes)).toEqual(Array.from({ length: p.tracks[i].slices }, (_, k) => [k]));
    expect(hasKeys(p, i)).toBe(false);
    expect(hasKeys(p, 3)).toBe(true);
  });

  it('nothing runs past the top of MIDI', () => {
    expect(Math.max(...scaleNotes({ root: 11, scale: 'pentaMinor' }, 8))).toBeLessThanOrEqual(127);
    expect(Math.max(...pianoKeys(Am, 9, true).map((k) => k.note))).toBeLessThanOrEqual(127);
  });

  it('a track that went away leaves no pads', () => {
    expect(padsOf(plainProject(), 99, 3)).toEqual([]);
  });
});

describe('pads: how they stand', () => {
  it('an upright phone never puts more than four in a row, and leaves no lone pad in a kit of six, eight or nine', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 16].map((n) => padColumns(n))).toEqual([1, 2, 3, 2, 3, 3, 4, 4, 3, 4, 4]);
  });
  it('sideways they spread out', () => {
    expect([2, 6, 8, 9, 12, 16].map((n) => padColumns(n, true))).toEqual([2, 6, 8, 6, 6, 8]);
  });
  it('a keyboard shows every note and says which fit the key', () => {
    const k = pianoKeys(Am, 3, true);
    expect(k).toHaveLength(13);
    expect(k[0]).toMatchObject({ note: 48, label: 'C3', black: false, fits: true });
    expect(k.filter((x) => x.fits && !x.black)).toHaveLength(8);
    expect(k.filter((x) => x.fits && x.black)).toHaveLength(0);
    expect(k.find((x) => x.tonic)?.label).toBe('A3');
  });
});

describe('pads: how hard a touch is', () => {
  it('higher is louder, the middle is firm, the lower edge is a ghost note', () => {
    expect(velocityAt(1)).toBe(1);
    expect(velocityAt(0.5)).toBeGreaterThan(0.8);
    expect(velocityAt(0)).toBeCloseTo(0.35);
    for (let i = 0; i < 10; i++) expect(velocityAt((i + 1) / 10)).toBeGreaterThan(velocityAt(i / 10));
  });
  it('stays in range when a finger slides off the pad', () => {
    expect(velocityAt(-3)).toBeCloseTo(0.35);
    expect(velocityAt(7)).toBe(1);
  });
});
