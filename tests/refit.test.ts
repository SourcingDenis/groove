import { describe, expect, it } from 'vitest';
import { advance, buildChain, emptyChain, readChain, reroll, STYLE_IDS, styleOf, type Chain } from '../src/lab/chain';
import { kickStepsOf, type DrumHits, type GenHit } from '../src/lab/generate';
import { onKick, refit, WAYS } from '../src/lab/refit';

const upTo = (style: Chain['style'], n: number, seed = 40) => {
  let c = emptyChain(style);
  for (let i = 0; i < n; i++) c = advance(c, seed + i);
  return c;
};
const bassOf = (c: Chain) => c.parts.bass as GenHit[];
const kickOf = (c: Chain) => kickStepsOf((c.parts.beat as DrumHits).kick);
const downs = (b: GenHit[]) => b.filter((h) => h.step % 16 === 0).map((h) => `${h.step}:${h.notes.join('+')}`);
const pitches = (b: GenHit[], bar: number) => new Set(b.filter((h) => h.step >> 4 === bar).flatMap((h) => h.notes));

describe('a bass moved to another kick', () => {
  // a style with a bass line of its own: pagestyles.test.ts
  it.each(STYLE_IDS.filter((s) => !styleOf(s).lines))('%s: goes with every new beat, on its own notes', (style) => {
    let old = 0, now = 0, n = 0;
    for (const seed of [40, 340, 640]) {
      let c = upTo(style, 4, seed);
      const written = bassOf(c);
      for (let i = 0; i < 4; i++) {
        c = reroll(c, 'beat', 900 + i + seed);
        const bass = bassOf(c);
        expect(downs(bass)).toEqual(downs(written));
        for (let b = 0; b < c.bars; b++) for (const p of pitches(bass, b)) expect(pitches(written, b).has(p)).toBe(true);
        old += onKick(written, kickOf(c)); now += onKick(bass, kickOf(c)); n++;
      }
    }
    expect(now / n, style).toBeGreaterThan(0.5);
    expect(now, style).toBeGreaterThan(old);
  });

  it('leaves the other parts alone, and the project plays the moved bass', () => {
    const c = upTo('techno', 4);
    const d = reroll(c, 'beat', 7);
    expect(d.parts.chords).toEqual(c.parts.chords);
    expect(d.parts.lead).toEqual(c.parts.lead);
    const { project: p } = buildChain(d);
    const row = p.patterns[0].steps[p.tracks.findIndex((t) => t.kind === 'bass')];
    expect(row.slice(0, d.bars * 16).flatMap((s, i) => (s.on ? [i] : []))).toEqual(bassOf(d).map((h) => h.step));
  });

  it('moves the bass as it was written, not the last copy, until its own die is thrown', () => {
    const c = upTo('house', 2);
    let d = c;
    for (let i = 0; i < 5; i++) d = reroll(d, 'beat', 60 + i);
    expect(d.idea?.bass).toEqual(bassOf(c));
    expect(readChain(JSON.parse(JSON.stringify(d)))?.idea).toEqual(d.idea);
    const e = reroll(d, 'bass', 5);
    expect(e.idea).toBeUndefined();
    expect(reroll(e, 'beat', 6).idea?.bass).toEqual(bassOf(e));
  });

  it('a beat alone has no bass to move', () => {
    const d = reroll(upTo('house', 1), 'beat', 3);
    expect(d.parts.bass).toBeUndefined();
    expect(d.idea).toBeUndefined();
  });

  it('never overlaps notes, and slides only into the next one', () => {
    const bass: GenHit[] = [0, 3, 6, 10, 16, 19, 22, 26].map((step, i) => ({ step, notes: [36 + i], vel: 0.8, len: 3, slide: i % 2 === 0 }));
    for (const way of WAYS(11)) {
      const out = refit(bass, [0, 3, 6, 10], [0, 4, 8, 12], 2, way);
      out.forEach((h, i) => {
        const gap = (out[i + 1]?.step ?? 32) - h.step;
        expect(h.len).toBeGreaterThan(0);
        expect(h.len).toBeLessThanOrEqual(gap);
        if (h.slide) expect(h.len).toBe(gap);
      });
    }
  });
});
