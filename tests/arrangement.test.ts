import { describe, expect, it } from 'vitest';
import { arrangementAt, arrBars, arrFromSong, blockAt, clipBars, songAt, loopBetween, MAX_BARS, moveBlock, placeBlock, recordBar, removeBlock, resizeBlock, splitBlock, validLoop } from '../src/arrangement';
import { defaultProject, emptyStep, migrate, type ArrBlock } from '../src/model';
import { renderSeconds } from '../src/export/render';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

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
    const far = placeBlock([], b(0, 0, MAX_BARS - 1, 10))[0];
    expect(far.start + far.bars).toBe(MAX_BARS);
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
    const p = plainProject();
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

describe('splitting a block', () => {
  const pos = (arr: ArrBlock[], step: number, g = step) => { const t = songAt(arr, 1, g, step).tracks[0]; return [t.scene, g - t.started]; };
  it('plays the same at every step, also when cut twice', () => {
    const whole = [b(0, 1, 2, 7)];
    const twice = splitBlock(splitBlock(whole, 0, 5), 0, 7);
    expect(twice).toEqual([b(0, 1, 2, 3), { ...b(0, 1, 5, 2), from: 3 }, { ...b(0, 1, 7, 2), from: 5 }]);
    for (let s = 32; s < 9 * 16; s++) expect(pos(twice, s, s + 1000)).toEqual(pos(whole, s, s + 1000));
  });
  it('a half keeps its part of the clip when it is moved', () => {
    const arr = moveBlock(splitBlock([b(0, 0, 0, 4)], 0, 2), 0, 2, 6);
    expect(pos(arr, 8 * 16)).toEqual([0, 32]);
  });
  it('leaves the timeline alone where there is nothing to cut', () => {
    const arr = [b(0, 0, 2, 4)];
    for (const [t, at] of [[0, 2], [0, 6], [0, 0], [1, 3]]) expect(splitBlock(arr, t, at)).toBe(arr);
  });
  it('is one undo step in the store, and none when it does nothing', () => {
    const s = new Store(plainProject());
    s.arrPlace(b(0, 0, 0, 4));
    expect(s.arrSplit(0, 0)).toBe(false);
    expect(s.arrSplit(0, 1)).toBe(true);
    expect(s.get().arr).toHaveLength(2);
    s.undo();
    expect(s.get().arr).toEqual([b(0, 0, 0, 4)]);
  });
  it('an ending is made from the bar that is heard last', () => {
    const p = plainProject();
    p.patterns[0].length = 32;
    p.patterns[0].trackLen[0] = 32;
    p.patterns[0].steps[0] = Array.from({ length: 32 }, (_, i) => ({ ...emptyStep(), on: i === 20 }));
    p.arr = splitBlock([b(0, 0, 0, 2)], 0, 1);
    const s = new Store(p);
    expect(s.arrEnding('loop')).toBe(2);
    const end = blockAt(s.get().arr, 0, 2)!;
    expect(s.get().patterns[end.scene].steps[0].findIndex((x) => x.on)).toBe(4);
  });
});

describe('song chain becomes an arrangement', () => {
  it('stacks entries one after another with repeats', () => {
    const p = plainProject();
    p.patterns[2].has[0] = true;
    const arr = arrFromSong([{ pattern: 0, repeats: 2 }, { pattern: 2, repeats: 1 }], p);
    expect(blockAt(arr, 0, 0)).toMatchObject({ scene: 0, start: 0, bars: 2 });
    expect(blockAt(arr, 0, 2)).toMatchObject({ scene: 2, start: 2, bars: 1 });
    expect(blockAt(arr, 1, 2)).toBeUndefined(); // no clip for track 1 in scene 2
  });
  it('migrate converts a saved song and drops the old fields', () => {
    const old = JSON.parse(JSON.stringify(plainProject())) as Record<string, unknown>;
    delete old.arr; delete old.mode;
    old.song = [{ pattern: 0, repeats: 2 }];
    old.songMode = true;
    const m = migrate(old)!;
    expect(m.mode).toBe('arrangement');
    expect(arrBars(m.arr)).toBe(2);
    expect('song' in m).toBe(false);
    const plain = JSON.parse(JSON.stringify(plainProject())) as Record<string, unknown>;
    delete plain.arr; delete plain.mode;
    expect(migrate(plain)!.mode).toBe('session');
  });
});

