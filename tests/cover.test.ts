import { describe, expect, it } from 'vitest';
import { coverOf, fullestScene, lookOf } from '../src/cover';
import { GENRES, starterProject } from '../src/lab/starter';
import { defaultProject, type Project } from '../src/model';

const empty = (): Project => {
  const p = defaultProject();
  for (const pt of p.patterns) { pt.steps.forEach((r) => r.forEach((s) => { s.on = false; })); pt.has = pt.has.map(() => false); }
  return p;
};
const beat = (steps: number[], len = 16, track = 0, scene = 0, p = empty()): Project => {
  const pt = p.patterns[scene];
  for (const i of steps) pt.steps[track][i].on = true;
  pt.has[track] = true;
  pt.length = len;
  pt.trackLen[track] = len;
  return p;
};

describe('the cover of a project', () => {
  it('is empty while there are no clips', () => {
    expect(fullestScene(empty())).toBe(-1);
    expect(coverOf(empty())).toEqual([]);
  });

  it('shows the scene with the most instruments', () => {
    const p = beat([0], 16, 0, 0);
    beat([0], 16, 1, 2, p);
    beat([0], 16, 2, 2, p);
    expect(fullestScene(p)).toBe(2);
    expect(new Set(coverOf(p).map((m) => m.c))).toEqual(new Set([p.tracks[1].color, p.tracks[2].color]));
  });

  it('draws hits where they are, and a shorter loop goes round', () => {
    expect(coverOf(beat([0, 8])).map((m) => m.x)).toEqual([0, 0.5]);
    const p = beat([0], 16, 0);
    p.patterns[0].length = 32;
    p.patterns[0].trackLen[1] = 32;
    p.patterns[0].steps[1][4].on = true;
    p.patterns[0].has[1] = true;
    const kick = coverOf(p).filter((m) => m.c === p.tracks[0].color);
    expect(kick.map((m) => m.x)).toEqual([0, 0.5]);
  });

  it('stays inside the picture for every style, and is small enough to draw many of', () => {
    for (const g of GENRES) {
      const marks = coverOf(starterProject(g));
      expect(marks.length, g.id).toBeGreaterThan(8);
      expect(marks.length, g.id).toBeLessThan(500);
      for (const m of marks) {
        expect(m.x).toBeGreaterThanOrEqual(0);
        expect(m.y).toBeGreaterThanOrEqual(0);
        expect(m.x + m.w).toBeLessThanOrEqual(1.0001);
        expect(m.y + m.h).toBeLessThanOrEqual(1.0001);
      }
    }
  });

  it('tells the length of a song, and a project it cannot read has no picture', () => {
    const p = beat([0]);
    p.bpm = 120;
    expect(lookOf(p).seconds).toBeUndefined();
    p.arr = [{ track: 0, scene: 0, start: 0, bars: 8 }];
    expect(lookOf(p).seconds).toBe(16);
    expect(lookOf({ bpm: 120 } as Project)).toEqual({ cover: [] });
    expect(lookOf(undefined)).toEqual({ cover: [] });
  });
});
