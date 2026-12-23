import { describe, expect, it } from 'vitest';
import { defaultProject, emptyStep, hit } from '../src/model';
import { noteGate, triggerForTrack } from '../src/engine/sequencer';
import { addNote, clampLen, clippedByLoop, gridLevel, noteAt, rects, removePitch, rowsFor, rulerLabel, shiftPitch, soundingLen, edgePull, HIGHEST, LOWEST, nearestRow } from '../src/pianoroll';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const row = (n = 16) => Array.from({ length: n }, emptyStep);

describe('noteGate', () => {
  it('a mono note is cut by the next note', () => {
    const r = row();
    r[0] = { ...hit([36]), len: 6 };
    r[3] = hit([40]);
    expect(noteGate(r, 0, 16, 6, true)).toBe(3);
    expect(noteGate(r, 0, 16, 6, false)).toBe(6);
  });
  it('wraps around the loop and never exceeds it', () => {
    const r = row(8);
    r[1] = hit([36]);
    expect(noteGate(r, 6, 8, 5, true)).toBe(3);
    expect(noteGate(row(8), 6, 8, 20, true)).toBe(8);
  });
});

describe('triggers carry the length', () => {
  it('len and legato after a long note', () => {
    const p = plainProject();
    const r = p.patterns[0].steps[3];
    r.fill(emptyStep());
    r[0] = { ...hit([36]), len: 4 };
    r[4] = { ...hit([43]), slide: true };
    const t = triggerForTrack(p, 0, 3, 0)!;
    expect(t.len).toBe(4);
    expect(t.legato).toBe(true);
    expect(triggerForTrack(p, 0, 3, 1)).toBeNull();
  });
  it('a ratcheted step ignores the length', () => {
    const p = plainProject();
    p.patterns[0].steps[3][0] = { ...hit([36]), len: 4, ratchet: 2 };
    expect(triggerForTrack(p, 0, 3, 0)!.len).toBe(1);
  });
  it('old steps without len are one step', () => {
    expect(triggerForTrack(plainProject(), 0, 0, 0)!.len).toBe(1);
  });
});

describe('piano roll operations', () => {
  it('lists bars and finds the one under a step', () => {
    const r = row();
    r[2] = { ...hit([60, 64]), len: 3 };
    expect(rects(r, 16)).toEqual([{ step: 2, pitch: 60, len: 3 }, { step: 2, pitch: 64, len: 3 }]);
    expect(noteAt(r, 16, 4, 64)).toMatchObject({ step: 2 });
    expect(noteAt(r, 16, 5, 64)).toBeNull();
    expect(rects(r, 4)[0].len).toBe(2); // clipped by a shorter loop
  });
  it('adds: mono replaces, poly stacks', () => {
    const r = row();
    r[0] = hit([60]);
    expect(addNote(r, 0, 64, 1, false).notes).toEqual([64]);
    expect(addNote(r, 0, 64, 1, true).notes).toEqual([60, 64]);
    expect(addNote(row(), 1, 50, 3, false)).toMatchObject({ on: true, notes: [50], len: 3 });
  });
  it('removes the last pitch and switches the step off', () => {
    expect(removePitch(hit([60, 64]), 60).notes).toEqual([64]);
    expect(removePitch(hit([60]), 60)).toMatchObject({ on: false, notes: [] });
  });
  it('clamps length to the loop', () => {
    expect(clampLen(9, 12, 16)).toBe(4);
    expect(clampLen(0, 0, 16)).toBe(1);
  });
  it('folds to the key and moves by scale degrees', () => {
    const rows = rowsFor({ root: 0, scale: 'major' }, true, 60, 72);
    expect(rows).toEqual([72, 71, 69, 67, 65, 64, 62, 60]);
    expect(shiftPitch(rows, 60, 1)).toBe(62);
    expect(shiftPitch(rows, 72, 5)).toBe(72);
    expect(rowsFor({ root: 0, scale: 'chromatic' }, true, 60, 62)).toEqual([62, 61, 60]);
  });
});

describe('roll time and sound markers', () => {
  it('labels bars and beats, nothing between', () => {
    expect([0, 1, 4, 8, 16, 20, 32].map(rulerLabel)).toEqual(['1', '', '1.2', '1.3', '2', '2.2', '3']);
    expect([0, 4, 5, 16].map(gridLevel)).toEqual(['bar', 'beat', 'step', 'bar']);
  });
  it('sounding length follows the engine gate', () => {
    const p = plainProject();
    const r = p.patterns[0].steps[3];
    r.fill(emptyStep());
    r[0] = { ...hit([36]), len: 6 };
    r[3] = hit([40]);
    expect(soundingLen(r, 0, 16, true)).toBe(3);
    expect(soundingLen(r, 0, 16, false)).toBe(6);
    expect(triggerForTrack(p, 0, 3, 0)!.len).toBe(soundingLen(r, 0, 16, true));
    r[8] = { ...hit([36]), len: 4, ratchet: 2 };
    expect(soundingLen(r, 8, 16, true)).toBe(1);
    expect(soundingLen(r, 8, 16, false)).toBe(1);
  });
  it('flags a note longer than the loop', () => {
    const r = row();
    r[14] = { ...hit([60]), len: 4 };
    expect(clippedByLoop(r[14], 14, 16)).toBe(true);
    expect(clippedByLoop(r[14], 14, 18)).toBe(false);
    expect(soundingLen(r, 14, 16, false)).toBe(2);
  });
});

describe('store: length and move', () => {
  it('sets a length with one undo step per drag', () => {
    const s = new Store(plainProject());
    s.setStepNotes(3, 4, [40]);
    s.setStep(3, 4, { len: 2 });
    s.setStep(3, 4, { len: 3 });
    expect(s.get().patterns[0].steps[3][4].len).toBe(3);
    s.undo();
    expect(s.get().patterns[0].steps[3][4].len).toBeUndefined();
  });
  it('moves a step with its properties', () => {
    const s = new Store(plainProject());
    s.setStepNotes(3, 4, [40]);
    s.setStep(3, 4, { len: 3, accent: true });
    s.moveStep(3, 4, 8);
    const r = s.get().patterns[0].steps[3];
    expect(r[4].on).toBe(false);
    expect(r[8]).toMatchObject({ on: true, notes: [40], len: 3, accent: true });
  });
});

describe('the whole range in one scroll', () => {
  it('has a row for every note, and folded to a key none is out of reach', () => {
    expect(rowsFor({ root: 0, scale: 'minor' }, false, LOWEST, HIGHEST)).toHaveLength(128);
    const folded = rowsFor({ root: 9, scale: 'minor' }, true, LOWEST, HIGHEST);
    expect(folded).toContain(24); // C1
    expect(folded[nearestRow(folded, 61)]).toBeOneOf([60, 62]);
  });
  it('pulls the view only near its edges, faster further out', () => {
    expect(edgePull(200, 100, 400)).toBe(0);
    expect(edgePull(110, 100, 400)).toBeLessThan(0);
    expect(edgePull(395, 100, 400)).toBeGreaterThan(0);
    expect(edgePull(1000, 100, 400)).toBe(16);
  });
});
