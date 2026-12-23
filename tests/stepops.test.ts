import { describe, expect, it } from 'vitest';
import { clearSteps, copyHits, copySteps, euclid, euclidFill, hitsIn, humanize, moveHits, pasteHits, pasteSteps, randomize, removeHits, rotate } from '../src/stepops';
import { emptyStep, hit, type Step } from '../src/model';
import { mulberry32 } from '../src/lab/generate';
import { Store } from '../src/store/store';
import { oneBarProject } from './fixtures';

const row = (on: number[], n = 16): Step[] => Array.from({ length: n }, (_, i) => (on.includes(i) ? hit([36]) : emptyStep()));
const ons = (r: Step[]) => r.flatMap((s, i) => (s.on ? [i] : []));

describe('euclid', () => {
  it('spreads hits evenly', () => {
    expect(euclid(4, 16).flatMap((b, i) => (b ? [i] : []))).toEqual([0, 4, 8, 12]);
    expect(euclid(3, 8).filter(Boolean).length).toBe(3);
    expect(euclid(0, 8).some(Boolean)).toBe(false);
    expect(euclid(99, 8).every(Boolean)).toBe(true);
  });
  it('rotates', () => expect(euclid(4, 16, 1).flatMap((b, i) => (b ? [i] : []))).toEqual([1, 5, 9, 13]));
});

describe('step operations', () => {
  it('rotate wraps inside the clip length and leaves the tail alone', () => {
    const r = row([0, 4, 15], 16);
    expect(ons(rotate(r, 16, 1))).toEqual([0, 1, 5]);
    expect(ons(rotate(r, 8, 1))).toEqual([1, 5, 15]);
    expect(ons(rotate(r, 16, -1))).toEqual([3, 14, 15]);
    expect(ons(rotate(r, 16, 16))).toEqual([0, 4, 15]);
  });
  it('humanize is deterministic, stays in range and does not move steps that are off', () => {
    const r = row([0, 4, 8]);
    const a = humanize(r, 16, 0.8, mulberry32(1)), b = humanize(r, 16, 0.8, mulberry32(1));
    expect(a).toEqual(b);
    for (const s of a) { expect(s.vel).toBeGreaterThanOrEqual(0.1); expect(s.vel).toBeLessThanOrEqual(1); expect(Math.abs(s.nudge)).toBeLessThanOrEqual(0.5); }
    expect(a[1].nudge).toBe(0);
    expect(ons(a)).toEqual([0, 4, 8]);
    expect(humanize(r, 16, 0, mulberry32(1))).toEqual(r);
  });
  it('euclidFill keeps existing settings and copies the template onto new steps', () => {
    const r = row([0]); r[0].vel = 0.5;
    const out = euclidFill(r, 16, 4, 0, hit([40], 0.8));
    expect(ons(out)).toEqual([0, 4, 8, 12]);
    expect(out[0].vel).toBe(0.5);
    expect(out[4].notes).toEqual([40]);
  });
  it('randomize respects the clip length and density bounds', () => {
    const rng = mulberry32(3);
    expect(ons(randomize(row([]), 16, 0, rng, hit([36])))).toEqual([]);
    const out = randomize(row([]), 8, 1, mulberry32(3), hit([36]));
    expect(ons(out).every((i) => i < 8)).toBe(true);
    expect(ons(out).length).toBeGreaterThan(3);
    expect(randomize(row([]), 16, 0.5, mulberry32(9), hit([36]))).toEqual(randomize(row([]), 16, 0.5, mulberry32(9), hit([36])));
  });
  it('copy, paste and clear a range without sharing objects', () => {
    const r = row([0, 2]);
    const clip = copySteps(r, 0, 4);
    const out = pasteSteps(r, 16, 8, clip);
    expect(ons(out)).toEqual([0, 2, 8, 10]);
    out[8].notes.push(99);
    expect(clip[0].notes).toEqual([36]);
    expect(ons(pasteSteps(r, 16, 14, clip))).toEqual([0, 2, 14]);
    expect(ons(clearSteps(out, 0, 4))).toEqual([8, 10]);
  });
});

describe('Store.editRow', () => {
  it('applies an operation as one undo step', () => {
    const st = new Store(oneBarProject());
    const t = st.get().tracks.findIndex((x) => x.kind === 'kick');
    const before = st.get().patterns[st.get().current].steps[t].flatMap((s, i) => (s.on ? [i] : []));
    st.editRow(t, (r, n, tpl) => euclidFill(r, n, 4, 0, tpl));
    const on = () => st.get().patterns[st.get().current].steps[t].flatMap((s, i) => (s.on ? [i] : []));
    expect(on()).toEqual([0, 4, 8, 12]);
    expect(st.get().patterns[st.get().current].has[t]).toBe(true);
    st.undo();
    expect(on()).toEqual(before);
  });
});

describe('chosen hits', () => {
  const src = () => { const r = row([0, 4, 6], 16); r[4] = { ...r[4], vel: 0.3, locks: { tone: 0.2 } }; return r; };
  it('are found in the clip, whole or between two steps in either order', () => {
    expect(hitsIn(src(), 16)).toEqual([0, 4, 6]);
    expect(hitsIn(src(), 5)).toEqual([0, 4]);
    expect(hitsIn(src(), 16, 7, 3)).toEqual([4, 6]);
  });
  it('move together with what the steps hold, and stop at the ends', () => {
    const a = moveHits(src(), 16, [4, 6], 2);
    expect(ons(a.row)).toEqual([0, 6, 8]);
    expect(a.sel).toEqual([6, 8]);
    expect(a.row[6]).toMatchObject({ vel: 0.3, locks: { tone: 0.2 } });
    expect(moveHits(src(), 16, [4, 6], 99).sel).toEqual([13, 15]);
    expect(moveHits(src(), 16, [0, 6], -3).sel).toEqual([0, 6]);
    expect(ons(moveHits(src(), 16, [4], 1, true).row)).toEqual([0, 4, 5, 6]);
  });
  it('are removed whole, copied and pasted, and what does not fit is counted', () => {
    expect(removeHits(src(), [4])[4]).toEqual(emptyStep());
    const c = copyHits(src(), 16, [4, 6])!;
    expect(c).toMatchObject({ from: 4, span: 4 });
    const p = pasteHits(src(), 16, 13, c);
    expect(p).toMatchObject({ sel: [13, 15], lost: 0 });
    expect(p.row[13].vel).toBe(0.3);
    expect(pasteHits(src(), 16, 15, c)).toMatchObject({ sel: [15], lost: 1 });
    expect(pasteHits(src(), 16, 13, c, [60]).row[13].notes).toEqual([60]);
    expect(copyHits(src(), 16, [1])).toBeNull();
  });
});
