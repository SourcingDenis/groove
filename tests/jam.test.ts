import { describe, expect, it } from 'vitest';
import type { PartOptions } from '../src/lab/build';
import { buildPart } from '../src/lab/build';
import type { DrumHits, GenHit } from '../src/lab/generate';
import { barRuns, rollKept } from '../src/lab/similar';
import { defaultProject } from '../src/model';
import { Store } from '../src/store/store';
import { scatterSlices } from '../src/variation';
import { mulberry32 } from '../src/lab/generate';

const o: PartOptions = { key: { root: 9, scale: 'minor' }, mood: 'melancholy', bars: 4, density: 0.6, seed: 5, style: 'auto' };
const inBar = (h: GenHit[], b: number) => h.filter((x) => x.step >= b * 16 && x.step < (b + 1) * 16).map((x) => [x.step, x.notes]);

describe('keeping bars while rolling', () => {
  it.each(['bass', 'chords', 'lead'] as const)('%s: the kept bars stay, the rest change', (role) => {
    const source = buildPart(role, o, { from: [] }) as GenHit[];
    const best = rollKept({ role, source, o: { ...o, seed: 900 }, ctx: { from: [] }, kept: [0, 2] })[0].part as GenHit[];
    for (const b of [0, 2]) expect(inBar(best, b)).toEqual(inBar(source, b));
    expect([...inBar(best, 1), ...inBar(best, 3)]).not.toEqual([...inBar(source, 1), ...inBar(source, 3)]);
  });

  it('keeps the bars of every drum', () => {
    const source = buildPart('beat', { ...o, style: 'electro' }, { from: [] }) as DrumHits;
    const best = rollKept({ role: 'beat', source, o: { ...o, style: 'auto', seed: 900 }, ctx: { from: [] }, kept: [1] })[0].part as DrumHits;
    for (const d of ['kick', 'snare', 'hat'] as const) expect(inBar(best[d], 1)).toEqual(inBar(source[d], 1));
  });

  it('joins neighbouring bars', () => expect(barRuns([2, 0, 1, 3, 1])).toEqual([[0, 64]]));
});

describe('scattered slices', () => {
  it('runs in 16ths over the slices, the bar opening on the first', () => {
    const row = scatterSlices(8, 32, mulberry32(1));
    expect(row.every((s) => s.on && s.notes[0] >= 0 && s.notes[0] < 8)).toBe(true);
    expect([row[0].notes, row[16].notes]).toEqual([[0], [0]]);
    expect(row.some((s) => s.prob < 1)).toBe(true);
    expect(row.some((s) => s.every)).toBe(true);
    expect(row.filter((_, i) => i % 4 === 0).every((s) => s.prob === 1 && !s.every)).toBe(true);
    expect(new Set(row.map((s) => s.notes[0])).size).toBeGreaterThan(4);
  });

  it('is written to an audio track in one undo step, and to no other', () => {
    const s = new Store(defaultProject());
    const t = s.get().tracks.findIndex((x) => x.kind === 'sampler');
    const before = JSON.stringify(s.get().patterns[1]);
    s.scatterClip(t, 1, 7);
    expect(s.get().patterns[1].has[t]).toBe(true);
    s.undo();
    expect(JSON.stringify(s.get().patterns[1])).toBe(before);
    s.scatterClip(0, 1, 7);
    expect(JSON.stringify(s.get().patterns[1])).toBe(before);
  });
});
