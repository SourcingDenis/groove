import { describe, expect, it } from 'vitest';
import { arrangementAt, arrBars, arrFromSong, blockAt, clipBars, moveBlock, placeBlock, removeBlock, resizeBlock } from '../src/arrangement';
import { defaultProject, migrate, type ArrBlock } from '../src/model';
import { renderSeconds } from '../src/export/render';
import { Store } from '../src/store/store';

const b = (track: number, scene: number, start: number, bars: number): ArrBlock => ({ track, scene, start, bars });

describe('blocks', () => {
  it('finds the block under a bar and measures the arrangement', () => {
    const arr = [b(0, 0, 0, 2), b(0, 1, 2, 4), b(3, 0, 1, 1)];
    expect(blockAt(arr, 0, 1)?.scene).toBe(0);
    expect(blockAt(arr, 0, 2)?.scene).toBe(1);
    expect(blockAt(arr, 0, 6)).toBeUndefined();
    expect(blockAt(arr, 3, 0)).toBeUndefined();
    expect(arrBars(arr)).toBe(6);
    expect(arrBars([])).toBe(0);
  });

  it('overwrites: trims neighbours and splits a block it lands inside', () => {
    const base = [b(0, 0, 0, 8)];
    const mid = placeBlock(base, b(0, 1, 3, 2));
    expect(mid).toEqual([b(0, 0, 0, 3), b(0, 1, 3, 2), b(0, 0, 5, 3)]);
    const over = placeBlock(base, b(0, 1, 0, 8));
    expect(over).toEqual([b(0, 1, 0, 8)]);
    const other = placeBlock(base, b(1, 1, 0, 8));
    expect(other).toHaveLength(2);
  });

  it('clamps into the timeline', () => {
    expect(placeBlock([], b(0, 0, -3, 2))[0].start).toBe(0);
    const far = placeBlock([], b(0, 0, 63, 10))[0];
    expect(far.start + far.bars).toBe(64);
  });

  it('moves, resizes and removes', () => {
    let arr = [b(0, 0, 0, 2), b(0, 1, 4, 2)];
    arr = moveBlock(arr, 0, 0, 3);
    expect(arr.find((x) => x.scene === 0)!.start).toBe(3);
    expect(blockAt(arr, 0, 4)?.scene).toBe(0); // it covered the first bar of the other block
    expect(moveBlock(arr, 0, 99, 1)).toBe(arr);
    arr = resizeBlock([b(0, 0, 0, 1), b(0, 1, 1, 4)], 0, 0, 3);
    expect(arr).toEqual([b(0, 0, 0, 3), b(0, 1, 3, 2)]);
    expect(removeBlock(arr, 0, 0)).toEqual([b(0, 1, 3, 2)]);
  });

  it('a clip takes whole bars', () => {
    const p = defaultProject();
    expect(clipBars(p.patterns[0], 0)).toBe(1);
    p.patterns[0].trackLen[0] = 12;
    expect(clipBars(p.patterns[0], 0)).toBe(1);
    p.patterns[0].length = 32;
    p.patterns[0].trackLen[0] = 20;
    expect(clipBars(p.patterns[0], 0)).toBe(2);
  });
});

describe('what the timeline plays', () => {
  const arr = [b(0, 0, 0, 2), b(0, 3, 2, 1), b(1, 2, 1, 1)];
  it('picks the block per track and restarts clips at the block start', () => {
    const a = arrangementAt(arr, 3, 16 * 2 + 5);
    expect(a.bar).toBe(2);
    expect(a.tracks[0]).toEqual({ scene: 3, started: 32 });
    expect(a.tracks[1].scene).toBeNull();
    expect(a.tracks[2].scene).toBeNull();
    expect(arrangementAt(arr, 3, 16 + 3).tracks[1]).toEqual({ scene: 2, started: 16 });
  });
  it('loops over its own length', () => {
    const total = 3 * 16;
    const a = arrangementAt(arr, 3, total + 2);
    expect(a.bar).toBe(0);
    expect(a.tracks[0]).toEqual({ scene: 0, started: total });
  });
});

describe('song chain becomes an arrangement', () => {
  it('stacks entries one after another with repeats', () => {
    const p = defaultProject();
    p.patterns[2].has[0] = true;
    const arr = arrFromSong([{ pattern: 0, repeats: 2 }, { pattern: 2, repeats: 1 }], p);
    expect(blockAt(arr, 0, 0)).toMatchObject({ scene: 0, start: 0, bars: 2 });
    expect(blockAt(arr, 0, 2)).toMatchObject({ scene: 2, start: 2, bars: 1 });
    expect(blockAt(arr, 1, 2)).toBeUndefined(); // no clip for track 1 in scene 2
  });
  it('migrate converts a saved song and drops the old fields', () => {
    const old = JSON.parse(JSON.stringify(defaultProject())) as Record<string, unknown>;
    delete old.arr; delete old.mode;
    old.song = [{ pattern: 0, repeats: 2 }];
    old.songMode = true;
    const m = migrate(old)!;
    expect(m.mode).toBe('arrangement');
    expect(arrBars(m.arr)).toBe(2);
    expect('song' in m).toBe(false);
    const plain = JSON.parse(JSON.stringify(defaultProject())) as Record<string, unknown>;
    delete plain.arr; delete plain.mode;
    expect(migrate(plain)!.mode).toBe('session');
  });
});

describe('Store: arrangement', () => {
  it('places, edits and undoes', () => {
    const s = new Store();
    s.arrPlace(b(0, 0, 0, 2));
    s.arrSetScene(0, 0, 1);
    expect(s.get().arr[0].scene).toBe(1);
    s.arrResize(0, 0, 4);
    s.arrMove(0, 0, 2);
    expect(s.get().arr[0]).toMatchObject({ start: 2, bars: 4 });
    s.undo();
    expect(s.get().arr[0].start).toBe(0);
    s.arrRemove(0, 0);
    expect(s.get().arr).toEqual([]);
  });
  it('appends a scene after the end, only tracks with clips', () => {
    const s = new Store();
    expect(s.arrAppendScene(0)).toBe(0);
    const n = s.get().arr.length;
    expect(n).toBe(s.get().patterns[0].has.filter(Boolean).length);
    expect(s.arrAppendScene(0)).toBe(1);
    expect(s.arrAppendScene(9)).toBe(-1); // an empty scene adds nothing
  });
  it('mode needs blocks; clearing returns to Session; switching is not undoable', () => {
    const s = new Store();
    s.setMode('arrangement');
    expect(s.get().mode).toBe('session');
    s.arrAppendScene(0);
    s.setMode('arrangement');
    expect(s.get().mode).toBe('arrangement');
    s.arrClear();
    expect(s.get().mode).toBe('session');
  });
  it('render length follows the arrangement', () => {
    const p = defaultProject();
    p.bpm = 60;
    const plain = renderSeconds(p);
    p.arr = [b(0, 0, 0, 3)];
    expect(renderSeconds(p)).toBe(3 * 16 * 0.25);
    expect(plain).toBe(16 * 4 * 0.25);
  });
});
