import { describe, expect, it } from 'vitest';
import { mulberry32, type GenHit } from '../src/lab/generate';
import { progressionOver, seededPart } from '../src/lab/seeds';
import type { Key } from '../src/model';

const key: Key = { root: 9, scale: 'minor' };
const over = (roots: (number | null)[], seed: number, mood = 'melancholy', k = key) => progressionOver(k, mood, roots, seed, mulberry32(seed));

describe('library progressions over a bass that is there', () => {
  it('every chord stands on the bass, whatever the seed, the mood and the key', () => {
    for (const k of [key, { root: 4, scale: 'major' }] as Key[]) for (const mood of ['nostalgic', 'anxious', 'obscure']) for (let seed = 1; seed <= 30; seed++) {
      // the bass moves by a sixth, by a fourth, and to a note no progression has a chord on
      for (const steps of [[0, 8], [0, 5, 10, 3], [0, 6]]) {
        const roots = steps.map((s) => (k.root + s) % 12);
        expect(over(roots, seed, mood, k)?.map((c) => c.root) ?? roots, `${k.scale} ${mood} ${steps}`).toEqual(roots);
      }
    }
  });

  it('a progression that moves as the bass does is found, from any of its bars', () => {
    // 'falling-home' (0:m7 10:add9 8:maj7 7:m7) from its second bar
    const found = Array.from({ length: 30 }, (_, i) => over([7, 5, 4, 9], i + 1)!.map((c) => (c.q ?? []).length));
    expect(found.some((q) => q.join() === '4,4,4,4')).toBe(true);
  });

  it('a silent bar takes what the progression has there; a pedal lets it move', () => {
    expect(over([9, null], 3)).toHaveLength(2);
    const pedal = Array.from({ length: 10 }, (_, i) => new Set(over([9, 9, 9, 9], i + 1)!.map((c) => c.root)).size);
    expect(Math.max(...pedal)).toBeGreaterThan(1);
  });

  it('chords are taken from the library when the scene has a bass, not when it has a melody', () => {
    const o = { key, mood: 'melancholy' as const, bars: 2, density: 0.6, seed: 5, style: 'auto' };
    const hits = seededPart('chords', o, { bassRoots: [9, 5], from: ['bass'] }) as GenHit[];
    expect(hits.length).toBeGreaterThan(0);
    const melody: GenHit[] = [{ step: 0, notes: [69], vel: 0.8, len: 8 }];
    expect(seededPart('chords', o, { bassRoots: [9, 5], melody, from: ['bass', 'lead'] })).toBeNull();
  });
});
