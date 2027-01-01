import { describe, expect, it } from 'vitest';
import { generateBass, mulberry32 } from '../src/lab/generate';
import { FIGURES, figureOf } from '../src/lab/minimalbass';
import { GENRES } from '../src/lab/starter';

const take = (style: string, seed: number, bars = 4) =>
  generateBass({ key: { root: 0, scale: 'dorian' }, mood: 'hypnotic', density: 0.45, bars, seed, style, kickSteps: [0, 4, 8, 12], chords: Array.from({ length: bars }, () => [48, 51, 55]) });
const seeds = Array.from({ length: 40 }, (_, i) => i + 1);

describe('minimal bass figures', () => {
  it('stay inside a phrase of two bars', () => {
    for (const f of FIGURES) for (const s of seeds) for (const x of figureOf(f, mulberry32(s))) {
      expect(x.at).toBeGreaterThanOrEqual(0);
      expect(x.at + x.len).toBeLessThanOrEqual(32);
    }
  });

  it.each(FIGURES)('%s is a hook: few pitches, on the one, and it comes back', (f) => {
    for (const s of seeds) {
      const hits = take(f, s);
      expect(new Set(hits.flatMap((h) => h.notes)).size).toBeLessThanOrEqual(5);
      expect(hits[0].step).toBe(0);
      const half = (from: number) => hits.filter((h) => h.step >= from && h.step < from + 32).map((h) => [h.step - from, h.notes[0]]);
      expect(half(32)).toEqual(half(0));
    }
  });

  it('the Minimal style asks for them', () => {
    expect(GENRES.find((g) => g.id === 'minimal')!.styles.bass).toBe('minimal');
  });
});
