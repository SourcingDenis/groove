import { describe, expect, it } from 'vitest';
import { barOfClip, blockAt } from '../src/arrangement';
import { mulberry32 } from '../src/lab/generate';
import { buildBars, buildUp, type Change, changePart, changeScene, denserRow, sparserRow } from '../src/live/change';
import { emptyPattern, emptyStep, hit, type Project, type Step, type TrackKind } from '../src/model';
import { parts } from '../src/parts';
import { Store } from '../src/store/store';
import { oneBarProject } from './fixtures';

const rowOf = (at: number[], n = 16, s: Partial<Step> = {}) => Array.from({ length: n }, (_, i) => (at.includes(i) ? { ...hit([60], 0.8), ...s } : emptyStep()));
const ons = (row: Step[]) => row.flatMap((s, i) => (s.on ? [i] : []));
const dense = (row: Step[], n: number, kind: TrackKind) => denserRow(row, n, kind, mulberry32(3));

/** the scene 0 in three parts: A 4 bars, B 8 bars, C 2 bars */
function song(): Project {
  const p = oneBarProject();
  const all = p.tracks.flatMap((_, t) => (p.patterns[0].has[t] ? [t] : []));
  p.arr = all.map((track) => ({ track, scene: 0, start: 0, bars: 14 }));
  p.marks = [{ bar: 0, label: 'A' }, { bar: 4, label: 'B' }, { bar: 12, label: 'C' }];
  p.mode = 'arrangement';
  return p;
}
const put = (p: Project, c: Change | string): Project => {
  if (typeof c === 'string') throw new Error(c);
  const s = new Store(p);
  s.applyChange(c);
  return s.get();
};
/** what is heard in a bar, track by track */
const heard = (p: Project, bar: number) => p.tracks.map((_, t) => {
  const b = blockAt(p.arr, t, bar);
  return b ? barOfClip(p.patterns[b.scene].steps[t], p.patterns[b.scene].trackLen[t], bar - b.start) : null;
});
const count = (p: Project, bar: number) => heard(p, bar).reduce((s, r) => s + (r ? ons(r).length : 0), 0);
const kindAt = (p: Project, kind: TrackKind) => p.tracks.findIndex((t, i) => t.kind === kind && p.patterns[0].has[i]);

describe('Denser and Sparser: one clip', () => {
  it('keeps what is there and adds the same places in every bar', () => {
    const row = rowOf([2, 6, 10, 14, 18, 22, 26, 30], 32);
    const out = dense(row, 32, 'hat')!;
    const more = ons(out).filter((i) => !row[i].on);
    expect(more.length).toBe(2);
    expect(more[1] - more[0]).toBe(16);
    expect(ons(out)).toEqual(expect.arrayContaining(ons(row)));
  });
  it('a snare gets quiet ghosts beside its beat; kick and slices are left alone', () => {
    const out = dense(rowOf([4, 12]), 16, 'snare')!;
    const ghosts = ons(out).filter((i) => i !== 4 && i !== 12);
    expect(ghosts.length).toBe(1);
    expect(ghosts.every((i) => i % 2 === 1 && out[i].vel < 0.4)).toBe(true);
    expect(dense(rowOf([0, 8]), 16, 'kick')).toBeNull();
    expect(dense(rowOf([0]), 16, 'sampler')).toBeNull();
  });
  it('writes nothing into a note that is held, nor past the length of the clip', () => {
    expect(dense(rowOf([0], 16, { len: 16 }), 16, 'chord')).toBeNull();
    let row: Step[] | null = rowOf([0], 16);
    for (let last = row; row; row = dense(row, 12, 'lead')) { last = row; expect(ons(last).every((i) => i < 12)).toBe(true); }
  });
  it('takes the weakest away, bar by bar, and stops before a bar is empty or the beat goes', () => {
    const all = Array.from({ length: 16 }, (_, i) => i);
    expect(ons(sparserRow(rowOf(all), 16, 'hat')!)).toEqual([0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 14]);
    const end = (row: Step[], kind: TrackKind) => { let r = row; for (let n = sparserRow(r, 16, kind); n; n = sparserRow(r, 16, kind)) r = n; return ons(r); };
    expect(end(rowOf(all), 'hat')).toEqual([0]);
    expect(end(rowOf([0, 4, 7, 8, 12, 14]), 'kick')).toEqual([0, 4, 8, 12]);
    expect(sparserRow(rowOf([4, 12]), 16, 'snare')).toBeNull();
  });
});

