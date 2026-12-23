import { describe, expect, it } from 'vitest';
import { CELLS, LIT, LOGO_AMBER, LOGO_INK, barCell, cellColour } from '../src/ui/logo';

const frame = (s: number) => CELLS.map((_, i) => cellColour(i, s));

describe('logo', () => {
  it('has seven ring steps and the crossbar, in drawing order', () => {
    expect(CELLS.map((c) => c.tag)).toEqual([...Array(7).fill('path'), 'rect']);
  });
  it('is still when stopped: only the crossbar lit', () => {
    expect(LIT).toBe(7);
    expect(frame(-1)).toEqual([...Array(7).fill(LOGO_INK), LOGO_AMBER]);
  });
  it('runs one lap per bar, one cell per 8th, starting on the downbeat', () => {
    expect([0, 1, 2, 14, 15, 16, 31, 32].map(barCell)).toEqual([0, 0, 1, 7, 7, 0, 7, 0]);
    expect(barCell(-1)).toBe(-1);
    for (let s = 0; s < 8; s++) {
      const f = frame(s);
      expect(f[s]).toBe(LOGO_AMBER);
      expect(f.filter((c) => c === LOGO_AMBER).length).toBe(1);
    }
  });
  it('leaves a trail of one cell', () => {
    const f = frame(5);
    expect(f[4]).not.toBe(LOGO_INK);
    expect(f[3]).toBe(LOGO_INK);
  });
});
