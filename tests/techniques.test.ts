import { describe, expect, it } from 'vitest';
import { carryPhrase, LINES, BEAT_GROOVES, tonalKey } from '../src/lab/corpus/phrase';
import { develop, DISTANCES, judgeRow, kinship, type DevelopOptions, type Distance } from '../src/lab/develop';
import { mulberry32, type GenHit } from '../src/lab/generate';
import { hitsFromRow, rowFromHits } from '../src/lab/muse';
import { RANGE } from '../src/lab/phrase';
import { rankPart } from '../src/lab/critic';
import { applyTechnique, TECHNIQUES, type Voice } from '../src/lab/techniques';
import { UK } from '../src/lang/uk';
import { emptyStep, type Key, type TrackKind } from '../src/model';
import { inScale } from '../src/notes';
import { difference } from '../src/variation';

const key: Key = { root: 9, scale: 'minor' };
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const lead = LINES.find((p) => p.id === 'leap-and-fall')!.hits;
const bass = LINES.find((p) => p.id === 'root-and-lift')!.hits;
const chords: GenHit[] = [{ step: 0, notes: [57, 60, 64], vel: 0.8, len: 16 }, { step: 16, notes: [53, 57, 60], vel: 0.8, len: 16 }];
const beat = BEAT_GROOVES.find((g) => g.id === 'dust')!.drums;
const PARTS: Record<Voice, GenHit[]> = { line: lead, bass, chords, ...beat };
const KIND: Record<Voice, TrackKind> = { line: 'lead', bass: 'bass', chords: 'chord', kick: 'kick', snare: 'snare', hat: 'hat' };

describe('the phrase library', () => {
  it('reads every phrase: inside its bars, one voice, names that differ', () => {
    expect(new Set(LINES.map((p) => p.id)).size).toBe(LINES.length);
    for (const p of LINES) {
      p.hits.forEach((h, i) => expect(h.step + h.len, p.id).toBeLessThanOrEqual(p.hits[i + 1]?.step ?? p.bars * 16));
      expect(p.roots.length, p.id).toBe(p.bars);
      expect(p.roots.every((r) => r === null || Number.isInteger(r)), p.id).toBe(true);
    }
  });

  it('carries a phrase into any key and range, and its shape survives', () => {
    for (const p of LINES.filter((x) => !x.site)) for (const to of [{ root: 2, scale: 'major' }, { root: 6, scale: 'minor' }, { root: 0, scale: 'chromatic' }, { root: 4, scale: 'pentaMinor' }] as Key[]) {
      const range = RANGE[p.role];
      const out = carryPhrase(p, to, null, range);
      expect(out.map((h) => h.step)).toEqual(p.hits.map((h) => h.step));
      for (const h of out) for (const n of h.notes) { expect(n).toBeGreaterThanOrEqual(range[0]); expect(n).toBeLessThanOrEqual(range[1]); }
      // a note outside the scale it was written in (a leading tone) may stay outside
      const strange = p.hits.filter((h) => h.notes.some((n) => !inScale(n, p.key))).length;
      expect(out.filter((h) => h.notes.some((n) => !inScale(n, tonalKey(to)))).length, `${p.id} ${to.scale}`).toBeLessThanOrEqual(strange);
    }
  });

  it('lands the notes that hold a line up on the chords it is given', () => {
    const over = [{ root: 2, pcs: [2, 5, 9] }, { root: 7, pcs: [7, 11, 2] }];
    for (const p of LINES.filter((x) => x.role === 'bass' && !x.site)) {
      const down = carryPhrase(p, key, over, RANGE.bass).filter((h) => h.step % 16 === 0);
      for (const h of down) expect(over[h.step / 16].pcs, p.id).toContain(h.notes[0] % 12);
    }
  });
});

