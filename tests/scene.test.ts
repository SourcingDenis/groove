import { describe, expect, it } from 'vitest';
import { emptyTaste, FEATURES, loadTastes, partFeatures } from '../src/lab/critic';
import { chordsFromHits, kickStepsOf, type DrumHits, type GenHit } from '../src/lab/generate';
import { pickScene, type SceneOptions } from '../src/lab/scene';
import type { Role } from '../src/lab/build';

const key = { root: 9, scale: 'minor' } as const;
const o: SceneOptions = { key, mood: 'melancholy', bars: 4, density: 0.6, seed: 11, styles: { beat: 'electro', bass: 'auto', chords: 'auto', lead: 'auto', bells: 'auto' } };
const all: Role[] = ['beat', 'bass', 'chords', 'lead'];

describe('a scene picked by the critic', () => {
  it('writes every part asked for, the same for the same seed', () => {
    const a = pickScene(o, all);
    expect(Object.keys(a.parts).sort()).toEqual([...all].sort());
    expect(a.picks.map((p) => p.role)).toEqual(all);
    expect(pickScene(o, all)).toEqual(a);
  });

  it('keeps a locked line and does not judge it again', () => {
    const first = pickScene(o, all);
    const next = pickScene({ ...o, seed: 500 }, all, { chords: first.parts.chords });
    expect(next.parts.chords).toBe(first.parts.chords);
    expect(next.picks.map((p) => p.role)).toEqual(['beat', 'bass', 'lead']);
  });

  it('puts the lead above the chords more often than a take not looked at', () => {
    let picked = 0, blind = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const share = (count: number) => {
        const { parts } = pickScene({ ...o, seed }, all, {}, undefined, count);
        const chords = chordsFromHits(parts.chords as GenHit[], 4);
        return partFeatures('lead', parts.lead!, { from: [], chords }, key, 4).register;
      };
      picked += share(120);
      blind += share(1);
    }
    expect(picked).toBeGreaterThan(blind);
  });

  it('follows the kick of the clip when it writes no drums', () => {
    const beat = pickScene(o, ['beat']).parts.beat as DrumHits;
    const r = pickScene({ ...o, kickSteps: kickStepsOf(beat.kick) }, ['bass']);
    expect(r.parts.beat).toBeUndefined();
    expect((r.parts.bass as GenHit[]).length).toBeGreaterThan(0);
  });

  it('keeps a taste learnt before the register was measured', () => {
    const old = emptyTaste('lead');
    const dim = FEATURES.lead.length - 1;
    const saved = { lead: { ...old, n: 3, w: Array(dim).fill(0.5), ex: [{ x: Array(dim).fill(0.2), y: 1, k: 1 }] } };
    const t = loadTastes({ getItem: () => JSON.stringify(saved) }).lead;
    expect(t.n).toBe(3);
    expect(t.w).toEqual([...Array(dim).fill(0.5), 0]);
    expect(t.ex[0].x[dim]).toBe(0.5);
  });
});
