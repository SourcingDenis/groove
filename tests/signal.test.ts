import { describe, expect, it } from 'vitest';
import { BASE_PARAMS, DEFAULT_MAP, mapSignal, MAX_RISE_PER_S, SignalTracker, TARGET_RANGE, VISUAL_TARGETS } from '../src/visual/signal';

const bins = (fn: (i: number) => number) => Float32Array.from({ length: 64 }, (_, i) => fn(i));
const DT = 1 / 60;

describe('SignalTracker', () => {
  it('stays near zero on silence', () => {
    const t = new SignalTracker();
    let s = t.update(DT, null);
    for (let i = 0; i < 60; i++) s = t.update(DT, null);
    expect(s.bass + s.mid + s.high + s.beat + s.kick).toBeLessThan(0.01);
  });

  it('separates bands', () => {
    const t = new SignalTracker();
    let s = t.update(DT, bins((i) => (i < 6 ? -30 : -100)));
    for (let i = 0; i < 40; i++) s = t.update(DT, bins((k) => (k < 6 ? -30 : -100)));
    expect(s.bass).toBeGreaterThan(0.8);
    expect(s.high).toBeLessThan(0.05);
    expect(s.centroid).toBeLessThan(0.2);
  });

  it('finds beats in a pulsing spectrum and not in a steady one', () => {
    const steady = new SignalTracker();
    let maxSteady = 0;
    for (let i = 0; i < 240; i++) maxSteady = Math.max(maxSteady, steady.update(DT, bins(() => -40)).beat);
    const pulsing = new SignalTracker();
    let beats = 0;
    let was = false;
    for (let i = 0; i < 240; i++) {
      const on = i % 30 < 3; // 2 Hz
      const s = pulsing.update(DT, bins(() => (on ? -20 : -80)));
      const hot = s.beat > 0.5;
      if (hot && !was) beats++;
      was = hot;
    }
    expect(beats).toBeGreaterThanOrEqual(6);
    expect(maxSteady).toBeLessThan(0.5);
  });

  it('kick hits swell with a bounded slope and decay', () => {
    const t = new SignalTracker();
    t.hit(0, 1, true);
    let prev = 0;
    let peak = 0;
    for (let i = 0; i < 30; i++) {
      const s = t.update(DT, null);
      expect(s.kick - prev).toBeLessThanOrEqual(MAX_RISE_PER_S * DT + 1e-9);
      prev = s.kick;
      peak = Math.max(peak, s.kick);
    }
    expect(peak).toBeGreaterThan(0.5);
    for (let i = 0; i < 120; i++) t.update(DT, null);
    expect(t.update(DT, null).kick).toBeLessThan(0.05);
  });

  it('pulses the track that was hit', () => {
    const t = new SignalTracker();
    t.hit(3, 0.8, false);
    const s = t.update(DT, null);
    expect(s.perTrack[3]).toBeGreaterThan(0.5);
    expect(s.perTrack[0] ?? 0).toBe(0);
  });

  it('flash rate stays below 3 per second on a 4/4 kick at 180 bpm', () => {
    const t = new SignalTracker();
    let crossings = 0;
    let up = false;
    const frames = 60 * 4;
    for (let i = 0; i < frames; i++) {
      if (i % Math.round(60 / 3) === 0) t.hit(0, 1, true); // 3 kicks per second
      const s = t.update(DT, null);
      const hot = s.kick > 0.5;
      if (hot && !up) crossings++;
      up = hot;
    }
    expect(crossings / 4).toBeLessThanOrEqual(3.01);
  });
});

describe('mapSignal', () => {
  const sig = { ...new SignalTracker().update(DT, null), bass: 1, kick: 1, high: 1, level: 1, beat: 1, centroid: 1 };
  it('applies the default map within every target range', () => {
    const p = mapSignal(sig, DEFAULT_MAP);
    for (const t of VISUAL_TARGETS) {
      expect(p[t]).toBeGreaterThanOrEqual(TARGET_RANGE[t][0]);
      expect(p[t]).toBeLessThanOrEqual(TARGET_RANGE[t][1]);
    }
    expect(p.zoom).toBeGreaterThan(BASE_PARAMS.zoom);
  });
  it('clamps an extreme map and scales with intensity', () => {
    const wild = [{ source: 'bass' as const, target: 'warp' as const, amount: 99 }];
    expect(mapSignal(sig, wild).warp).toBe(TARGET_RANGE.warp[1]);
    expect(mapSignal(sig, DEFAULT_MAP, 0).zoom).toBe(BASE_PARAMS.zoom);
  });
});
