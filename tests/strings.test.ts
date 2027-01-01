import { describe, expect, it } from 'vitest';
import { REELS, reelBy } from '../promo/strings/reels';
import { Score, type Reel } from '../promo/strings/score';

const played = new Score(reelBy('played'));
const str = (s: Score, id: string) => s.reel.strings.findIndex((x) => x.id === id);

describe('the reels of the puppet', () => {
  it.each(REELS.map((r) => [r.id, r] as const))('%s can be played, and every string has something to do', (_, r) => {
    const s = new Score(r);
    expect(s.seconds).toBeLessThanOrEqual(60);
    for (const list of s.of) expect(list.length).toBeGreaterThan(0);
  });
  it('a cut string and a string that is not in the scene are silent', () => {
    const cut = played.stages.find((s) => s.cut)!, k = str(played, cut.cut!);
    expect(played.of[k].filter((h) => h.t >= cut.from && h.t < cut.to)).toEqual([]);
    const legs = played.stages.find((s) => s.play?.length === 1)!;
    expect(new Set(played.hits.filter((h) => h.t >= legs.from && h.t < legs.to).map((h) => h.voice))).toEqual(new Set(['kick']));
  });
  it('a stop leaves the last beat empty', () => {
    const s = played.stages.find((x) => x.stop)!;
    expect(played.hits.filter((h) => h.t >= s.to - 4 * s.step && h.t < s.to)).toEqual([]);
  });
  it('a drum is late by what it says, and the swing moves the off steps only', () => {
    const r: Reel = { id: 'x', strings: [{ id: 'hats', label: 'HATS', limb: 'head', color: '#fff', voices: ['hat'] }], beat: { bpm: 120, mpc: 60, kit: '909x', rows: { hat: 'xx..............' }, late: { hat: 10 } }, scenes: [{ bars: 1, say: [] }] };
    expect(new Score(r).hits.map((h) => Math.round(h.t * 1000))).toEqual([10, 160]);
  });
  it('a limb is at its furthest on the hit', () => {
    const k = str(played, 'clap'), hit = played.of[k][0];
    expect(played.bump(k, hit.t, 0.17, 0.11)).toBeCloseTo(hit.vel, 5);
    expect(played.bump(k, hit.t - 0.08, 0.17, 0.11)).toBeLessThan(hit.vel);
  });
  it('an unknown string is an error', () => {
    const r = reelBy('played');
    expect(() => new Score({ ...r, scenes: [{ bars: 1, say: [], cut: 'nose' }] })).toThrow(/nose/);
  });
});
