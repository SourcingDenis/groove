import { describe, expect, it } from 'vitest';
import { BEATS, HOLE, padAt, SOUNDS, STEPS } from '../src/ui/site/ring';
import { anchorOf, nearest } from '../src/ui/site/story/gesture';

describe('the wheel at the end of the landing page', () => {
  it('finds the pad under a finger, clockwise from the top', () => {
    const at = (step: number, d: number) => {
      const a = ((step + 0.5) / STEPS) * Math.PI * 2;
      return padAt(Math.sin(a) * d * 200, -Math.cos(a) * d * 200, 200);
    };
    for (let s = 0; s < STEPS; s++) {
      for (let i = 0; i < SOUNDS.length; i++) {
        expect(at(s, HOLE + ((1 - HOLE) * (i + 0.5)) / SOUNDS.length)).toEqual({ sound: i, step: s });
      }
    }
    expect(at(3, HOLE * 0.9)).toBeNull(); // the button
    expect(at(3, 1.01)).toBeNull();
  });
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
