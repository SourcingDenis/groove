import { describe, expect, it } from 'vitest';
import { generateChords, generateDialogue, generateDrums, generateMelody, generateBass, moodPalette, MOODS, type GenHit, type MoodId } from '../src/lab/generate';
import { RANGE } from '../src/lab/phrase';
import { varyPart, type VaryKind } from '../src/lab/vary';
import type { Key } from '../src/model';

const Am: Key = { root: 9, scale: 'minor' };
const moods = MOODS.map((m) => m.id as MoodId);
const hows: VaryKind[] = ['similar', 'complicate', 'simplify'];
const pc = (n: number) => ((n % 12) + 12) % 12;
const seeds = [1, 2, 3, 4, 5, 6];
const o = (mood: string, seed: number) => ({ key: Am, bars: 2, mood, density: 0.7, seed });

function sane(out: GenHit[], bars: number, mono: boolean) {
  const steps = out.map((h) => h.step);
  expect(new Set(steps).size).toBe(steps.length);
  expect([...steps].sort((a, b) => a - b)).toEqual(steps);
  out.forEach((h, i) => {
    expect(h.step).toBeGreaterThanOrEqual(0);
    expect(h.step + h.len).toBeLessThanOrEqual(bars * 16);
    expect(h.len).toBeGreaterThanOrEqual(1);
    expect(h.vel).toBeGreaterThanOrEqual(0.1);
    expect(h.vel).toBeLessThanOrEqual(1);
    if (mono && out[i + 1]) expect(h.step + h.len).toBeLessThanOrEqual(out[i + 1].step);
  });
}

describe('variations of a line', () => {
  for (const [kind, make, range] of [
    ['melody', (m: string, s: number) => generateMelody({ ...o(m, s), style: 'auto' }), RANGE.lead],
    ['bass', (m: string, s: number) => generateBass({ ...o(m, s), style: 'auto' }), RANGE.bass],
    ['chords', (m: string, s: number) => generateChords({ ...o(m, s), style: 'auto' }), RANGE.chord],
  ] as const) {
    it(`${kind}: stays in the palette, the range and the phrase, and is deterministic`, () => {
      for (const mood of moods) for (const seed of seeds) for (const how of hows) {
        const src = make(mood, seed);
        const vo = { key: Am, mood, bars: 2, seed: seed * 7, range: [...range] as [number, number] };
        const out = varyPart(kind, src, how, vo);
        expect(varyPart(kind, src, how, vo)).toEqual(out);
        sane(out, 2, kind !== 'chords');
        const palette = moodPalette(mood, Am);
        for (const h of out) for (const n of h.notes) {
          expect(palette, `${mood} ${how} ${n}`).toContain(pc(n));
          expect(n).toBeGreaterThanOrEqual(range[0]);
          expect(n).toBeLessThanOrEqual(range[1]);
        }
      }
    });
  }

  it('does not change the line it is given', () => {
    const src = generateMelody({ ...o('anxious', 3), style: 'auto' });
    const before = JSON.stringify(src);
    for (const how of hows) varyPart('melody', src, how, { key: Am, mood: 'anxious', bars: 2, seed: 9, range: RANGE.lead });
    expect(JSON.stringify(src)).toBe(before);
  });

  it('melody: complicate adds notes, simplify removes some and keeps the first and the last, similar keeps the count', () => {
    let more = 0, fewer = 0, changed = 0;
    for (const mood of moods) for (const seed of seeds) {
      const src = generateMelody({ ...o(mood, seed), style: 'motif', density: 0.8 });
      const vo = { key: Am, mood, bars: 2, seed, range: RANGE.lead };
      const c = varyPart('melody', src, 'complicate', vo);
      const s = varyPart('melody', src, 'simplify', vo);
      const sim = varyPart('melody', src, 'similar', vo);
      expect(c.length).toBeGreaterThanOrEqual(src.length);
      expect(s.length).toBeLessThanOrEqual(src.length);
      expect(s[0].step).toBe(src[0].step);
      expect(s[s.length - 1].step).toBe(src[src.length - 1].step);
      expect(sim.length).toBe(src.length);
      if (c.length > src.length) more++;
      if (s.length < src.length) fewer++;
      if (JSON.stringify(sim) !== JSON.stringify(src)) changed++;
    }
    expect(more).toBeGreaterThan(10);
    expect(fewer).toBeGreaterThan(10);
    expect(changed).toBeGreaterThan(15);
  });

  it('chords: similar keeps the pitch classes, simplify keeps every change of chord', () => {
    for (const mood of moods) for (const seed of seeds) {
      const src = generateChords({ ...o(mood, seed), style: 'pulse' });
      const vo = { key: Am, mood, bars: 2, seed, range: RANGE.chord };
      const sim = varyPart('chords', src, 'similar', vo);
      expect(sim.map((h) => [...new Set(h.notes.map(pc))].sort().join())).toEqual(src.map((h) => [...new Set(h.notes.map(pc))].sort().join()));
      const simple = varyPart('chords', src, 'simplify', vo);
      const changes = src.filter((h, i) => !i || h.notes.join() !== src[i - 1].notes.join()).length;
      expect(simple.length).toBeGreaterThanOrEqual(changes);
      expect(varyPart('chords', src, 'complicate', vo).length).toBeGreaterThanOrEqual(src.length);
    }
  });

  it('drums: the backbone stays when simplified, and complicating adds hits', () => {
    let more = 0;
    for (const mood of moods) for (const seed of seeds) {
      const d = generateDrums({ bars: 2, style: 'auto', density: 0.7, seed, mood });
      for (const role of ['kick', 'snare', 'hat'] as const) {
        const vo = { key: Am, mood, bars: 2, seed, range: RANGE.lead, role };
        const c = varyPart('drums', d[role], 'complicate', vo);
        const s = varyPart('drums', d[role], 'simplify', vo);
        sane(c, 2, true);
        sane(s, 2, true);
        expect(c.length).toBeGreaterThanOrEqual(d[role].length);
        expect(s.length).toBeLessThanOrEqual(d[role].length);
        expect(s.length).toBeGreaterThan(0);
        if (c.length > d[role].length) more++;
        if (role === 'kick') expect(s.some((h) => h.step === 0) || !d.kick.some((h) => h.step === 0)).toBe(true);
        sane(varyPart('drums', d[role], 'similar', vo), 2, true);
      }
    }
    expect(more).toBeGreaterThan(20);
  });

  it('a dialogue stays a dialogue: each voice keeps to its own half', () => {
    for (const how of ['similar', 'complicate', 'simplify'] as VaryKind[]) for (const seed of seeds) {
      const d = generateDialogue({ ...o('nostalgic', seed), bars: 2 }, { call: RANGE.lead, response: RANGE.bell });
      const call = varyPart('melody', d.call, how, { key: Am, mood: 'nostalgic', bars: 2, seed, range: RANGE.lead });
      const resp = varyPart('melody', d.response, how, { key: Am, mood: 'nostalgic', bars: 2, seed, range: RANGE.bell });
      for (const h of call) expect(Math.floor(h.step / 16) % 2, `${how} call`).toBe(0);
      for (const h of resp) expect(Math.floor(h.step / 16) % 2, `${how} response`).toBe(1);
    }
  });
});
