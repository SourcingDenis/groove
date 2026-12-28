import { describe, expect, it } from 'vitest';
import { STYLES, ZONES, advise, atFaders, call, partsGrid, ranges, shares, zonePowers } from '../src/balance';
import { GENRES, starterProject } from '../src/lab/starter';
import { defaultProject } from '../src/model';

const SR = 44100;
const tone = (hz: number, amp = 0.5) => Float32Array.from({ length: SR }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));

describe('what the mix has too much and too little of', () => {
  it('puts a tone in its zone, at its power', () => {
    for (const [z, hz] of [45, 90, 300, 1000, 6000].entries()) {
      const p = zonePowers([tone(hz), tone(hz)], SR);
      expect(p[z]).toBeCloseTo(0.125, 2);
      expect(p.reduce((s, v) => s + v, 0) - p[z]).toBeLessThan(0.002);
    }
    expect(zonePowers([new Float32Array(SR)], SR)).toEqual([0, 0, 0, 0, 0]);
  });

  it('follows the faders, mutes and solos', () => {
    const p = defaultProject();
    p.tracks.forEach((t) => (t.vol = 0));
    const powers = p.tracks.map((_, i) => ZONES.map((_z, z) => (i < 2 && z === i ? 1 : 0)));
    expect(shares(atFaders(p, powers))[0]).toBeCloseTo(-3, 1);
    p.tracks[0].vol = -10;
    expect(shares(atFaders(p, powers))[0]).toBeCloseTo(-10.4, 1);
    p.tracks[1].muted = true;
    expect(shares(atFaders(p, powers))).toEqual([0, -Infinity, -Infinity, -Infinity, -Infinity]);
    p.tracks[0].solo = true;
    p.tracks[1].muted = false;
    expect(atFaders(p, powers)[1][1]).toBe(0);
  });

  it('has a usual range for every style the app starts from, and each passes its own', () => {
    expect(Object.keys(STYLES).sort()).toEqual(GENRES.map((g) => g.id).sort());
    for (const [id, own] of Object.entries(STYLES)) {
      own.forEach((v, z) => {
        expect(call(v, ranges(id)[z])).toBe('ok');
        expect(call(v, ranges('')[z])).toBe('ok');
      });
    }
    expect(call(-Infinity, ranges('')[4])).toBe('under');
  });

  it('turns down what fills a zone, turns up what belongs there, or asks for it', () => {
    const p = defaultProject();
    const at = (kind: string) => p.tracks.findIndex((t) => t.kind === kind);
    const mix = p.tracks.map(() => [0, 0, 0, 0, 0]);
    mix[at('kick')] = [4, 2, 0, 0, 0];
    mix[at('bass')] = [1, 6, 1, 0, 0];
    expect(advise(p, mix, 1, 'over')).toEqual({ do: 'lower', track: at('bass') });
    expect(advise(p, mix, 0, 'under')).toEqual({ do: 'raise', track: at('kick') });
    expect(advise(p, mix, 4, 'under')).toEqual({ do: 'add', kind: 'hat', track: at('hat') });
  });

  it('shows which scene lacks which part', () => {
    const p = starterProject(GENRES[0], 1);
    const g = partsGrid(p);
    expect(g.scenes).toEqual([0]);
    expect(g.rows.map((r) => [r.id, r.has[0]])).toEqual([['drums', true], ['bass', true], ['chords', true], ['melody', true]]);
    const bass = p.tracks.findIndex((t) => t.kind === 'bass');
    p.patterns[0].steps[bass].forEach((s) => (s.on = false));
    expect(partsGrid(p).rows.find((r) => r.id === 'bass')!.has).toEqual([false]);
  });
});
