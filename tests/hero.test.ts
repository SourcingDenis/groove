import { describe, expect, it } from 'vitest';
import { hit, STEP, wall } from '../src/ui/site/hero';
import { TRACKS } from '../src/ui/site/story/beat';

describe('hero wall', () => {
  it('covers the screen and keeps the whole word on it', () => {
    for (const [w, h] of [[320, 568], [390, 664], [750, 342], [768, 1024], [1280, 720], [2560, 1080]]) {
      const a = wall(w, h);
      const at = `${w}x${h}`;
      expect(a.left, at).toBeLessThanOrEqual(0);
      expect(a.top, at).toBeLessThanOrEqual(0);
      expect(a.left + a.cols * a.cell, at).toBeGreaterThanOrEqual(w - 1);
      expect(a.top + a.rows * a.cell, at).toBeGreaterThanOrEqual(h - 1);
      const word = a.pads.filter((p) => p.letter >= 0);
      expect(new Set(word.map((p) => p.letter)).size, at).toBe(TRACKS.length);
      for (const p of word) {
        expect(a.left + p.x * a.cell, at).toBeGreaterThanOrEqual(0);
        expect(a.left + (p.x + 1) * a.cell, at).toBeLessThanOrEqual(w);
        expect(a.top + p.y * a.cell, at).toBeGreaterThanOrEqual(0);
        // the buttons stand under it
        expect(a.top + (p.y + 1) * a.cell, at).toBeLessThanOrEqual(h * 0.8);
      }
    }
  });
  it('every letter is hit when its track plays, bar after bar', () => {
    TRACKS.forEach((t, i) => {
      for (const s of t.hits) expect(hit(i, (s + 16) * STEP)).toBeCloseTo(1, 5);
      expect(hit(i, (t.hits[1] - 0.1) * STEP)).toBeLessThan(0.5);
    });
  });
});