describe('the commands: one part of the song', () => {
  it('only the part changes; the others still play the old clip', () => {
    const p = song();
    for (const op of [(r: Step[], n: number, k: TrackKind) => denserRow(r, n, k, mulberry32(1)), sparserRow]) {
      const q = put(p, changePart(p, 1, op, 'B'));
      for (const bar of [0, 3, 12, 13]) expect(heard(q, bar)).toEqual(heard(p, bar));
      expect(count(q, 4)).not.toBe(count(p, 4));
      expect(count(q, 11)).toBe(count(q, 4));
      expect(parts(q).map((x) => [x.start, x.bars, x.label])).toEqual([[0, 4, 'A'], [4, 8, 'B'], [12, 2, 'C']]);
    }
  });
  it('the second time takes no second scene, and one Undo takes one command back', () => {
    const s = new Store(song());
    const used = () => s.get().patterns.filter((pt) => pt.has.some(Boolean)).length;
    const go = () => { const c = changePart(s.get(), 1, (r, n, k) => denserRow(r, n, k, mulberry32(2)), 'B'); if (typeof c === 'string') throw new Error(c); s.applyChange(c); };
    const was = s.get();
    go();
    expect(used()).toBe(2);
    const once = s.get();
    go();
    expect(used()).toBe(2);
    expect(count(s.get(), 5)).toBeGreaterThan(count(once, 5));
    s.undo();
    expect(s.get()).toBe(once);
    s.undo();
    expect(s.get()).toBe(was);
  });
  it('a clip that runs into the part goes on from where it was, with its curves', () => {
    const p = song();
    const hat = kindAt(p, 'hat');
    const pt = p.patterns[0];
    pt.length = 32;
    pt.steps.forEach((r, t) => { pt.steps[t] = Array.from({ length: 32 }, (_, i) => r[i] ?? emptyStep()); });
    pt.trackLen[hat] = 32;
    pt.steps[hat] = rowOf([1, 18, 22], 32);
    pt.auto = [{ track: hat, param: 'tone', points: [{ t: 0, v: 0 }, { t: 16, v: 0.5 }, { t: 24, v: 1 }] }];
    p.marks = [{ bar: 0, label: 'A' }, { bar: 3, label: 'B' }];
    const q = put(p, changePart(p, 1, (r, n, k) => (k === 'hat' ? denserRow(r, n, k, mulberry32(1)) : null), 'B'));
    const b = blockAt(q.arr, hat, 3)!;
    expect(b.start).toBe(3);
    expect(ons(barOfClip(q.patterns[b.scene].steps[hat], 32, 0))).toEqual(expect.arrayContaining([2, 6]));
    expect(q.patterns[b.scene].steps[hat][17].on).toBe(true);
    expect(q.patterns[b.scene].auto![0].points).toEqual([{ t: 0, v: 0.5 }, { t: 8, v: 1 }, { t: 16, v: 0 }]);
  });
  it('says when there is no room for a copy, and when nothing is left to change', () => {
    const p = song();
    p.patterns.forEach((pt) => (pt.has[0] = true));
    expect(changePart(p, 1, sparserRow, 'B')).toBe('scene');
    expect(changePart(p, 1, () => null, 'B')).toBe('same');
    expect(changePart(p, 9, sparserRow, 'B')).toBe('same');
  });
  it('muted tracks are not touched; Session changes the scene itself', () => {
    const p = song();
    const hat = kindAt(p, 'hat');
    p.tracks[hat].muted = true;
    const c = changeScene(p, 0, (r, n, k) => denserRow(r, n, k, mulberry32(1))) as Change;
    expect(c.scenes.map((x) => x.scene)).toEqual([0]);
    expect(c.scenes[0].pattern.steps[hat]).toEqual(p.patterns[0].steps[hat]);
    expect(c.arr).toBe(p.arr);
    expect(changeScene({ ...p, patterns: [emptyPattern('x', p.tracks.length)] }, 0, sparserRow)).toBe('same');
  });
});

describe('Build-up', () => {
  it('rolls louder and faster into the next part, with no lows in the last bar', () => {
    const p = song();
    const q = put(p, buildUp(p, 1, 'Build-up'));
    expect(parts(q).map((x) => [x.start, x.bars, x.label])).toEqual([[0, 4, 'A'], [4, 4, 'B'], [8, 4, 'Build-up'], [12, 2, 'C']]);
    for (const bar of [0, 4, 7, 12]) expect(heard(q, bar)).toEqual(heard(p, bar));
    const snare = kindAt(p, 'snare');
    const roll = [8, 9, 10, 11].map((b) => heard(q, b)[snare]!);
    expect(roll.map((r) => ons(r).length)).toEqual([4, 4, 8, 16]);
    expect(roll[3][15].vel).toBeGreaterThan(roll[0][0].vel + 0.5);
    for (const kind of ['kick', 'bass'] as const) {
      const t = kindAt(p, kind);
      if (t < 0) continue;
      expect(ons(heard(q, 10)[t]!)).toEqual(ons(heard(p, 10)[t]!));
      expect(ons(heard(q, 11)[t]!)).toEqual([]);
    }
    expect(buildUp(q, 2, 'Build-up')).toBe('same');
    expect(buildUp(q, 1, 'Build-up')).toBe('same');
  });
  it('fits parts of any length', () => {
    expect([1, 2, 3, 4, 7, 8, 16].map(buildBars)).toEqual([1, 1, 2, 2, 2, 4, 4]);
    const p = song();
    const q = put(p, buildUp(p, 2, 'Build-up'));
    expect(parts(q).at(-1)).toMatchObject({ start: 13, bars: 1, label: 'Build-up' });
    expect(Math.max(-1, ...ons(heard(q, 13)[kindAt(p, 'kick')]!))).toBeLessThan(8);
  });
});
