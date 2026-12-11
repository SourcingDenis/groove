import { describe, expect, it } from 'vitest';
import { KnockDetector, ShakeDetector, Tilt } from '../src/lab/motion';

const G = 9.81;
/** a stream of readings at 60 Hz; `f(t)` gives the extra acceleration along z at time t (ms) */
function run(ms: number, f: (t: number) => number, onEach: (t: number, az: number) => void) {
  for (let t = 0; t <= ms; t += 1000 / 60) onEach(t, G + f(t));
}

describe('KnockDetector', () => {
  it('ignores rest and slow movement', () => {
    const k = new KnockDetector();
    let n = 0;
    run(4000, (t) => 3 * Math.sin((2 * Math.PI * t) / 1000), (t, z) => { if (k.feed(t, 0, 0, z)) n++; });
    expect(n).toBe(0);
  });
  it('fires on a spike, once per knock, louder knock = higher velocity', () => {
    const k = new KnockDetector();
    const got: number[] = [];
    run(2000, (t) => (t > 1000 && t < 1020 ? 12 : t > 1050 && t < 1070 ? 14 : t > 1500 && t < 1520 ? 20 : 0), (t, z) => {
      const r = k.feed(t, 0, 0, z);
      if (r) got.push(r.vel);
    });
    expect(got).toHaveLength(2); // the 1050 ms spike is inside the 120 ms refractory window
    expect(got[1]).toBeGreaterThan(got[0]);
    got.forEach((v) => { expect(v).toBeGreaterThanOrEqual(0.4); expect(v).toBeLessThanOrEqual(1); });
  });
  it('two knocks 200 ms apart are two knocks', () => {
    const k = new KnockDetector();
    let n = 0;
    run(2000, (t) => (Math.abs(t - 1000) < 10 || Math.abs(t - 1200) < 10 ? 15 : 0), (t, z) => { if (k.feed(t, 0, 0, z)) n++; });
    expect(n).toBe(2);
  });
});

describe('ShakeDetector', () => {
  it('detects a shake once, not slow tilting or a single knock', () => {
    const s = new ShakeDetector();
    let shakes = 0;
    run(3000, (t) => (t > 1000 && t < 1700 ? 14 * Math.sin((2 * Math.PI * t) / 160) : 0), (t, z) => { if (s.feed(t, 0, 0, z)) shakes++; });
    expect(shakes).toBe(1);
    const s2 = new ShakeDetector();
    let none = 0;
    run(3000, (t) => (Math.abs(t - 1000) < 10 ? 15 : 3 * Math.sin((2 * Math.PI * t) / 1200)), (t, z) => { if (s2.feed(t, 0, 0, z)) none++; });
    expect(none).toBe(0);
  });
});

describe('Tilt', () => {
  it('centres on the first reading and follows tilt, clamped to 0..1', () => {
    const t = new Tilt(25, 1); // no smoothing
    expect(t.feed(5, 70)).toEqual({ x: 0.5, y: 0.5 });
    expect(t.feed(30, 70).x).toBe(1); // 25 degrees right = full
    expect(t.feed(-60, 70).x).toBe(0);
    expect(t.feed(5, 45).y).toBe(1); // top edge away = up
    expect(t.feed(5, 95).y).toBe(0);
    t.calibrate();
    expect(t.feed(40, 10)).toEqual({ x: 0.5, y: 0.5 });
  });
  it('smooths jumps', () => {
    const t = new Tilt(25, 0.25);
    t.feed(0, 0);
    expect(t.feed(25, 0).x).toBeCloseTo(0.5 + 0.5 * 0.25, 5);
  });
});
