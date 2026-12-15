import { describe, expect, it } from 'vitest';
import { defaultProject, emptyStep, migrate, type Follow, type Project } from '../src/model';
import { applyFollow, followTarget, STOP, type TrackLaunch } from '../src/engine/sequencer';
import { Store } from '../src/store/store';
import { compact, expand } from '../src/projects';
import { addTrack, moveTrack, removeTrack } from '../src/tracks';

const F = (action: Follow['action'], bars = 1, chance = 1): Follow => ({ action, bars, chance });

describe('followTarget', () => {
  const has = [true, false, true, true, false];
  const rng = () => 0;
  it('steps to the next / previous clip in the column, wrapping', () => {
    expect(followTarget(F('next'), 0, has, rng)).toBe(2);
    expect(followTarget(F('next'), 3, has, rng)).toBe(0);
    expect(followTarget(F('prev'), 0, has, rng)).toBe(3);
    expect(followTarget(F('prev'), 2, has, rng)).toBe(0);
  });
  it('first, stop, random, other', () => {
    expect(followTarget(F('first'), 3, has, rng)).toBe(0);
    expect(followTarget(F('stop'), 3, has, rng)).toBe(STOP);
    expect(followTarget(F('random'), 3, has, () => 0.99)).toBe(3);
    expect(followTarget(F('other'), 0, has, () => 0)).toBe(2);
    expect(followTarget(F('other'), 0, has, () => 0.99)).toBe(3);
  });
  it('stays put when the column has no other clip', () => {
    const only = [false, true, false];
    expect(followTarget(F('next'), 1, only, rng)).toBeNull();
    expect(followTarget(F('other'), 1, only, rng)).toBeNull();
  });
});

function project(): Project {
  const p = defaultProject();
  p.patterns.forEach((pt) => { pt.has = pt.has.map(() => false); pt.steps.forEach((r) => r.fill(emptyStep())); });
  p.patterns[0].has[0] = true;
  p.patterns[1].has[0] = true;
  p.patterns[0].follow = p.tracks.map(() => null);
  p.patterns[0].follow[0] = F('next', 2);
  return p;
}

describe('applyFollow', () => {
  const playing = (p: Project): TrackLaunch[] => p.tracks.map((_, i) => ({ clip: i === 0 ? 0 : null, started: 0, queued: null }));

  it('fires every `bars` bars after the clip started', () => {
    const p = project();
    const l = playing(p);
    expect(applyFollow(l, p, 16)[0]).toEqual(l[0]);
    expect(applyFollow(l, p, 32)[0]).toEqual({ clip: 1, started: 32, queued: null });
    expect(applyFollow(l, p, 0)[0]).toEqual(l[0]);
  });

  it('respects the chance and a launch queued by hand', () => {
    const p = project();
    p.patterns[0].follow![0] = F('next', 2, 0.5);
    const l = playing(p);
    expect(applyFollow(l, p, 32, () => 0.7)[0].clip).toBe(0);
    expect(applyFollow(l, p, 32, () => 0.2)[0].clip).toBe(1);
    const queued = l.map((t, i) => (i === 0 ? { ...t, queued: 3 } : t));
    expect(applyFollow(queued, p, 32, () => 0)[0]).toEqual(queued[0]);
  });

  it('stop ends the track', () => {
    const p = project();
    p.patterns[0].follow![0] = F('stop', 1);
    expect(applyFollow(playing(p), p, 16)[0]).toEqual({ clip: null, started: 16, queued: null });
  });
});

describe('follow in the project', () => {
  it('store sets, clears, duplicates and deletes it', () => {
    const s = new Store(project());
    s.setFollow(0, 1, F('first', 4));
    expect(s.get().patterns[1].follow?.[0]).toEqual(F('first', 4));
    s.undo();
    expect(s.get().patterns[1].follow).toBeUndefined();
    const to = s.duplicateClip(0, 0);
    expect(s.get().patterns[to].follow?.[0]).toEqual(F('next', 2));
    s.deleteClip(0, 0);
    expect(s.get().patterns[0].follow?.[0] ?? null).toBeNull();
    s.setFollow(0, to, null);
    expect(s.get().patterns[to].follow).toBeUndefined();
  });

  it('survives a beat link and a migration, and drops junk', () => {
    const p = project();
    const back = expand(JSON.parse(JSON.stringify(compact(p))));
    expect(back.patterns[0].follow?.[0]).toEqual(F('next', 2));
    const raw = JSON.parse(JSON.stringify(p));
    raw.patterns[1].follow = [{ action: 'explode', bars: 1, chance: 1 }];
    const m = migrate(raw)!;
    expect(m.patterns[0].follow?.[0]).toEqual(F('next', 2));
    expect(m.patterns[1].follow).toBeUndefined();
  });

  it('moves with its track when tracks are added, moved or removed', () => {
    const p = project();
    addTrack(p, 'lead');
    expect(p.patterns[0].follow).toHaveLength(p.tracks.length);
    moveTrack(p, 0, 1);
    expect(p.patterns[0].follow?.[1]).toEqual(F('next', 2));
    removeTrack(p, 1);
    expect(p.patterns[0].follow?.every((f) => f === null)).toBe(true);
  });
});
