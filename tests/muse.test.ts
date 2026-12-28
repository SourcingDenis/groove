import { describe, expect, it } from 'vitest';
import type { Key } from '../src/model';
import { inScale } from '../src/notes';
import { generateChords, generateMelody } from '../src/lab/generate';
import { BRANCHES, grow, hitsFromRow, rowFromHits, traits, type Distance, type Phrase } from '../src/lab/muse';
import { RANGE } from '../src/lab/phrase';
import { UK } from '../src/lang/uk';

const key: Key = { root: 9, scale: 'minor' };
const lead: Phrase = { kind: 'lead', bars: 2, hits: generateMelody({ key, bars: 2, style: 'motif', density: 0.6, seed: 7, range: RANGE.lead }) };
const chords: Phrase = { kind: 'chord', bars: 2, hits: generateChords({ key, bars: 2, style: 'pad', density: 0.6, seed: 3, range: RANGE.chord }) };
const o = { key, mood: 'nostalgic' as const, seed: 42 };
const ALL: Distance[] = ['near', 'different', 'far'];
const notes = (p: Phrase) => JSON.stringify([p.bars, p.hits.map((h) => [h.step, h.notes, h.len])]);

describe('muse', () => {
  it('gives several branches, each unlike the seed and each other, at every distance', () => {
    for (const p of [lead, chords]) for (const d of ALL) {
      const out = grow(p, d, o);
      expect(out.length, `${p.kind} ${d}`).toBeGreaterThanOrEqual(4);
      expect(out.length).toBeLessThanOrEqual(BRANCHES);
      expect(new Set([p, ...out].map(notes)).size, `${p.kind} ${d}`).toBe(out.length + 1);
    }
  });

  it('keeps every branch inside its clip and its instrument', () => {
    for (const p of [lead, chords]) for (const d of ALL) for (const b of grow(p, d, o)) {
      expect(b.kind).toBe(p.kind);
      for (const h of b.hits) {
        expect(h.step).toBeGreaterThanOrEqual(0);
        expect(h.step + h.len, b.move).toBeLessThanOrEqual(b.bars * 16);
        for (const n of h.notes) expect(n).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('is the same for the same seed and leaves the phrase alone', () => {
    const before = notes(lead);
    expect(grow(lead, 'far', o).map(notes)).toEqual(grow(lead, 'far', o).map(notes));
    expect(notes(lead)).toBe(before);
  });

  it('answers a phrase at twice the length, and not past eight bars', () => {
    const reply = grow(lead, 'different', o).find((b) => b.move === 'Question and answer')!;
    expect(reply.bars).toBe(4);
    expect(reply.hits[reply.hits.length - 1].notes[0] % 12).toBe(key.root);
    expect(grow({ ...lead, bars: 8 }, 'different', o).some((b) => b.move === 'Question and answer')).toBe(false);
  });

  it('moves in the key of the project', () => {
    for (const b of grow(lead, 'different', o).filter((x) => x.move === 'Higher up' || x.move === 'Busier')) {
      const added = b.hits.flatMap((h) => h.notes).filter((n) => !lead.hits.some((h) => h.notes.includes(n)));
      expect(added.every((n) => inScale(n, key)), b.move).toBe(true);
    }
  });

  it('has nothing to grow from an empty phrase', () => {
    expect(grow({ ...lead, hits: [] }, 'near', o)).toEqual([]);
  });

  it('round-trips a clip through steps', () => {
    expect(hitsFromRow(rowFromHits(lead.hits, 32), 32).map((h) => [h.step, h.notes, h.len])).toEqual(lead.hits.map((h) => [h.step, h.notes, h.len]));
  });

  it('names what changed', () => {
    const higher = { ...lead, hits: lead.hits.map((h) => ({ ...h, notes: h.notes.map((n) => n + 12) })) };
    expect(traits(lead, higher, key)).toContain('Higher');
  });

  it('has a Ukrainian name for every move', () => {
    for (const d of ALL) for (const b of grow(lead, d, o)) expect(UK[b.move], b.move).toBeTruthy();
  });
});
