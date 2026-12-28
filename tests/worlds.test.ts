import { describe, expect, it } from 'vitest';
import type { Key } from '../src/model';
import { generateChords, generateMelody } from '../src/lab/generate';
import { hitsFromRow, type MuseKind, type Phrase } from '../src/lab/muse';
import { RANGE } from '../src/lab/phrase';
import { GENRES } from '../src/lab/starter';
import { foldTail, heardOnly, worldProject } from '../src/lab/worlds';

const key: Key = { root: 9, scale: 'minor' };
const o = { key, bars: 2, density: 0.6, seed: 5, style: 'motif' };
const lead: Phrase = { kind: 'lead', bars: 2, hits: generateMelody({ ...o, range: RANGE.lead }) };
const chord: Phrase = { kind: 'chord', bars: 2, hits: generateChords({ ...o, style: 'pad', range: RANGE.chord }) };

const sounding = (p: ReturnType<typeof worldProject>, kind: string) => p.tracks.flatMap((t, i) => (t.kind === kind && p.patterns[0].steps[i].some((s) => s.on) ? [i] : []));
const notes = (hits: Phrase['hits']) => hits.map((h) => [h.step, h.notes]);

describe('worlds', () => {
  it('keeps the notes and the key in every genre, and puts a beat and a backing under them', () => {
    for (const g of GENRES) for (const phrase of [lead, chord]) {
      const p = worldProject(g, phrase, key, 3);
      const own = p.tracks.findIndex((t) => t.kind === phrase.kind);
      expect(p.bpm).toBe(g.bpm);
      expect(p.key).toEqual(key);
      expect(p.patterns[0].length, 'a short phrase gets four bars').toBe(64);
      expect(notes(hitsFromRow(p.patterns[0].steps[own], 32)), g.id).toEqual(notes(phrase.hits));
      expect(sounding(p, 'kick').length, g.id).toBe(1);
      for (const k of ['bass', phrase.kind === 'chord' ? 'chord' : 'lead'] as MuseKind[]) expect(sounding(p, k).length, `${g.id} ${k}`).toBe(1);
    }
  });

  it('adds no second melody', () => {
    expect(sounding(worldProject(GENRES[0], chord, key, 3), 'lead')).toEqual([]);
    expect(sounding(worldProject(GENRES[0], lead, key, 3), 'bell')).toEqual([]);
  });

  it('is the same for the same seed', () => {
    const steps = (seed: number) => JSON.stringify(worldProject(GENRES[1], lead, key, seed).patterns[0].steps);
    expect(steps(3)).toBe(steps(3));
  });

  it('renders only the tracks that play', () => {
    const p = worldProject(GENRES[0], lead, key, 3);
    const lean = heardOnly(p);
    expect(lean.tracks.length).toBeLessThan(p.tracks.length);
    expect(lean.patterns[0].steps.every((row) => row.some((s) => s.on))).toBe(true);
    expect(p.tracks.length, 'the project that is opened keeps them all').toBeGreaterThan(lean.tracks.length);
  });

  it('folds what rings past the loop back over its start', () => {
    expect([...foldTail(new Float32Array([1, 2, 3, 4, 10, 20]), 4)]).toEqual([11, 22, 3, 4]);
  });
});
