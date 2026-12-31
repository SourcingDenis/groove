import { describe, expect, it } from 'vitest';
import { advance, buildChain, emptyChain, readChain, reroll, STYLE_IDS, type Chain } from '../src/lab/chain';
import { roleTracks } from '../src/lab/guide';
import { BACKS, HATS, lookAt, LOOKS, playLook, voices, type Kit } from '../src/lab/looks';
import { kitParts } from '../src/tracks';

const rolls = (style: string, n: number): Chain[] => {
  const out = [advance(emptyChain(style), 11)];
  while (out.length < n) out.push(reroll(out.at(-1)!, 'beat', 1000 + out.length * 917));
  return out;
};
/** what is heard of some drums: "drum:step" */
const heard = (k: Kit, parts: (keyof Kit)[]) => new Set(parts.flatMap((p) => k[p].filter((h) => h.vel > 0.5).map((h) => `${p}:${h.step}`)));
const shared = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x)).length / Math.max(1, new Set([...a, ...b]).size);

describe('the die of the beat', () => {
  it('goes round from the snare to snare and clap to the clap alone', () => {
    for (const style of STYLE_IDS) {
      const got = rolls(style, 6).map((c) => [c.kit!.snare.some((h) => h.vel > 0.75), c.kit!.clap.some((h) => h.vel > 0.75)]);
      expect(got, style).toEqual([[true, false], [true, true], [false, true], [true, false], [true, true], [false, true]]);
    }
  });

  it('every throw has other hats and another kick', () => {
    for (const style of STYLE_IDS) {
      const all = rolls(style, 15);
      all.slice(1).forEach((c, i) => {
        const was = all[i];
        expect(shared(heard(was.kit!, ['closed', 'open', 'tom']), heard(c.kit!, ['closed', 'open', 'tom'])), `${style} hats ${i}`).toBeLessThan(0.55);
        expect(lookAt(style, c.turn!).kick, `${style} kick ${i}`).not.toBe(lookAt(style, was.turn!).kick);
        expect(shared(heard(was.kit!, ['kick', 'closed', 'open', 'snare', 'clap', 'tom']), heard(c.kit!, ['kick', 'closed', 'open', 'snare', 'clap', 'tom'])), `${style} all ${i}`).toBeLessThan(0.6);
      });
    }
  });

  it('one of them is an open hat on every off-beat', () => {
    for (const style of STYLE_IDS) {
      const c = rolls(style, 7).find((x) => lookAt(style, x.turn!).hats === 'open')!;
      const steps = new Set(c.kit!.open.map((h) => h.step));
      for (let b = 0; b < 7; b++) for (const s of [2, 6, 10, 14]) expect(steps.has(b * 16 + s), `${style} ${b}:${s}`).toBe(true);
      expect(c.kit!.closed).toEqual([]);
    }
  });

  it('is written to the drums it says', () => {
    const c = rolls('house', 3)[2];
    const p = buildChain(c).project;
    const at = kitParts(p.tracks);
    for (const k of Object.keys(c.kit!) as (keyof Kit)[]) {
      expect(p.patterns[0].steps[at[k]!].flatMap((s, i) => (s.on ? [i] : [])), k).toEqual(c.kit![k].map((h) => h.step));
    }
  });

  it('the patterns are bars, and every look leaves the kick on the first beat', () => {
    for (const [id, s] of Object.entries(LOOKS)) {
      for (const bar of [...s.kicks, ...s.back]) expect(bar, id).toMatch(/^[Xx.rt-]{16}$/);
      for (const k of s.kicks) expect(k[0]).toBe('X');
      for (const h of s.hats) expect(HATS[h], h).toBeDefined();
      expect(new Set(s.hats).size).toBe(s.hats.length);
      // rounds of lengths with nothing in common: the same beat is far away
      expect(s.hats.length % BACKS.length && s.hats.length % s.kicks.length).toBeTruthy();
    }
    for (const h of Object.values(HATS)) for (const bar of [h.closed, h.open, h.tom, h.odd?.closed, h.odd?.open, h.odd?.tom]) if (bar) expect(bar).toMatch(/^[Xx.rt-]{16}$/);
  });

  it('a phrase of eight turns at its end and has more under the second half', () => {
    const k = playLook(lookAt('house', 0), 8, 5);
    const bar = (b: number) => JSON.stringify(Object.values(k).map((l) => l.filter((h) => h.step >> 4 === b).map((h) => h.step % 16)));
    expect(bar(7)).not.toBe(bar(5));
    const n = (from: number, to: number) => Object.values(k).flat().filter((h) => h.step >> 4 >= from && h.step >> 4 < to).length;
    expect(n(4, 7)).toBeGreaterThan(n(0, 3));
    expect(voices(k).snare.length).toBeGreaterThan(0);
  });
});

describe('the make page writes eight bars', () => {
  it('in every part, and they are a phrase and not two bars going round', () => {
    for (const style of STYLE_IDS) {
      let c = emptyChain(style);
      for (let i = 0; i < 5; i++) c = advance(c, 100 + i);
      const p = buildChain(c).project;
      for (const role of ['beat', 'bass', 'chords', 'lead'] as const) {
        const rows = roleTracks(p, role).filter((t) => p.patterns[0].has[t]).map((t) => p.patterns[0].steps[t]);
        for (const t of roleTracks(p, role)) if (p.patterns[0].has[t]) expect(p.patterns[0].trackLen[t], `${style} ${role}`).toBe(128);
        const two = [0, 1, 2, 3].map((q) => JSON.stringify(rows.map((r) => r.slice(q * 32, q * 32 + 32).map((s) => (s.on ? s.notes.join('+') || 'x' : '.')))));
        expect(new Set(two).size, `${style} ${role}`).toBeGreaterThan(1);
      }
      for (const v of c.variants) expect(v.row.length).toBeGreaterThanOrEqual(128);
    }
  });

  it('a track kept from the two-bar page goes on, repeated', () => {
    let c = emptyChain('house', 2);
    for (let i = 0; i < 5; i++) c = advance(c, 100 + i);
    const { bars: _, kit: __, turn: ___, ...old } = JSON.parse(JSON.stringify(c)) as Chain;
    const now = readChain(old)!;
    expect(now.bars).toBe(8);
    const p = buildChain(now).project;
    for (const role of ['bass', 'lead'] as const) {
      const row = p.patterns[0].steps[roleTracks(p, role)[0]];
      const on = (q: number) => row.slice(q * 32, q * 32 + 32).map((s) => (s.on ? s.notes.join('+') : '.')).join(' ');
      expect(on(3)).toBe(on(0));
    }
    expect(buildChain(reroll(now, 'beat', 5)).project.patterns[0].trackLen[0]).toBe(128);
  });
});
