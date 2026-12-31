import { describe, expect, it } from 'vitest';
import { boxOf, landing, roomBelow } from '../src/clipset';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const cols = [{ tracks: [0, 1, 2] }, { tracks: [3] }, { tracks: [4] }, { tracks: [5] }];

describe('several clips at once', () => {
  it('a rectangle is the same from any corner', () => {
    const a = boxOf({ col: 1, scene: 0 }, { col: 2, scene: 2 });
    expect(a).toHaveLength(6);
    expect(boxOf({ col: 2, scene: 0 }, { col: 1, scene: 2 })).toEqual(a);
    expect(boxOf({ col: 3, scene: 5 }, { col: 3, scene: 5 })).toEqual([{ col: 3, scene: 5 }]);
  });
  it('clips keep their places among each other when they move', () => {
    expect(landing([{ track: 3, scene: 0 }, { track: 4, scene: 1 }], { col: 1, scene: 2 }, cols, 8)).toEqual([{ track: 4, scene: 2 }, { track: 5, scene: 3 }]);
    expect(landing([{ track: 2, scene: 0 }], { col: 0, scene: 1 }, cols, 8)).toEqual([{ track: 2, scene: 1 }]);
  });
  it('nothing lands outside the grid, and folded drums stay in their column', () => {
    expect(landing([{ track: 3, scene: 7 }], { col: 0, scene: 1 }, cols, 8)).toBe('room');
    expect(landing([{ track: 3, scene: 0 }], { col: 0, scene: -1 }, cols, 8)).toBe('room');
    expect(landing([{ track: 5, scene: 0 }], { col: 1, scene: 0 }, cols, 8)).toBe('room');
    expect(landing([{ track: 0, scene: 0 }], { col: 1, scene: 0 }, cols, 8)).toBe('fit');
    expect(landing([{ track: 3, scene: 0 }], { col: -1, scene: 0 }, cols, 8)).toBe('fit');
  });
  it('a copy goes to the first free place under them', () => {
    const clips = [{ track: 3, scene: 0 }, { track: 3, scene: 1 }];
    expect(roomBelow(clips, () => false, 8)).toBe(2);
    expect(roomBelow(clips, (_, s) => s === 2, 8)).toBe(3);
    expect(roomBelow(clips, () => false, 3)).toBe(0);
    expect(roomBelow([], () => false, 8)).toBe(0);
  });
  it('clips of several scenes are deleted, and moved over each other, in one undo step', () => {
    const s = new Store(plainProject());
    s.createClips([3], 0); s.createClips([3], 1); s.createClips([3, 4], 2);
    const before = s.get();
    s.clearClips([{ track: 3, scene: 0 }, { track: 3, scene: 1 }]);
    expect(s.get().patterns.slice(0, 3).map((p) => p.has[3])).toEqual([false, false, true]);
    expect(s.get().patterns[2].has[4]).toBe(true);
    s.undo();
    expect(s.get()).toEqual(before);
    const from = [{ track: 3, scene: 0 }, { track: 3, scene: 1 }];
    s.selectPattern(0); s.setStepNotes(3, 0, [40]);
    s.selectPattern(1); s.setStepNotes(3, 0, [41]);
    s.putClips(from.map((f) => ({ clip: s.takeClip(3, f.scene)!, track: 3, scene: f.scene + 1 })), from);
    expect(s.get().patterns.slice(0, 3).map((p) => p.steps[3][0].notes)).toEqual([[], [40], [41]]);
    expect(s.get().patterns[0].has[3]).toBe(false);
  });
});
