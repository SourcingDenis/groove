import { describe, expect, it } from 'vitest';
import { emptyStep, hit, type Step } from '../src/model';
import { rects, rowsFor } from '../src/pianoroll';
import { copyNotes, drawVel, inBox, moveNotes, pasteNotes, removeNotes, resizeNotes, scaleVel, toggle } from '../src/rolledit';
import { Store } from '../src/store/store';

const row = (o: Record<number, Step>, n = 16) => Array.from({ length: n }, (_, i) => o[i] ?? emptyStep());
const notes = (r: Step[]) => r.flatMap((s, i) => (s.on ? s.notes.map((p) => `${i}:${p}`) : []));
const ladder = rowsFor({ root: 0, scale: 'major' }, true, 0, 127);
const o = { ladder, poly: false, trackLen: 16 };

describe('roll: several notes', () => {
  it('moves by scale degrees with everything the step carries', () => {
    const r = row({ 0: { ...hit([60]), len: 2, accent: true, locks: { tone: 0.3 } }, 4: hit([64]) });
    const e = moveNotes(r, [{ step: 0, pitch: 60 }, { step: 4, pitch: 64 }], 2, 1, o);
    expect(notes(e.row)).toEqual(['2:62', '6:65']);
    expect(e.row[2]).toMatchObject({ len: 2, accent: true, locks: { tone: 0.3 } });
    expect(e.sel).toEqual([{ step: 2, pitch: 62 }, { step: 6, pitch: 65 }]);
    expect(notes(r)).toEqual(['0:60', '4:64']);
  });

  it('stops at the edges without squashing the shape', () => {
    const r = row({ 2: hit([60]), 12: hit([64]) });
    const sel = [{ step: 2, pitch: 60 }, { step: 12, pitch: 64 }];
    expect(notes(moveNotes(r, sel, 9, 0, o).row)).toEqual(['5:60', '15:64']);
    expect(notes(moveNotes(r, sel, -9, 0, o).row)).toEqual(['0:60', '10:64']);
    const top = { ...o, ladder: [65, 64, 62, 60] };
    expect(notes(moveNotes(r, sel, 0, 9, top).row)).toEqual(['2:62', '12:65']);
    expect(notes(moveNotes(r, sel, 0, -9, top).row)).toEqual(['2:60', '12:64']);
  });

  it('notes may move onto places the others are leaving', () => {
    const r = row({ 0: hit([60]), 1: hit([62]), 2: hit([64]) });
    const sel = [0, 1, 2].map((s) => ({ step: s, pitch: r[s].notes[0] }));
    expect(notes(moveNotes(r, sel, 1, 0, o).row)).toEqual(['1:60', '2:62', '3:64']);
  });

  it('takes one note out of a chord; joins a chord, replaces on a mono track', () => {
    const r = row({ 0: hit([60, 64]), 4: hit([67]) });
    const sel = [{ step: 0, pitch: 64 }];
    expect(notes(moveNotes(r, sel, 4, 0, { ...o, poly: true }).row)).toEqual(['0:60', '4:64', '4:67']);
    expect(notes(moveNotes(r, sel, 4, 0, o).row)).toEqual(['0:60', '4:64']);
  });

  it('copies while moving; without a move nothing changes', () => {
    const r = row({ 0: hit([60]) });
    expect(notes(moveNotes(r, [{ step: 0, pitch: 60 }], 4, 0, { ...o, copy: true }).row)).toEqual(['0:60', '4:60']);
    const same = moveNotes(r, [{ step: 0, pitch: 60 }], 0, 0, { ...o, copy: true });
    expect(notes(same.row)).toEqual(['0:60']);
  });

  it('copies never share a step object with the original', () => {
    const r = row({ 0: { ...hit([60]), locks: { tone: 0.3 } } });
    const e = pasteNotes(r, copyNotes(r, [{ step: 0, pitch: 60 }], 16)!, 4, o);
    e.row[4].notes.push(1);
    e.row[4].locks!.tone = 1;
    expect(e.row[0]).toMatchObject({ notes: [60], locks: { tone: 0.3 } });
  });

  it('pastes a beat-aligned span on and counts what does not fit', () => {
    const r = row({ 2: hit([60]), 6: { ...hit([64]), len: 2 } });
    const f = copyNotes(r, [{ step: 2, pitch: 60 }, { step: 6, pitch: 64 }], 16)!;
    expect(f).toMatchObject({ from: 2, span: 8 });
    expect(notes(pasteNotes(r, f, 10, o).row)).toEqual(['2:60', '6:64', '10:60', '14:64']);
    const cut = pasteNotes(r, f, 13, o);
    expect(notes(cut.row)).toEqual(['2:60', '6:64', '13:60']);
    expect(cut.lost).toBe(1);
  });

  it('a chord pasted on a mono track leaves its top note', () => {
    const r = row({ 0: hit([60, 64, 67]) });
    const f = copyNotes(r, [60, 64, 67].map((pitch) => ({ step: 0, pitch })), 16)!;
    expect(notes(pasteNotes(row({}), f, 0, o).row)).toEqual(['0:67']);
  });

  it('deletes, resizes and selects by box', () => {
    const r = row({ 0: { ...hit([60, 64]), len: 2 }, 4: { ...hit([62]), len: 3 } });
    expect(notes(removeNotes(r, [{ step: 0, pitch: 60 }, { step: 4, pitch: 62 }]))).toEqual(['0:64']);
    const longer = resizeNotes(r, [{ step: 0, pitch: 60 }, { step: 4, pitch: 62 }], -2, 16);
    expect([longer[0].len, longer[4].len]).toEqual([1, 1]);
    const rows = [64, 62, 60];
    const box = inBox(rects(r, 16), (p) => rows.indexOf(p), 6.5, 2.5, 1.5, 0.5);
    expect(box).toEqual([{ step: 0, pitch: 60 }, { step: 0, pitch: 64 }, { step: 4, pitch: 62 }]);
    expect(toggle(box, { step: 0, pitch: 64 })).toHaveLength(2);
  });

  it('velocity: together in proportion, or drawn as a line', () => {
    const r = row({ 0: { ...hit([60]), vel: 0.8 }, 4: { ...hit([60]), vel: 0.4 }, 8: { ...hit([60]), vel: 0.6 } });
    const q = scaleVel(r, [0, 4], 0.4);
    expect([q[0].vel, q[4].vel, q[8].vel]).toEqual([0.4, 0.2, 0.6]);
    expect(scaleVel(r, [0, 4], 0.5, 4)[0].vel).toBe(1);
    const l = drawVel(r, { step: 8, vel: 1 }, { step: 0, vel: 0.2 });
    expect([l[0].vel, l[4].vel, l[8].vel]).toEqual([0.2, 0.6, 1]);
    expect(l[2].on).toBe(false);
  });

  it('store: one gesture is one undo step, however long; the next is another', () => {
    const s = new Store();
    const start = s.get().patterns[0].steps[3];
    s.setRow(3, row({ 1: hit([40]) }), 'roll:1');
    s.setRow(3, row({ 2: hit([40]) }), 'roll:1');
    s.setRow(3, row({ 3: hit([40]) }), 'roll:2');
    s.undo();
    expect(notes(s.get().patterns[0].steps[3])).toEqual(['2:40']);
    s.undo();
    expect(s.get().patterns[0].steps[3]).toEqual(start);
  });
});