describe('Store: arrangement', () => {
  it('places, edits and undoes', () => {
    const s = new Store(plainProject());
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
    const s = new Store(plainProject());
    expect(s.arrAppendScene(0)).toBe(0);
    const n = s.get().arr.length;
    expect(n).toBe(s.get().patterns[0].has.filter(Boolean).length);
    expect(s.arrAppendScene(0)).toBe(1);
    expect(s.arrAppendScene(9)).toBe(-1); // an empty scene adds nothing
  });
  it('makes a song from the rows: filled scenes one after another, one undo step', () => {
    const s = new Store(plainProject());
    s.selectPattern(1);
    s.toggleStep(3, 0); // a bass clip in row 2
    s.selectPattern(3);
    s.setLength(32);
    s.toggleStep(0, 0); // a two-bar kick clip in row 4
    s.arrPlace(b(0, 5, 0, 8)); // what was on the timeline goes
    s.arrSetMarks([{ bar: 1, label: 'Old' }]); // and so do its sections
    const before = s.get().arr;
    expect(s.arrFromScenes([0, 1, 2, 3])).toBe(3); // row 3 is empty and skipped
    const arr = s.get().arr;
    expect(s.get().marks).toBeUndefined();
    expect(arrBars(arr)).toBe(1 + 1 + 2);
    expect(arr.filter((x) => x.scene === 5)).toEqual([]);
    expect(arr.filter((x) => x.scene === 0).every((x) => x.start === 0 && x.bars === 1)).toBe(true);
    expect(arr.filter((x) => x.scene === 1).map((x) => [x.track, x.start, x.bars])).toEqual([[3, 1, 1]]);
    expect(arr.filter((x) => x.scene === 3).map((x) => [x.track, x.start, x.bars])).toEqual([[0, 2, 2]]);
    s.undo();
    expect(s.get().arr).toEqual(before);
    s.redo();
    expect(s.get().arr).toEqual(arr);
  });
  it('a song from rows with nothing in them changes nothing and leaves no undo step', () => {
    const s = new Store(plainProject());
    expect(s.arrFromScenes([])).toBe(0);
    expect(s.arrFromScenes([9, 12])).toBe(0);
    expect(s.canUndo).toBe(false);
    expect(s.get().arr).toEqual([]);
  });
  it('a song from rows stops at the end of the timeline and leaves the play mode alone', () => {
    const s = new Store(plainProject());
    s.setLength(64); // scene 0 is four bars long
    expect(s.arrFromScenes(Array(MAX_BARS).fill(0))).toBe(MAX_BARS / 4);
    expect(arrBars(s.get().arr)).toBe(MAX_BARS);
    expect(s.get().mode).toBe('session');
  });
  it('mode needs blocks; clearing returns to Session; switching is not undoable', () => {
    const s = new Store(plainProject());
    s.setMode('arrangement');
    expect(s.get().mode).toBe('session');
    s.arrAppendScene(0);
    s.setMode('arrangement');
    expect(s.get().mode).toBe('arrangement');
    s.arrClear();
    expect(s.get().mode).toBe('session');
  });
  it('render length follows the arrangement', () => {
    const p = plainProject();
    p.bpm = 60;
    const plain = renderSeconds(p);
    p.arr = [b(0, 0, 0, 3)];
    expect(renderSeconds(p)).toBe(3 * 16 * 0.25);
    expect(plain).toBe(16 * 4 * 0.25);
  });
});

