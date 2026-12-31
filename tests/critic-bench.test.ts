import { describe, expect, it } from 'vitest';
import type { Role, SceneContext } from '../src/lab/build';
import { partFeatures, scorePart, type Part } from '../src/lab/critic';
import { contextOf, heldOut } from '../src/lab/corpus/bench';
import { BEAT_GROOVES, LINES } from '../src/lab/corpus/phrase';
import { spoilBeat, spoilLine, type Slip, type Spoil } from '../src/lab/corpus/spoil';
import { mulberry32 } from '../src/lab/generate';
import type { Key } from '../src/model';

/**
 * The critic's own exam: can it tell a phrase somebody wrote from the same phrase spoilt? Only phrases it was not taught
 * on (scripts/train-critic.mjs) are asked, and a tie counts as a wrong answer. Before the ear was added it got 46% of the
 * leads and 17% of the basses right. If a change here fails, the critic hears less: do not lower the numbers.
 */
const A: Key = { root: 9, scale: 'minor' };
const COPIES = 20;
const score = (role: Role, part: Part, ctx: SceneContext, key: Key, bars: number) =>
  scorePart({ role, ctx, key, mood: 'nostalgic', bars, density: 0.6 }, partFeatures(role, part, ctx, key, bars)).score;

function exam(role: 'lead' | 'bass' | 'beat', how: Spoil | Slip, only: (p: { site?: boolean }) => boolean = () => true): number {
  let right = 0, asked = 0;
  const ask = (part: Part, bad: (i: number) => Part, ctx: SceneContext, key: Key, bars: number) => {
    const real = score(role, part, ctx, key, bars);
    for (let i = 0; i < COPIES; i++) {
      const b = bad(i);
      if (JSON.stringify(b) === JSON.stringify(part)) continue;
      asked++;
      if (real > score(role, b, ctx, key, bars) + 1e-9) right++;
    }
  };
  if (role === 'beat') {
    for (const g of BEAT_GROOVES.filter((x) => heldOut(x.id) && only(x))) ask(g.drums, (i) => spoilBeat(g.drums, how as Spoil, mulberry32(i + 1), g.bars * 16), { from: [] }, A, g.bars);
  } else {
    for (const p of LINES.filter((x) => x.role === role && heldOut(x.id) && only(x))) ask(p.hits, (i) => spoilLine(p.hits, how, mulberry32(i + 1), p.bars * 16), contextOf(p), p.key, p.bars);
  }
  expect(asked).toBeGreaterThan(COPIES * 4);
  return right / asked;
}

describe('the critic tells a phrase from a spoilt copy of it', () => {
  const floor: [Parameters<typeof exam>[0], Spoil | Slip, number][] = [
    ['lead', 'shuffle', 0.8], ['lead', 'wander', 0.8], ['lead', 'monotone', 0.8], ['lead', 'late', 0.8],
    ['bass', 'shuffle', 0.65], ['bass', 'wander', 0.8], ['bass', 'late', 0.8],
    // one small slip in a line that is right. 'end' is not taught either; before `ear.tuned` a wrong last note got 72% and 58%
    ['lead', 'sour', 0.85], ['lead', 'end', 0.9], ['lead', 'swap', 0.75],
    ['bass', 'sour', 0.85], ['bass', 'end', 0.85], ['bass', 'swap', 0.7],
    ['beat', 'shuffle', 0.8], ['beat', 'wander', 0.9], ['beat', 'late', 0.8], ['beat', 'flat', 0.8],
  ];
  for (const [role, how, least] of floor) {
    it(`${role}: ${how}`, () => {
      const got = exam(role, how);
      if (process.env.BENCH) console.log(role, how, Math.round(got * 100) + '%', 'site only', Math.round(exam(role, how, (p) => !!p.site) * 100) + '%');
      expect(got).toBeGreaterThanOrEqual(least);
    });
  }
  it('hears loudness: a line played flat scores below the same line with a touch', () => {
    for (const role of ['lead', 'bass'] as const) expect(exam(role, 'flat')).toBe(1);
  });
});
