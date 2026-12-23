import { describe, expect, it } from 'vitest';
import { emptyStep, hit, isMelodic, type Key, type Step, type TrackKind } from '../src/model';
import { mulberry32 } from '../src/lab/generate';
import { inScale } from '../src/notes';
import { contrasts, difference, generations, kickBass, linearDrums, mutate, MUTATIONS, splitLine, transform, TRANSFORMS, type MutationKind } from '../src/variation';

const C_MINOR: Key = { root: 48, scale: 'minor' };
const melody = (notes: [number, number, number?][], n = 16): Step[] => {
  const r: Step[] = Array.from({ length: n }, emptyStep);
  for (const [i, m, len] of notes) r[i] = { ...hit([m]), len };
  return r;
};
const drums = (on: number[], n = 16): Step[] => Array.from({ length: n }, (_, i) => (on.includes(i) ? hit([36]) : emptyStep()));
const ons = (r: Step[], n = r.length) => r.slice(0, n).flatMap((s, i) => (s.on ? [i] : []));
const sig = (r: Step[]) => JSON.stringify(r.map((s) => (s.on ? [s.notes, s.len ?? 1, s.vel, !!s.accent] : 0)));
const changed = (a: Step[], b: Step[]) => a.flatMap((s, i) => (JSON.stringify(s.on ? [s.notes, s.len ?? 1, s.vel, !!s.accent] : 0) === JSON.stringify(b[i].on ? [b[i].notes, b[i].len ?? 1, b[i].vel, !!b[i].accent] : 0) ? [] : [i]));

const line = melody([[0, 60], [3, 63], [6, 65, 2], [10, 67], [12, 63], [14, 62]]);

describe('transform', () => {
  it('invert and retrograde undo themselves', () => {
    for (const op of ['invert', 'retrograde'] as const) {
      const once = transform(line, 16, op, C_MINOR, true).row;
      expect(sig(once)).not.toBe(sig(line));
      expect(sig(transform(once, 16, op, C_MINOR, true).row)).toBe(sig(line));
    }
  });
  it('invert mirrors around the first note and stays in the key', () => {
    const r = transform(line, 16, 'invert', C_MINOR, true).row;
    expect(r[0].notes).toEqual([60]);
    expect(r[3].notes[0]).toBeLessThan(60); // was above, now below
    for (const i of ons(r)) for (const m of r[i].notes) expect(inScale(m, C_MINOR)).toBe(true);
  });
  it('retrograde puts the last note first, keeping lengths', () => {
    const r = transform(line, 16, 'retrograde', C_MINOR, true).row;
    expect(ons(r)).toEqual([1, 3, 5, 8, 12, 15]);
    expect(r[1].notes).toEqual([62]);
    expect(r[8].len).toBe(2);
  });
  it('augment doubles the clip, diminish plays it twice as fast twice', () => {
    const a = transform(line, 16, 'augment', C_MINOR, true);
    expect(a.n).toBe(32);
    expect(ons(a.row, 32)).toEqual([0, 6, 12, 20, 24, 28]);
    expect(a.row[12].len).toBe(4);
    const d = transform(line, 16, 'diminish', C_MINOR, true);
    expect(d.n).toBe(16);
    expect(ons(d.row)).toEqual([0, 1, 3, 5, 6, 7, 8, 9, 11, 13, 14, 15]);
    expect(transform(melody([[0, 60], [40, 62]], 48), 48, 'augment', C_MINOR, true, 64).n).toBe(64);
  });
  it('scale steps and octaves move pitch only; drums ignore them', () => {
    const up = transform(line, 16, 'up', C_MINOR, true).row;
    expect(up[0].notes).toEqual([62]);
    expect(ons(up)).toEqual(ons(line));
    expect(transform(line, 16, 'octDown', C_MINOR, true).row[3].notes).toEqual([51]);
    const d = drums([0, 4, 8, 12]);
    expect(sig(transform(d, 16, 'up', C_MINOR, false).row)).toBe(sig(d));
  });
  it('invert on drums swaps hits and rests', () => {
    const r = transform(drums([0, 4, 8, 12]), 16, 'invert', C_MINOR, false).row;
    expect(ons(r).length).toBe(12);
    expect(r[0].on).toBe(false);
  });
  it('leaves steps past the clip alone', () => {
    const r = melody([[0, 60], [14, 70]]);
    for (const op of TRANSFORMS.filter((o) => o !== 'augment')) expect(transform(r, 8, op, C_MINOR, true).row[14].notes).toEqual([70]);
  });
});

describe('mutate', () => {
  const sizes: Record<MutationKind, number[]> = { rhythm: [2], pitch: [1], length: [1], accent: [1], density: [1], ending: [1, 2] };
  it('makes exactly one change of the asked kind', () => {
    for (const kind of MUTATIONS) {
      for (let seed = 1; seed < 30; seed++) {
        const m = mutate(line, 16, kind, mulberry32(seed), C_MINOR, true);
        expect(m.kind).toBe(kind);
        expect(sizes[kind]).toContain(changed(line, m.row).length);
        if (kind === 'ending') expect(changed(line, m.row).every((i) => i >= 12)).toBe(true);
      }
    }
  });
  it('never offers pitch or length to drums, and still changes something', () => {
    const d = drums([0, 4, 8, 12]);
    for (let seed = 1; seed < 20; seed++) {
      const m = mutate(d, 16, 'pitch', mulberry32(seed), C_MINOR, false);
      expect(m.kind).not.toBe('pitch');
      expect(m.kind).not.toBe('length');
      expect(changed(d, m.row).length).toBeGreaterThan(0);
    }
  });
  it('generations are one change from the one before; deterministic', () => {
    const g = generations(line, 16, 4, mulberry32(7), C_MINOR, true);
    let prev = line;
    for (const v of g) { expect(changed(prev, v.row).length).toBeGreaterThan(0); expect(changed(prev, v.row).length).toBeLessThanOrEqual(2); prev = v.row; }
    expect(JSON.stringify(generations(line, 16, 4, mulberry32(7), C_MINOR, true))).toBe(JSON.stringify(g));
  });
});