describe('arrangement 2.0', () => {
  it('loops a range instead of the whole timeline', () => {
    const arr = [b(0, 1, 0, 4), b(0, 2, 4, 4)];
    const loop = { start: 2, bars: 3 }; // bars 3..5
    expect(arrangementAt(arr, 1, 0, loop).bar).toBe(2);
    expect(arrangementAt(arr, 1, 16 * 2, loop).bar).toBe(4);
    expect(arrangementAt(arr, 1, 16 * 3, loop).bar).toBe(2); // wrapped
    // the loop begins inside the first block: its clip runs as if the block had started two bars earlier
    const at = arrangementAt(arr, 1, 0, loop);
    expect(at.tracks[0]).toEqual({ scene: 1, started: -32 });
    const later = arrangementAt(arr, 1, 16 * 2, loop);
    expect(later.tracks[0]).toEqual({ scene: 2, started: 32 }); // the second block starts with this pass's bar 5
    // no loop, or an unusable one: the whole arrangement
    expect(arrangementAt(arr, 1, 16 * 9).bar).toBe(1);
    expect(arrangementAt(arr, 1, 16 * 9, { start: 3, bars: 0 }).bar).toBe(1);
  });

  it('validLoop and loopBetween', () => {
    expect(validLoop(null)).toBeNull();
    expect(validLoop({ start: MAX_BARS + 6, bars: 4 })).toEqual({ start: MAX_BARS - 1, bars: 1 });
    expect(loopBetween(5, 2)).toEqual({ start: 2, bars: 4 });
  });

  it('records launches bar by bar: a clip that keeps playing grows one block', () => {
    let arr: ArrBlock[] = [];
    arr = recordBar(arr, 0, 1, 0);
    arr = recordBar(arr, 0, 1, 1);
    arr = recordBar(arr, 0, 1, 2);
    expect(arr).toEqual([b(0, 1, 0, 3)]);
    arr = recordBar(arr, 0, 2, 3); // another clip launched
    arr = recordBar(arr, 0, 2, 4);
    // bar 5: the track was stopped, nothing written; bar 6: scene 1 again
    arr = recordBar(arr, 0, 1, 6);
    expect(arr).toEqual([b(0, 1, 0, 3), b(0, 2, 3, 2), b(0, 1, 6, 1)]);
    expect(recordBar(arr, 0, 1, MAX_BARS)).toBe(arr);
  });

  it('recording over an older block of another scene overwrites it bar by bar', () => {
    let arr = [b(0, 5, 0, 8)];
    arr = recordBar(arr, 0, 1, 2);
    arr = recordBar(arr, 0, 1, 3);
    expect(arr).toEqual([b(0, 5, 0, 2), b(0, 1, 2, 2), b(0, 5, 4, 4)]);
    // the same scene already there is kept as it is
    expect(recordBar(arr, 0, 5, 5)).toBe(arr);
  });

  it('a recording take is one undo step however long it runs', async () => {
    const s = new Store(plainProject());
    s.arrRecord([{ track: 0, scene: 0 }], 0, 1);
    await new Promise((r) => setTimeout(r, 750)); // longer than the knob coalescing window
    s.arrRecord([{ track: 0, scene: 0 }, { track: 1, scene: 0 }], 1, 1);
    expect(s.get().arr).toEqual([b(0, 0, 0, 2), b(1, 0, 1, 1)]);
    s.undo();
    expect(s.get().arr).toEqual([]);
  });

  it('a drag moves and stretches a block in one undo step; the loop is not an undo step', () => {
    const s = new Store(plainProject());
    s.arrPlace(b(0, 0, 0, 2));
    s.arrPlace(b(0, 1, 6, 2));
    s.arrSet(0, 0, 5, 3);
    expect(s.get().arr).toEqual([b(0, 0, 5, 3)]); // it landed over the other block and covered it
    expect(blockAt(s.get().arr, 0, 7)?.scene).toBe(0); // the dragged block covers what it lands on
    expect(blockAt(s.get().arr, 0, 0)).toBeUndefined();
    s.undo();
    expect(s.get().arr).toEqual([b(0, 0, 0, 2), b(0, 1, 6, 2)]);
    const fresh = new Store(plainProject());
    fresh.arrSetLoop({ start: 1, bars: 2 });
    expect(fresh.get().arrLoop).toEqual({ start: 1, bars: 2 });
    expect(fresh.canUndo).toBe(false);
    s.arrClear();
    expect(s.get().arrLoop).toBeNull();
  });
});

