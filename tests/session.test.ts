import { describe, expect, it } from 'vitest';
import { applyLaunches, isBoundary, queuedSceneOf, queueScene, STOP, triggerForTrack, type TrackLaunch } from '../src/engine/sequencer';
import { defaultProject, hit, migrate } from '../src/model';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const idle = (n: number): TrackLaunch[] => Array.from({ length: n }, () => ({ clip: null, started: 0, queued: null }));

describe('launch quantisation', () => {
  it('fires only on the boundary', () => {
    expect([0, 3, 4, 8, 16].map((g) => isBoundary(g, 4))).toEqual([true, false, true, true, true]);
    expect(isBoundary(7, 1)).toBe(true);
    expect(isBoundary(16, 32)).toBe(false);
    expect(isBoundary(32, 32)).toBe(true);
  });

  it('starts a queued clip at the boundary and not before', () => {
    const t: TrackLaunch[] = [{ clip: 0, started: 0, queued: 2 }];
    expect(applyLaunches(t, 5, 16)[0]).toMatchObject({ clip: 0, queued: 2 });
    expect(applyLaunches(t, 16, 16)[0]).toEqual({ clip: 2, started: 16, queued: null });
  });

  it('keeps a clip going when it is launched again', () => {
    const out = applyLaunches([{ clip: 1, started: 8, queued: 1 }], 16, 16)[0];
    expect(out).toEqual({ clip: 1, started: 8, queued: null });
  });

  it('stops a track at the boundary', () => {
    expect(applyLaunches([{ clip: 1, started: 0, queued: STOP }], 16, 16)[0].clip).toBeNull();
  });

  it('scene launch: tracks without a clip there stop, the rest switch', () => {
    const q = queueScene(idle(3), [true, false, true], 4);
    expect(q.map((t) => t.queued)).toEqual([4, STOP, 4]);
    expect(queuedSceneOf(q)).toBe(4);
    expect(queuedSceneOf(queueScene(idle(2), [false, false], 1))).toBeNull();
  });

  it('a track queued alone does not look like a scene launch when others disagree', () => {
    const q = idle(2);
    q[0].queued = 1;
    q[1].queued = 2;
    expect(queuedSceneOf(q)).toBeNull();
  });
});

describe('per-track clips', () => {
  it('tracks run on their own clip position', () => {
    const p = plainProject();
    p.patterns[1].steps[0][2] = hit([], 1);
    p.patterns[1].has[0] = true;
    // kick of scene 1 hits at step 2 of its own clip, whatever the global step is
    expect(triggerForTrack(p, 1, 0, 2)).toMatchObject({ track: 0 });
    expect(triggerForTrack(p, 1, 0, 3)).toBeNull();
    expect(triggerForTrack(p, 1, 0, 18)).toMatchObject({ track: 0 });
  });
});

describe('clip commands', () => {
  it('editing a step marks the slot as a clip', () => {
    const s = new Store(plainProject());
    expect(s.get().patterns[3].has[4]).toBe(false);
    s.toggleStep(4, 0);
    expect(s.get().patterns[0].has[4]).toBe(true);
  });

  it('create, duplicate and delete', () => {
    const s = new Store(plainProject());
    s.createClip(4, 2);
    expect(s.get().patterns[2].has[4]).toBe(true);
    s.selectPattern(2);
    s.toggleStep(4, 3);
    const to = s.duplicateClip(4, 2);
    expect(to).toBe(3);
    expect(s.get().patterns[3].steps[4][3].on).toBe(true);
    s.deleteClip(4, 3);
    expect(s.get().patterns[3].has[4]).toBe(false);
    expect(s.get().patterns[3].steps[4][3].on).toBe(false);
    s.undo();
    expect(s.get().patterns[3].has[4]).toBe(true);
  });

  it('duplicate in a full column does nothing', () => {
    const s = new Store(plainProject());
    for (let i = 0; i < 16; i++) s.createClip(6, i);
    expect(s.duplicateClip(6, 15)).toBe(-1);
  });

  it('quantisation is a setting, not an undo step', () => {
    const s = new Store(plainProject());
    s.setQuant(4);
    expect(s.get().quant).toBe(4);
    expect(s.canUndo).toBe(false);
  });
});

describe('v4 → v5', () => {
  it('derives clip slots from the notes and gives tracks colours', () => {
    const p = plainProject() as unknown as Record<string, unknown>;
    const old = JSON.parse(JSON.stringify(p));
    old.version = 4;
    delete old.quant;
    for (const pt of old.patterns) delete pt.has;
    for (const t of old.tracks) delete t.color;
    const m = migrate(old)!;
    expect(m.version).toBe(5);
    expect(m.quant).toBe(16);
    expect(m.patterns[0].has).toEqual([true, true, true, true, false, true, false, false]);
    expect(m.patterns[5].has.some(Boolean)).toBe(false);
    expect(m.tracks.every((t) => typeof t.color === 'number')).toBe(true);
  });
});
