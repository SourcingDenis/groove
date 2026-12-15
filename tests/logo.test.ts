import { describe, expect, it } from 'vitest';
import { BEATS, CELLS, LOGO_AMBER, LOGO_DIM_BEAT, LOGO_INK, barStep, cellColour } from '../src/ui/logo';

const frame = (s: number) => CELLS.map((_, i) => cellColour(i, s));

describe('logo', () => {
  it('has the 13 ring steps and the two crossbar pads, in drawing order', () => {
    expect(CELLS.length).toBe(15);
    expect(CELLS.slice(0, 13).every((c) => c.tag === 'path')).toBe(true);
    expect(CELLS.slice(13).every((c) => c.tag === 'rect')).toBe(true);
  });
  it('is still when stopped: the beats lit', () => {
    expect(frame(-1).filter((c) => c === LOGO_AMBER).length).toBe(BEATS.size);
  });
  it('runs one lap per bar, one cell per 16th, starting on the downbeat', () => {
    expect([0, 1, 15, 16, 17, 31, 32].map(barStep)).toEqual([0, 1, 15, 0, 1, 15, 0]);
    expect(barStep(-1)).toBe(-1);
    for (let s = 0; s < 15; s++) {
      const f = frame(s);
      expect(f[s]).toBe(LOGO_AMBER);
      expect(f.filter((c) => c === LOGO_AMBER).length).toBe(1);
    }
    // the 16th step is a breath: no head on the letter
    expect(frame(15)).not.toContain(LOGO_AMBER);
  });
  it('marks the cells the beats land on, and leaves a short trail', () => {
    const f = frame(6);
    expect([0, 8, 12].map((i) => f[i])).toEqual([LOGO_DIM_BEAT, LOGO_DIM_BEAT, LOGO_DIM_BEAT]);
    expect(f[5]).not.toBe(LOGO_INK);
    expect(f[4]).not.toBe(LOGO_INK);
    expect(f[3]).toBe(LOGO_INK);
  });
});