describe('contrasts', () => {
  const eight = (r: Step[]) => Array.from({ length: 8 }, () => r).flat();
  const chords = Array.from({ length: 16 }, (_, i) => (i === 0 ? { ...hit([48, 51, 55]), len: 8 } : i === 8 ? { ...hit([44, 48, 51]), len: 8 } : emptyStep()));
  const clips: [string, TrackKind, Step[]][] = [
    ['melody', 'lead', line], ['one-note bass', 'bass', melody([[0, 36], [6, 36], [10, 36]])], ['chords', 'chord', chords],
    ['kick', 'kick', drums([0, 4, 8, 12])], ['snare', 'snare', drums([4, 12])], ['hat', 'hat', drums([0, 2, 4, 6, 8, 10, 12, 14])],
    ['slices', 'sampler', melody([[0, 0], [4, 1], [8, 2], [12, 3]])],
  ];
  for (const [name, kind, bar] of clips) {
    it(`${name}: every variation is far from the clip and from the others`, () => {
      for (const row of [bar, eight(bar)]) for (const chain of [false, true]) for (let seed = 1; seed <= 40; seed++) {
        const n = row.length;
        const vs = [row, ...contrasts(row, n, 4, mulberry32(seed), C_MINOR, kind, chain)];
        expect(vs.length).toBe(5);
        for (let a = 0; a < vs.length; a++) for (let b = 0; b < a; b++) expect(difference(vs[a], vs[b], n, isMelodic(kind))).toBeGreaterThanOrEqual(0.4);
      }
    });
  }
  it('stays in the key and near the register, never overlaps, and leaves steps past the clip alone', () => {
    const long = [...line, ...melody([[3, 71]])];
    for (let seed = 1; seed <= 40; seed++) for (const v of contrasts(long, 16, 8, mulberry32(seed), C_MINOR, 'lead')) {
      const on = ons(v, 16);
      on.forEach((i, k) => {
        expect(i + (v[i].len ?? 1)).toBeLessThanOrEqual(on[k + 1] ?? 16);
        for (const m of v[i].notes) { expect(inScale(m, C_MINOR)).toBe(true); expect(m).toBeGreaterThanOrEqual(53); expect(m).toBeLessThanOrEqual(79); }
      });
      expect(v[19].notes).toEqual([71]);
    }
  });
  it('is deterministic, differs between seeds, and copes with empty and tiny clips', () => {
    const take = (seed: number) => JSON.stringify(contrasts(line, 16, 4, mulberry32(seed), C_MINOR, 'lead'));
    expect(take(3)).toBe(take(3));
    expect(take(3)).not.toBe(take(4));
    expect(contrasts(drums([]), 16, 4, mulberry32(1), C_MINOR, 'kick').every((r) => !ons(r).length)).toBe(true);
    for (const n of [1, 3, 12]) for (const r of contrasts(drums([0]), n, 8, mulberry32(1), C_MINOR, 'kick')) expect(ons(r, n).length).toBeGreaterThan(0);
  });
});

describe('lines across tracks', () => {
  const kick = drums([0, 4, 8, 12]);
  const bass = melody([[0, 36], [2, 36, 3], [4, 39], [7, 36], [10, 43, 4]]);
  it('kick + bass: no bass note on a kick, none ringing into one', () => {
    for (const mode of ['duck', 'shift'] as const) {
      const r = kickBass(kick, 16, bass, 16, mode);
      for (const i of ons(r)) {
        expect([0, 4, 8, 12]).not.toContain(i);
        for (let k = 1; k < (r[i].len ?? 1); k++) expect([0, 4, 8, 12]).not.toContain(i + k);
      }
    }
    expect(ons(kickBass(kick, 16, bass, 16, 'duck'))).toEqual([2, 7, 10]);
    expect(kickBass(kick, 16, bass, 16, 'duck')[2].len).toBe(2); // 3 steps would ring into the kick on 4
    expect(ons(kickBass(kick, 16, bass, 16, 'shift')).length).toBe(5);
  });
  it('linear drums: never two at once; move keeps the loser when there is room', () => {
    const k = drums([0, 8]);
    const s = drums([4, 8, 12]);
    const h = drums([0, 2, 4, 6, 8, 10, 12, 14]);
    for (const move of [false, true]) {
      const out = linearDrums([k, s, h], [16, 16, 16], move);
      for (let i = 0; i < 16; i++) expect(out.filter((r) => r[i].on).length).toBeLessThanOrEqual(1);
      expect(ons(out[0])).toEqual([0, 8]);
    }
    const moved = linearDrums([k, s, h], [16, 16, 16], true);
    expect(ons(moved[1])).toEqual([4, 9, 12]);
  });
  it('splitLine partitions the hits', () => {
    for (const mode of ['alternate', 'pairs', 'register', 'phrase'] as const) {
      const [a, b] = splitLine(line, 16, mode);
      const all = [...ons(a), ...ons(b)].sort((x, y) => x - y);
      expect(all).toEqual(ons(line));
      expect(ons(a).some((i) => b[i].on)).toBe(false);
    }
    const [a, b] = splitLine(line, 16, 'alternate');
    expect(ons(a)).toEqual([0, 6, 12]);
    expect(ons(b)).toEqual([3, 10, 14]);
  });
});
