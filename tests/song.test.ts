import { describe, expect, it } from 'vitest';
import { arrangementAt, songAt, songMoved, songNext, songStart } from '../src/arrangement';
import { defaultParams } from '../src/model';
import { macroDefaults, PRESETS } from '../src/presets';
import { doublePress, travel } from '../src/ui/range';

const arr = [{ track: 0, scene: 0, start: 0, bars: 4 }, { track: 0, scene: 1, start: 4, bars: 4 }]; // 8 bars
const loop = { start: 2, bars: 2 };
const run = (pos: number, n: number, lp: typeof loop | null = null) => { for (let i = 0; i < n; i++) pos = songNext(arr, lp, pos); return pos; };

describe('song position', () => {
  it('starts from the chosen bar, else the loop, else the beginning', () => {
    expect(songStart(arr, null, null)).toBe(0);
    expect(songStart(arr, loop, null)).toBe(32);
    expect(songStart(arr, loop, 5)).toBe(80);
    expect(songStart(arr, null, 8)).toBe(0); // the bar is gone
    expect(songStart(arr, { start: 9, bars: 2 }, 10)).toBe(160); // a loop over empty bars
  });

  it('runs into the loop from before it, plays on after it, goes round at the end', () => {
    expect(run(16, 16, loop)).toBe(32);
    expect(run(16, 16 + 32, loop)).toBe(32);
    expect(run(80, 16, loop)).toBe(96);
    expect(run(80, 48, loop)).toBe(0);
    expect(run(127, 1)).toBe(0);
  });

  it('a clip begun in the middle of its block is as far in as it would be', () => {
    const at = songAt(arr, 1, 0, 5 * 16);
    expect(at).toEqual({ bar: 5, tracks: [{ scene: 1, started: -16 }] });
  });

  it('is what arrangementAt plays, with and without a loop', () => {
    for (const lp of [null, loop]) {
      let pos = songStart(arr, lp, null);
      for (let g = 0; g < 300; g++) {
        expect(songAt(arr, 1, g, pos)).toEqual(arrangementAt(arr, 1, g, lp));
        pos = songNext(arr, lp, pos);
      }
    }
  });

  it('a loop set behind the playhead is entered on the same beat; one ahead is waited for', () => {
    expect(songMoved(arr, loop, 85)).toBe(37);
    expect(songMoved(arr, loop, 5)).toBe(5);
    expect(songMoved(arr.slice(0, 1), null, 85)).toBe(5);
  });
});

describe('knobs and sliders', () => {
  it('Shift is ten times finer', () => {
    expect(travel(50, 200, 2, false)).toBe(0.5);
    expect(travel(50, 200, 2, true)).toBeCloseTo(0.05);
  });

  it('a double press is two quick ones on one control and place', () => {
    const d = doublePress();
    expect([d('a', 0, 0, 0), d('a', 200, 2, 2), d('a', 300, 2, 2)]).toEqual([false, true, false]);
    expect([d('b', 1000, 0, 0), d('b', 1500, 0, 0), d('b', 1600, 40, 0), d('c', 1650, 40, 0)]).toEqual([false, false, false, false]);
  });

  it('a sound knob goes back to its preset, or to the plain default', () => {
    const p = PRESETS.kick.find((x) => x.params?.tone !== undefined)!;
    expect(macroDefaults({ kind: 'kick', preset: p.id }).tone).toBe(p.params!.tone);
    expect(macroDefaults({ kind: 'kick', preset: 'u:gone' })).toEqual(defaultParams());
  });
});
