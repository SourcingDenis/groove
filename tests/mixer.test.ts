import { describe, expect, it } from 'vitest';
import { CLIP_KNEE, CLIP_RANGE, dbToFader, faderToDb, formatDb, snapDb, softClip, softClipCurve } from '../src/mixer';
import { defaultProject, migrate } from '../src/model';
import { Store } from '../src/store/store';

describe('fader law', () => {
  it('has fixed landmarks', () => {
    expect(faderToDb(0)).toBe(-60);
    expect(faderToDb(0.75)).toBe(0);
    expect(faderToDb(1)).toBe(6);
  });
  it('round-trips', () => {
    for (const db of [-60, -40, -18, -6, 0, 3, 6]) expect(faderToDb(dbToFader(db))).toBeCloseTo(db, 6);
  });
  it('clamps', () => {
    expect(faderToDb(-1)).toBe(-60);
    expect(dbToFader(99)).toBe(1);
  });
  it('snaps and formats', () => {
    expect(snapDb(0.3)).toBe(0);
    expect(snapDb(-6.26)).toBe(-6.5);
    expect(snapDb(-59.8)).toBe(-60);
    expect(formatDb(-60)).toBe('−∞');
    expect(formatDb(-6.04)).toBe('−6.0');
    expect(formatDb(0)).toBe('0.0');
    expect(formatDb(2.5)).toBe('+2.5');
  });
});

describe('master', () => {
  it('is set, clamped and not an undo step', () => {
    const s = new Store();
    s.setMaster(-3);
    expect(s.get().master).toBe(-3);
    s.setMaster(40);
    expect(s.get().master).toBe(6);
    expect(s.canUndo).toBe(false);
  });
  it('defaults for a project saved before it existed', () => {
    const old = JSON.parse(JSON.stringify(defaultProject()));
    delete old.master;
    expect(migrate(old)!.master).toBe(0);
  });
});

describe('soft clipper', () => {
  it('passes quiet signal untouched and never exceeds full scale', () => {
    for (const x of [0, 0.1, -0.3, CLIP_KNEE]) expect(softClip(x)).toBe(x);
    for (const x of [0.6, 1, 1.5, 2, 10]) {
      expect(softClip(x)).toBeLessThanOrEqual(1);
      expect(softClip(-x)).toBeCloseTo(-softClip(x), 12);
    }
  });

  it('is continuous and monotonic', () => {
    const c = softClipCurve(2001);
    expect(c[1000]).toBeCloseTo(0, 6);
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThanOrEqual(c[i - 1]);
    expect(softClip(CLIP_KNEE + 1e-6)).toBeCloseTo(CLIP_KNEE, 5);
  });

  it('maps the ends of its range near ±1', () => {
    const c = softClipCurve();
    expect(c[c.length - 1]).toBeCloseTo(softClip(CLIP_RANGE), 6);
    expect(c[c.length - 1]).toBeGreaterThan(0.99);
    expect(c[0]).toBeLessThan(-0.99);
  });
});
