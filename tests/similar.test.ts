import { describe, expect, it } from 'vitest';
import { buildPart, hitsOf, type SceneContext } from '../src/lab/build';
import { likeness, signature, type Part } from '../src/lab/critic';
import type { DrumHits, GenHit } from '../src/lab/generate';
import { mulberry32 } from '../src/lab/generate';
import { nudgePart, pieceOf, rerollPiece, rowOf, similarTakes, splice } from '../src/lab/similar';
import type { Key } from '../src/model';

const key: Key = { root: 9, scale: 'minor' };
const n = (step: number, notes: number[], len = 1): GenHit => ({ step, notes, vel: 0.8, len });
const ctx: SceneContext = { kick: [0, 8], bassRoots: [9, 5], chords: [[57, 60, 64], [53, 57, 60]], from: ['beat', 'bass', 'chords'] };
const o = (seed: number) => ({ key, mood: 'nostalgic' as const, bars: 2, density: 0.6, seed, style: 'auto' });
const outside = (p: GenHit[], [a, b]: [number, number]) => p.filter((h) => h.step < a || h.step >= b).map((h) => `${h.step}:${h.notes.join()}`);

describe('similar takes', () => {
  it('a row of steps and back gives the same hits', () => {
    const hits = [n(0, [57], 4), n(6, [60]), n(12, [64], 2)];
    expect(hitsOf(rowOf(hits, 16))).toEqual(hits);
  });

  it('one or two small changes: close to the source, never the same', () => {
    const lead = buildPart('lead', o(4), ctx) as GenHit[];
    const takes = similarTakes({ role: 'lead', source: lead, o: o(11), ctx });
    expect(takes.length).toBeGreaterThan(2);
    for (const t of takes) {
      const l = likeness(t.part, lead);
      expect(l).toBeLessThan(1);
      expect(l).toBeGreaterThan(0.4);
    }
    // best first, and the same for the same seed
    for (let i = 1; i < takes.length; i++) expect(takes[i - 1].scored.score).toBeGreaterThanOrEqual(takes[i].scored.score);
    expect(similarTakes({ role: 'lead', source: lead, o: o(11), ctx }).map((t) => signature(t.part))).toEqual(takes.map((t) => signature(t.part)));
  });

  it('a drum set changes in one drum at a time', () => {
    const beat = buildPart('beat', o(2), ctx) as DrumHits;
    const rng = mulberry32(5);
    for (let i = 0; i < 20; i++) {
      const v = nudgePart(beat, 32, key, rng) as DrumHits;
      const changed = (['kick', 'snare', 'hat'] as const).filter((k) => signature({ kick: v[k], snare: [], hat: [] }).join() !== signature({ kick: beat[k], snare: [], hat: [] }).join());
      expect(changed.length).toBeLessThanOrEqual(1);
    }
  });

  it('limited to a piece, nothing outside it moves', () => {
    const bass = buildPart('bass', o(8), ctx) as GenHit[];
    const piece: [number, number] = [16, 24];
    const takes = similarTakes({ role: 'bass', source: bass, o: o(3), ctx, piece });
    expect(takes.length).toBeGreaterThan(0);
    for (const t of takes) expect(outside(t.part as GenHit[], piece)).toEqual(outside(bass, piece).map((x) => x));
  });
});

describe('a piece rolled again', () => {
  it('splice keeps the outside, takes the inside, and cuts notes at the edges', () => {
    const a = [n(0, [57], 4), n(6, [60], 6), n(20, [64])];
    const b = [n(8, [72], 12), n(10, [74]), n(2, [99])];
    expect(splice(a, b, [8, 16])).toEqual([n(0, [57], 4), n(6, [60], 2), n(8, [72], 8), n(10, [74]), n(20, [64])]);
  });

  it('new notes inside the piece, the rest as it was, best first', () => {
    const lead = buildPart('lead', o(21), ctx) as GenHit[];
    const piece: [number, number] = [24, 32];
    const takes = rerollPiece({ role: 'lead', source: lead, o: o(5), ctx, piece });
    expect(takes.length).toBeGreaterThan(2);
    for (const t of takes) {
      expect(outside(t.part as GenHit[], piece)).toEqual(outside(lead.map((h) => (h.step < 24 && h.step + h.len > 24 ? { ...h, len: 24 - h.step } : h)), piece));
      expect(likeness(t.part, lead)).toBeLessThan(1);
    }
    for (let i = 1; i < takes.length; i++) expect(takes[i - 1].scored.score).toBeGreaterThanOrEqual(takes[i].scored.score);
  });

  it('works on a drum set', () => {
    const beat = buildPart('beat', o(2), ctx) as DrumHits;
    const takes = rerollPiece({ role: 'beat', source: beat, o: o(9), ctx, piece: [28, 32] });
    expect(takes.length).toBeGreaterThan(0);
    for (const t of takes) {
      const d = t.part as DrumHits;
      for (const k of ['kick', 'snare', 'hat'] as const) expect(d[k].filter((h) => h.step < 28).map((h) => h.step)).toEqual(beat[k].filter((h) => h.step < 28).map((h) => h.step));
    }
  });

  it('a drag on the ruler picks whole beats inside the clip', () => {
    expect(pieceOf(5, 9, 32)).toEqual([4, 12]);
    expect(pieceOf(9, 5, 32)).toEqual([4, 12]);
    expect(pieceOf(30, 40, 32)).toEqual([28, 32]);
    expect(pieceOf(16, 16, 32)).toEqual([16, 20]);
  });

  it('the parts compared by likeness are the same shape', () => {
    const p: Part = [n(0, [60])];
    expect(likeness(p, p)).toBe(1);
  });
});
