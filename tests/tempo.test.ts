import { describe, expect, it } from 'vitest';
import { tapTempo } from '../src/tempo';

describe('tap tempo', () => {
  it('needs two taps', () => {
    expect(tapTempo([], 0).bpm).toBeNull();
  });
  it('reads the gap between taps', () => {
    let t = tapTempo([], 0);
    for (const at of [500, 1000, 1500]) t = tapTempo(t.taps, at);
    expect(t.bpm).toBe(120);
  });
  it('starts again after a pause', () => {
    let t = tapTempo([], 0);
    t = tapTempo(t.taps, 500);
    t = tapTempo(t.taps, 5000);
    expect(t.bpm).toBeNull();
    expect(t.taps).toEqual([5000]);
  });
  it('keeps the last six taps and clamps to 30-300', () => {
    let t = tapTempo([], 0);
    for (let i = 1; i <= 10; i++) t = tapTempo(t.taps, i * 100);
    expect(t.taps).toHaveLength(6);
    expect(t.bpm).toBe(300);
    expect(tapTempo([0], 1900).bpm).toBe(32);
  });
});
