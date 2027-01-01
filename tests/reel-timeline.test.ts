import { describe, expect, it } from 'vitest';
import { build, HOUSE, PARTS } from '../promo/looks/beat';
import { Score, type Reel } from '../promo/looks/score';
import { card, steps } from '../promo/looks/type';

const reel: Reel = { id: 'house', parts: PARTS, beat: HOUSE, scenes: build(Array.from({ length: 7 }, (_, i) => [`${i}`])) };
const score = new Score(reel), within = (from: number, to: number) => score.hits.filter((h) => h.t >= from - 1e-6 && h.t < to - 1e-6);

describe('the timeline of a reel', () => {
  it('lets the drums in one at a time, and everything plays at both ends', () => {
    expect(score.stages.map((s) => new Set(within(s.from, s.to).map((h) => h.voice)).size)).toEqual([5, 1, 2, 3, 4, 5, 5]);
    expect(score.seconds).toBeCloseTo((8 * 4 * 60) / 124, 6);
  });
  it('writes out the steps that are played', () => {
    expect(steps(score, 'kick')).toEqual([1, 5, 9, 13]);
    expect(steps(score, 'bass')).toEqual([3, 4, 7, 11, 12, 15]);
    const s = score.stages[0], hats = within(s.from, s.to).filter((h) => h.voice === 'hat').map((h) => Math.floor(h.t / s.step + 1e-6) + 1);
    expect(steps(score, 'hat')).toEqual(hats);
  });
  it('has every hit on the card, in big numbers clear of what the app lays over a reel', () => {
    const full: Reel = { id: 'full', parts: ['kick', 'snare', 'clap', 'hat', 'open', 'rim', 'bass'].map((id) => ({ id, voices: [id as 'kick'] })), beat: { ...HOUSE, rows: { ...HOUSE.rows, snare: '....x..x.x..x..x', hat: 'xxxxxxxxxxxxxxxx', rim: 'x..x..x...x.x..x' } }, scenes: [{ bars: 1, card: true }] };
    for (const [x, least] of [[score, 80], [new Score(full), 50]] as const) {
      const c = card(x);
      expect(c.rows.map((r) => r.at.map((q) => q.n))).toEqual(x.reel.parts.map((p) => steps(x, p.id)));
      expect(c.size).toBeGreaterThan(least);
      const all = c.rows.flatMap((r) => r.at);
      expect(Math.max(...all.map((q) => q.x)) + c.size * 0.6).toBeLessThan(960);
      expect(Math.max(...all.map((q) => q.y)) + c.size * 0.6).toBeLessThan(1510);
      for (let i = 1; i < c.rows.length; i++) expect(c.rows[i].y - c.rows[i - 1].at.at(-1)!.y).toBeGreaterThan(c.size);
    }
  });
  it('no two jumps of the bass in a row are alike, as the crown says', () => {
    const at = steps(score, 'bass'), gaps = at.map((n, i) => (at[i + 1] ?? at[0] + 16) - n);
    gaps.forEach((n, i) => expect(n).not.toBe(gaps[(i + 1) % gaps.length]));
  });
  it('a stop leaves the last beat empty', () => {
    const s = new Score({ ...reel, scenes: [{ bars: 1, stop: true }] });
    expect(s.hits.length).toBeGreaterThan(0);
    expect(s.hits.filter((h) => h.t >= 12 * s.stages[0].step)).toEqual([]);
  });
  it('a drum is late by what it says, and the swing moves the off steps only', () => {
    const r: Reel = { id: 'x', parts: [{ id: 'hat', voices: ['hat'] }], beat: { bpm: 120, mpc: 60, kit: '909x', rows: { hat: 'xx..............' }, late: { hat: 10 } }, scenes: [{ bars: 1 }] };
    expect(new Score(r).hits.map((h) => Math.round(h.t * 1000))).toEqual([10, 160]);
  });
  it('an unknown part is an error', () => {
    expect(() => new Score({ ...reel, scenes: [{ bars: 1, of: 'nose' }] })).toThrow(/nose/);
  });
});