describe('techniques', () => {
  it('each one works somewhere, keeps to the clip and the key, and never touches the part it is given', () => {
    for (const t of TECHNIQUES) {
      let worked = 0;
      for (const v of t.for) for (let seed = 1; seed <= 20; seed++) {
        const before = JSON.stringify(PARTS[v]);
        const out = applyTechnique(t, v, PARTS[v], { key, total: 32, rng: mulberry32(seed), chords: null });
        expect(JSON.stringify(PARTS[v]), t.id).toBe(before);
        if (!out) continue;
        if (JSON.stringify(out) !== before) worked++;
        out.forEach((h, i) => {
          expect(h.step + h.len, t.id).toBeLessThanOrEqual(out[i + 1]?.step ?? 32);
          for (const n of h.notes) expect(inScale(n, key), t.id).toBe(true);
        });
        expect(applyTechnique(t, v, PARTS[v], { key, total: 32, rng: mulberry32(seed), chords: null }), t.id).toEqual(out);
      }
      expect(worked, t.id).toBeGreaterThan(0);
    }
  });

  it('has its text in both languages', () => {
    for (const s of [...TECHNIQUES.map((t) => t.label), ...DISTANCES.map((d) => d.label), 'one small change', 'the same notes, a new part']) expect(UK[s], s).toBeTruthy();
  });
});

describe('develop', () => {
  const o = (v: Voice, distance: Distance, seed = 1): DevelopOptions => ({
    row: rowFromHits(PARTS[v], 32), n: 32, kind: KIND[v], key, ctx: { from: [] }, distance, count: 4, seed, ...(v in beat ? { beat: { ...beat, [v]: [] } } : {}),
  });
  const ALL = Object.keys(PARTS) as Voice[];

  it('writes as many as asked for, none the same as the clip or another, the same for the same seed', () => {
    for (const v of ALL) for (const { id } of DISTANCES) {
      const x = o(v, id);
      const out = develop(x);
      expect(out.length).toBe(4);
      expect(new Set([x.row, ...out.map((d) => d.row)].map((r) => JSON.stringify(r))).size, `${v} ${id}`).toBe(5);
      expect(out.every((d) => d.moves.length > 0)).toBe(true);
      expect(develop(x)).toEqual(out);
    }
  });

  it('keeps the idea when it develops it, and stays nearest with a detail', () => {
    for (const v of ['line', 'bass'] as const) {
      const far = (d: Distance) => median([1, 2, 3, 4, 5].flatMap((seed) => develop(o(v, d, seed)).map((x) => difference(o(v, d).row, x.row, 32, true))));
      for (const seed of [1, 2, 3]) for (const x of develop(o(v, 'develop', seed))) expect(kinship(PARTS[v], hitsFromRow(x.row, 32)), x.moves.join()).toBeGreaterThanOrEqual(0.35);
      expect(far('near')).toBeLessThan(far('develop'));
      expect(far('develop')).toBeLessThan(far('contrast'));
    }
  }, 30_000); // thirty-odd rounds of the generator: over the default 5 s on a CI runner

  it('what it makes of a good clip is nearly as good: the median within 0.1 of the source', () => {
    for (const [role, v] of [['lead', 'line'], ['bass', 'bass'], ['chords', 'chords']] as const) {
      const from: number[] = [], to: number[] = [];
      for (let seed = 1; seed <= 6; seed++) {
        const part = rankPart(role, { key, mood: 'nostalgic', bars: 2, density: 0.6, seed: seed * 313, style: 'auto' }, { from: [] }, null, 60, 1)[0].part as GenHit[];
        const x = { ...o(v, 'develop', seed), row: rowFromHits(part, 32) };
        const judge = judgeRow(x);
        from.push(judge(x.row));
        to.push(...develop(x).map((d) => judge(d.row)));
      }
      expect(median(to), role).toBeGreaterThan(median(from) - 0.1);
    }
  });

  it('keeps what a step carried, leaves steps past the clip alone, and copes with tiny clips', () => {
    const x = o('line', 'near');
    x.row = [...x.row, ...Array.from({ length: 16 }, emptyStep)];
    x.row[40] = { ...emptyStep(), on: true, notes: [71] };
    x.row[0].locks = { tone: 0.3 };
    for (const d of develop(x)) {
      expect(d.row[40]).toEqual(x.row[40]);
      if (d.row[0].on) expect(d.row[0].locks).toEqual({ tone: 0.3 });
    }
    for (const n of [1, 3, 12]) for (const kind of ['kick', 'lead', 'sampler'] as TrackKind[]) for (const { id } of DISTANCES) {
      const row = Array.from({ length: 16 }, emptyStep);
      row[0] = { ...emptyStep(), on: true, notes: kind === 'kick' ? [] : [60] };
      const out = develop({ row, n, kind, key, ctx: { from: [] }, distance: id, count: 3, seed: 2 });
      expect(out.length).toBe(3);
      for (const d of out) expect(d.row.slice(0, n).some((s) => s.on)).toBe(true);
    }
  });
});
