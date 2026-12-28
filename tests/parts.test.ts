import { describe, expect, it } from 'vitest';
import { arrBars, blockAt, MAX_BARS } from '../src/arrangement';
import type { ArrBlock, Mark, Project } from '../src/model';
import { cellScene, duplicatePart, insertScene, movePart, parts, removePart, renamePart, resizePart, setCell, stepBars, type SongEdit } from '../src/parts';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const b = (track: number, scene: number, start: number, bars: number): ArrBlock => ({ track, scene, start, bars });
/** Tracks 0-4 hold clips in scene 0; scene 1 (two bars) has kick and bass, scene 2 a lead. */
function song(arr: ArrBlock[], marks?: Mark[]): Project {
  const p = plainProject();
  p.patterns[1].has[0] = p.patterns[1].has[3] = true;
  p.patterns[1].length = 32;
  p.patterns[2].has[4] = true;
  p.arr = arr;
  if (marks) p.marks = marks;
  return p;
}
const ok = (r: SongEdit | string): SongEdit => { if (typeof r === 'string') throw new Error(r); return r; };
const after = (p: Project, r: SongEdit | string): Project => ({ ...p, ...ok(r) });
const shape = (p: Project) => parts(p).map((x) => [x.scene, x.start, x.bars]);
const name = () => 'Part';

describe('parts', () => {
  it('cuts the timeline at every block edge and marker inside the song', () => {
    const p = song([b(0, 0, 0, 8), b(3, 0, 4, 4), b(0, 1, 8, 2)], [{ bar: 2, label: 'In' }, { bar: 40, label: 'Later' }]);
    expect(shape(p)).toEqual([[0, 0, 2], [0, 2, 2], [0, 4, 4], [1, 8, 2]]);
    expect(parts(p)[1].label).toBe('In');
    expect(parts(p)[2].clips[3]).toBe(0);
    expect(parts(song([]))).toEqual([]);
  });
  it('shows silence as a part', () => {
    expect(shape(song([b(0, 0, 2, 2), b(0, 0, 6, 2)]))).toEqual([[-1, 0, 2], [0, 2, 2], [-1, 4, 2], [0, 6, 2]]);
  });
  it('two equal parts in a row stay two parts', () => {
    let p = song([]);
    p = after(p, insertScene(p, 1, 0));
    p = after(p, insertScene(p, 1, 2));
    expect(shape(p)).toEqual([[1, 0, 2], [1, 2, 2]]);
  });
});

describe('whole parts', () => {
  const abc = () => song([b(0, 0, 0, 4), b(3, 1, 4, 2), b(4, 2, 6, 4)], [{ bar: 4, label: 'B' }, { bar: 6, label: 'C' }]);
  it('inserts a scene and moves blocks and markers after it', () => {
    const p = after(abc(), insertScene(abc(), 1, 4));
    expect(shape(p)).toEqual([[0, 0, 4], [1, 4, 2], [1, 6, 2], [2, 8, 4]]);
    expect(p.marks).toEqual([{ bar: 6, label: 'B' }, { bar: 8, label: 'C' }]);
    expect(insertScene(abc(), 9, 4)).toBe('empty');
  });
  it('splits a block that runs across the place', () => {
    const p = song([b(0, 0, 0, 8)], [{ bar: 4, label: 'Two' }]);
    expect(after(p, insertScene(p, 2, 4)).arr).toEqual([b(0, 0, 0, 4), b(0, 0, 5, 4), b(4, 2, 4, 1)]);
  });
  it('a marker waiting past the end does not cut a part added there', () => {
    const p = song([b(0, 0, 0, 1)], [{ bar: 2, label: 'Old' }, { bar: 9, label: 'Plan' }]);
    const q = after(p, insertScene(p, 1, 1));
    expect(shape(q)).toEqual([[0, 0, 1], [1, 1, 2]]);
    expect(q.marks).toEqual([{ bar: 9, label: 'Plan' }]);
  });
  it('removes a part without leaving a hole', () => {
    const p = after(abc(), removePart(abc(), 1));
    expect(shape(p)).toEqual([[0, 0, 4], [2, 4, 4]]);
    expect(p.marks).toEqual([{ bar: 4, label: 'C' }]);
  });
  it('the neighbours of a removed part stay two parts', () => {
    const p = song([b(0, 0, 0, 12), b(3, 0, 4, 4)]);
    expect(shape(after(p, removePart(p, 1)))).toEqual([[0, 0, 4], [0, 4, 4]]);
  });
  it('moves both ways and back again, with its name', () => {
    const start = abc();
    const down = after(start, movePart(start, 0, 2));
    expect(shape(down)).toEqual([[1, 0, 2], [2, 2, 4], [0, 6, 4]]);
    expect(down.marks).toEqual([{ bar: 0, label: 'B' }, { bar: 2, label: 'C' }]);
    const back = after(down, movePart(down, 2, 0));
    expect(back.arr).toEqual(start.arr);
    expect(back.marks).toEqual(start.marks);
    const mid = after(start, movePart(start, 0, 1));
    expect(shape(mid)).toEqual([[1, 0, 2], [0, 2, 4], [2, 6, 4]]);
    expect(movePart(start, 0, 3)).toBe('same');
  });
  it('silence cannot be moved to the end, where it would vanish', () => {
    const p = song([b(0, 0, 0, 2), b(0, 0, 4, 2)]);
    expect(movePart(p, 1, 2)).toBe('last');
    expect(shape(after(p, movePart(p, 1, 0)))).toEqual([[-1, 0, 2], [0, 2, 2], [0, 4, 2]]);
  });
  it('duplicates, silence too', () => {
    expect(shape(after(abc(), duplicatePart(abc(), 1)))).toEqual([[0, 0, 4], [1, 4, 2], [1, 6, 2], [2, 8, 4]]);
    const p = song([b(0, 0, 2, 2)]);
    expect(shape(after(p, duplicatePart(p, 0)))).toEqual([[-1, 0, 2], [-1, 2, 2], [0, 4, 2]]);
  });
  it('gets longer and shorter; a block running on stays in one piece', () => {
    const p = song([b(0, 0, 0, 8), b(3, 0, 4, 4)]);
    const long = after(p, resizePart(p, 0, 6));
    expect(long.arr).toEqual([b(0, 0, 0, 10), b(3, 0, 6, 4)]);
    expect(after(long, resizePart(long, 0, 4)).arr).toEqual(p.arr);
    expect([1, 3, 4, 6, 8].map((n) => stepBars(n, 1))).toEqual([2, 4, 8, 8, 12]);
    expect([1, 3, 4, 6, 8, 12].map((n) => stepBars(n, -1))).toEqual([1, 2, 3, 4, 4, 8]);
  });
  it('stops at the end of the timeline', () => {
    const p = song([b(0, 0, 0, MAX_BARS)]);
    expect(insertScene(p, 0, 0)).toBe('full');
    expect(duplicatePart(p, 0)).toBe('full');
    expect(resizePart(p, 0, MAX_BARS + 4)).toBe('full');
  });
  it('a loop goes when bars before its end change, and stays otherwise', () => {
    const p = { ...abc(), arrLoop: { start: 4, bars: 2 } };
    expect(ok(removePart(p, 0)).arrLoop).toBeNull();
    expect(ok(removePart(p, 2)).arrLoop).toEqual({ start: 4, bars: 2 });
  });
});

