import { describe, expect, it } from 'vitest';
import { walkPart } from '../src/lab/walk';
import type { PartOptions } from '../src/lab/build';
import { inScale } from '../src/notes';
import { RANGE } from '../src/lab/phrase';

const o: PartOptions = { key: { root: 9, scale: 'minor' }, mood: 'nostalgic', bars: 4, density: 0.6, seed: 1, style: 'auto' };

describe('takes walked from counted habits', () => {
  it('stays in the scale, the range and the clip, one voice', () => {
    for (const [role, range] of [['lead', RANGE.lead], ['bass', RANGE.bass], ['bells', RANGE.bell]] as const) {
      for (let seed = 0; seed < 50; seed++) {
        const hits = walkPart(role, { ...o, seed }, { from: [] })!;
        hits.forEach((h, i) => {
          expect(h.notes).toHaveLength(1);
          expect(inScale(h.notes[0], o.key)).toBe(true);
          expect(h.notes[0]).toBeGreaterThanOrEqual(range[0]);
          expect(h.notes[0]).toBeLessThanOrEqual(range[1]);
          expect(h.step + h.len!).toBeLessThanOrEqual(hits[i + 1]?.step ?? 64);
        });
      }
    }
  });
  it('is the same for the same seed and another for another', () => {
    expect(walkPart('lead', o, { from: [] })).toEqual(walkPart('lead', o, { from: [] }));
    expect(walkPart('lead', o, { from: [] })).not.toEqual(walkPart('lead', { ...o, seed: 2 }, { from: [] }));
  });
  it('writes no drums and no chords', () => {
    expect(walkPart('beat', o, { from: [] })).toBeNull();
    expect(walkPart('chords', o, { from: [] })).toBeNull();
  });
});
