import { describe, expect, it } from 'vitest';
import { defaultProject, emptyPattern, hit, migrate, PROJECT_VERSION } from '../src/model';
import { trackStep, triggersAt } from '../src/engine/sequencer';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

describe('polymeter', () => {
  it('loops a 12-step track against a 16-step bar', () => {
    const p = plainProject();
    p.patterns[3] = emptyPattern('x', p.tracks.length);
    const pt = p.patterns[3];
    pt.trackLen[0] = 16;
    pt.trackLen[2] = 12;
    pt.steps[0][0] = hit();
    pt.steps[2][0] = hit();
    const firing = (pos: number) => triggersAt(p, 3, pos).map((t) => t.track);
    expect(firing(0)).toEqual([0, 2]);
    expect(firing(12)).toEqual([2]);
    expect(firing(16)).toEqual([0]);
    expect(firing(24)).toEqual([2]);
    expect(firing(48)).toEqual([0, 2]); // they meet again after lcm(12, 16)
  });

  it('caps a track length at the bar', () => {
    const p = plainProject().patterns[0];
    p.trackLen[1] = 99;
    expect(trackStep(p, 1, 17)).toBe(1);
  });
});

describe('pattern length', () => {
  it('grows rows to 64 and lets full-length tracks follow the bar', () => {
    const s = new Store(plainProject());
    s.setTrackLen(2, 12);
    s.setLength(64);
    const pt = s.get().patterns[0];
    expect(pt.length).toBe(64);
    expect(pt.steps.every((r) => r.length >= 64)).toBe(true);
    expect(pt.trackLen[0]).toBe(64);
    expect(pt.trackLen[2]).toBe(12);
  });

  it('shortening keeps the steps beyond the bar and clamps track lengths', () => {
    const s = new Store(plainProject());
    s.setLength(32);
    s.toggleStep(0, 20);
    s.setLength(16);
    const pt = s.get().patterns[0];
    expect(pt.trackLen.every((n) => n <= 16)).toBe(true);
    expect(pt.steps[0][20].on).toBe(true);
    s.setLength(32);
    expect(s.get().patterns[0].steps[0][20].on).toBe(true);
  });

  it('ignores lengths other than 16/32/64/128 and clamps track length', () => {
    const s = new Store(plainProject());
    s.setLength(20);
    expect(s.get().patterns[0].length).toBe(16);
    s.setTrackLen(0, 0);
    expect(s.get().patterns[0].trackLen[0]).toBe(1);
    s.setTrackLen(0, 40);
    expect(s.get().patterns[0].trackLen[0]).toBe(16);
  });
});

describe('migrate', () => {
  it('upgrades a v3 project', () => {
    const p = plainProject() as unknown as Record<string, unknown>;
    p.version = 3;
    delete p.key;
    delete p.muteScenes;
    for (const pt of p.patterns as Record<string, unknown>[]) delete pt.trackLen;
    const m = migrate(p)!;
    expect(m.version).toBe(PROJECT_VERSION);
    expect(m.patterns[0].trackLen).toEqual(Array(8).fill(16));
    expect(m.key.scale).toBe('chromatic');
    expect(m.muteScenes).toHaveLength(4);
  });

  it('rejects unknown versions and junk', () => {
    expect(migrate({ ...plainProject(), version: 2 })).toBeNull();
    expect(migrate(null)).toBeNull();
    expect(migrate({ version: 4 })).toBeNull();
  });
});