describe('an instrument in a part', () => {
  it('goes out and comes back; the part keeps its edges', () => {
    const p = song([b(0, 0, 0, 8), b(3, 0, 4, 4)]);
    const off = after(p, setCell(p, 1, [3], null, name));
    expect(shape(off)).toEqual([[0, 0, 4], [0, 4, 4]]);
    expect(off.arr).toEqual([b(0, 0, 0, 8)]); // the kick was not touched
    expect(after(off, setCell(off, 1, [3], 0, name)).arr).toEqual(p.arr);
  });
  it('a column switches all its drums', () => {
    const p = song([b(3, 0, 0, 4)]);
    const on = after(p, setCell(p, 0, [0, 1, 2], 0, name));
    expect([0, 1, 2].map((t) => blockAt(on.arr, t, 3)?.scene)).toEqual([0, 0, 0]);
    // scene 1 has only the kick: the other drums leave
    expect(parts(after(on, setCell(on, 0, [0, 1, 2], 1, name)))[0].clips.slice(0, 4)).toEqual([1, null, null, 0]);
  });
  it('the last sound of the last part stays', () => {
    const p = song([b(0, 0, 0, 4), b(0, 1, 4, 2)]);
    expect(setCell(p, 1, [0], null, name)).toBe('last');
    expect(shape(after(p, setCell(p, 0, [0], null, name)))).toEqual([[-1, 0, 4], [1, 4, 2]]);
  });
  it('comes on with the clip of the part’s scene, else the first there is', () => {
    const p = song([b(0, 1, 0, 2)]);
    const x = parts(p)[0];
    expect(cellScene(p, x, [3])).toBe(1);
    expect(cellScene(p, x, [4])).toBe(2);
    expect(cellScene(p, x, [6])).toBe(-1);
    expect(setCell(p, 0, [6], 0, name)).toBe('empty');
  });
});

describe('in the store', () => {
  it('each edit is one undo step', () => {
    const s = new Store(song([b(0, 0, 0, 4), b(3, 1, 4, 2)]));
    const before = s.get();
    s.arrSetSong(ok(renamePart(before, 1, ' Drop ')));
    expect(parts(s.get())[1].label).toBe('Drop');
    s.arrSetSong(ok(movePart(s.get(), 1, 0)));
    s.undo();
    s.undo();
    expect(s.get()).toBe(before);
    expect(s.canUndo).toBe(false);
  });
  it('taking the only part away leaves an empty song and Session', () => {
    const s = new Store(song([b(0, 0, 0, 4)]));
    s.setMode('arrangement');
    s.arrSetSong(ok(removePart(s.get(), 0)), true);
    expect(arrBars(s.get().arr)).toBe(0);
    expect(s.get().mode).toBe('session');
  });
  it('a sketch session refuses a removal', () => {
    const s = new Store(song([b(0, 0, 0, 4)]));
    s.sketchUntil = Date.now() + 60_000;
    expect(s.arrSetSong(ok(removePart(s.get(), 0)), true)).toBe(false);
    expect(s.get().arr).toHaveLength(1);
  });
});

describe('parts of a split block', () => {
  it('a copy and a moved part keep their place in the clip', () => {
    const p = song([b(0, 1, 0, 1), { ...b(0, 1, 1, 1), from: 1 }]);
    expect(ok(duplicatePart(p, 1)).arr.at(-1)).toEqual({ ...b(0, 1, 2, 1), from: 1 });
    expect(ok(movePart(p, 1, 0)).arr).toEqual([{ ...b(0, 1, 0, 1), from: 1 }, b(0, 1, 1, 1)]);
  });
});