describe('arranging by subtraction', () => {
  it('fillAll puts every track with a clip anywhere on the whole timeline', async () => {
    const { fillAll, sceneFor } = await import('../src/arrangement');
    const { defaultProject } = await import('../src/model');
    const p = plainProject();
    p.patterns[2].has[4] = true; // lead only has a clip in scene 3
    const arr = fillAll(p, 0, 32);
    expect(arr.map((b) => b.track)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(arr.every((b) => b.start === 0 && b.bars === 32)).toBe(true);
    expect(arr.find((b) => b.track === 4)?.scene).toBe(2);
    expect(sceneFor(p, 7, 0)).toBe(-1);
  });
  it('eraseRange trims and splits', async () => {
    const { eraseRange } = await import('../src/arrangement');
    const arr = [{ track: 0, scene: 0, start: 0, bars: 16 }, { track: 1, scene: 0, start: 0, bars: 16 }];
    expect(eraseRange(arr, 0, 4, 8)).toEqual([{ track: 0, scene: 0, start: 0, bars: 4 }, { track: 0, scene: 0, start: 8, bars: 8 }, arr[1]]);
    expect(eraseRange(arr, 0, 0, 16).filter((b) => b.track === 0)).toEqual([]);
    expect(eraseRange(arr, 0, 12, 4)[0]).toEqual({ track: 0, scene: 0, start: 0, bars: 4 });
  });
  it('skeletons fill the length exactly, in whole sections', async () => {
    const { skeleton, FORMS } = await import('../src/arrangement');
    for (const form of ['song', 'dance', 'arc'] as const) {
      for (const bars of [16, 32, 64]) {
        const m = skeleton(form, bars);
        expect(m[0].bar).toBe(0);
        expect(m.map((x) => x.label)).toEqual(FORMS[form].map(([l]) => l).slice(0, m.length));
        for (let i = 1; i < m.length; i++) expect(m[i].bar).toBeGreaterThan(m[i - 1].bar);
        expect(m[m.length - 1].bar).toBeLessThan(bars);
      }
    }
    expect(skeleton('dance', 64).map((x) => x.bar)).toEqual([0, 8, 16, 32, 40, 48, 56]);
    expect(skeleton('arc', 64).map((x) => x.bar)).toEqual([0, 24, 48]);
  });
  it('layering: pulse first, last in leaves first, fits the length', async () => {
    const { layering } = await import('../src/arrangement');
    const { defaultProject } = await import('../src/model');
    const p = plainProject();
    const arr = layering(p, 0, 32, 4);
    const byTrack = Object.fromEntries(arr.map((b) => [b.track, b]));
    expect(byTrack[0]).toMatchObject({ start: 0, bars: 32 }); // kick
    expect(byTrack[2].start).toBeLessThan(byTrack[3].start); // hat before bass
    for (const b of arr) expect(b.start + b.bars).toBeLessThanOrEqual(32);
    const starts = arr.map((b) => b.start).sort((a, b) => a - b);
    expect(new Set(starts).size).toBe(arr.length);
  });
  it('markers round-trip through the store, the migration and a share link', async () => {
    const { Store } = await import('../src/store/store');
    const { compact, expand } = await import('../src/projects');
    const { migrate } = await import('../src/model');
    const s = new Store(plainProject());
    s.arrSkeleton('arc', 32);
    expect(s.get().marks).toEqual([{ bar: 0, label: 'Exposition' }, { bar: 12, label: 'Climax' }, { bar: 24, label: 'Resolution' }]);
    const back = migrate(expand(JSON.parse(JSON.stringify(compact(s.get())))))!;
    expect(back.marks).toEqual(s.get().marks);
    s.arrSetMarks([]);
    expect(s.get().marks).toBeUndefined();
    s.undo();
    expect(s.get().marks?.length).toBe(3);
  });
});
