import { describe, expect, it } from 'vitest';
import { BEATS, SOUNDS, STEPS } from '../src/ui/site/ring';
import { anchorOf, nearest } from '../src/ui/site/story/gesture';

describe('the wheel at the end of the landing page', () => {
  it('its beats fill the wheel and start on the kick', () => {
    for (const b of BEATS) {
      expect(b.map((r) => r.length)).toEqual(SOUNDS.map(() => STEPS));
      expect(b[0][0]).toBe(true);
    }
  });
  it('a stop with one step is held by its lower end, so the way down is free', () => {
    expect(anchorOf(0, 1, 500)).toBe(498);
    expect(nearest(250, 1, 500)).toBe(0);
  });
});
