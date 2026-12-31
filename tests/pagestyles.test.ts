import { describe, expect, it } from 'vitest';
import { layLine } from '../src/lab/bassline';
import { advance, buildChain, freshChain, readChain, reroll, styleOf, type Chain } from '../src/lab/chain';
import type { GenHit } from '../src/lab/generate';
import { LOOKS } from '../src/lab/looks';
import { castOf, drawStyle, PAGE_STYLES } from '../src/lab/pagestyles';
import { UK } from '../src/lang/uk';

const upTo = (style: string, n: number, seed: number) => {
  let c: Chain = freshChain(style, seed);
  for (let i = 0; i < n; i++) c = advance(c, seed + i);
  return c;
};

describe('the styles of the make page', () => {
  it('has the ones people ask for, each with beats and a Ukrainian name', () => {
    const ids = PAGE_STYLES.map((s) => s.id);
    for (const id of ['progtrance', 'trancetechno', 'downtempo', 'idm']) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of PAGE_STYLES) {
      expect(LOOKS[s.id], s.id).toBeDefined();
      expect(UK[s.label], s.label).toBeTruthy();
      expect(s.sounds.length).toBeGreaterThan(1);
    }
  });

  it('a new track is in none of the styles just heard, and all of them come', () => {
    let seen: string[] = [];
    for (let i = 0; i < 200; i++) {
      const id = drawStyle(seen, 1000 + i * 37);
      expect(seen.slice(0, 5)).not.toContain(id);
      seen = [id, ...seen];
    }
    expect(new Set(seen).size).toBe(PAGE_STYLES.length);
  });

  it('two tracks of one style differ in tempo, key and sounds, inside what the style allows', () => {
    for (const s of PAGE_STYLES) {
      const all = Array.from({ length: 60 }, (_, i) => castOf(s, i * 101));
      for (const c of all) {
        expect(c.bpm >= s.tempo[0] && c.bpm <= s.tempo[1], s.id).toBe(true);
        expect(s.sounds[c.sounds]).toBeDefined();
      }
      expect(new Set(all.map((c) => c.root)).size, s.id).toBeGreaterThan(8);
      expect(new Set(all.map((c) => c.sounds)).size).toBe(s.sounds.length);
      expect(new Set(all.map((c) => c.bpm)).size).toBeGreaterThan(3);
    }
  });

  it('the cast is what the project plays, and it stays with the track', () => {
    const c = upTo('idm', 3, 77);
    const { project: p } = buildChain(c);
    expect([p.bpm, p.key.root]).toEqual([c.cast!.bpm, c.cast!.root]);
    const set = styleOf('idm').sounds[c.cast!.sounds];
    expect(p.tracks.find((t) => t.kind === 'bass')!.preset).toBe(set.bass);
    expect(buildChain(reroll(c, 'beat', 5)).project.bpm).toBe(p.bpm);
    expect(readChain(JSON.parse(JSON.stringify(c)))!.cast).toEqual(c.cast);
    expect(readChain({ ...c, cast: { bpm: 'fast' } })).toBeNull();
  });

  it('the bass of trance goes between the kicks, after every throw of the beat and of the bass', () => {
    for (const style of ['progtrance', 'trancetechno']) {
      let c = upTo(style, 3, 9);
      for (let i = 0; i < 6; i++) {
        c = reroll(c, i % 2 ? 'bass' : 'beat', 300 + i * 13);
        const bass = c.parts.bass as GenHit[];
        expect(bass.length).toBeGreaterThan(c.bars * 3);
        expect(bass.some((h) => h.step % 4 === 0 && h.step % 16 < 12), `${style} ${i}`).toBe(false);
      }
    }
  });

  it('a line keeps the first note of every bar', () => {
    const bass: GenHit[] = [{ step: 0, notes: [33], vel: 0.8, len: 4 }, { step: 14, notes: [35], vel: 0.8, len: 2 }, { step: 16, notes: [40], vel: 0.8, len: 4 }];
    const out = layLine(bass, '..X...X...X...X.', 3);
    expect(out.map((h) => h.notes[0])).toEqual([33, 33, 33, 33, 40, 40, 40, 40, 40, 40, 40, 40]);
    expect(out.map((h) => h.step % 4)).toEqual(new Array(12).fill(2));
    expect(layLine([], 'X...............', 2)).toEqual([]);
  });
});
