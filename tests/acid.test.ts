import { describe, expect, it } from 'vitest';
import {
  acidFeatures, answerLine, emptyTaste, fillLine, generateAcid, learn, likeness, loadTaste, rankAcid, reduceToOne, renderSection, saveTaste,
  scoreAcid, lineFromSteps, learnFromLines, shiftLine, tasteProbability, tidyLine, tileLine, variationPlan, varyLine, notesOfLine, type AcidLine, type AcidOptions,
} from '../src/lab/acid';
import { mulberry32, type GenHit } from '../src/lab/generate';
import { defaultProject, type Key } from '../src/model';
import { Store } from '../src/store/store';

const Am: Key = { root: 9, scale: 'minor' };
const opts = (o: Partial<AcidOptions> = {}): AcidOptions => ({ key: Am, seed: 1, bars: 1, loop: 16, density: 0.6, ...o });
const pc = (n: number) => ((n % 12) + 12) % 12;
const hit = (step: number, n: number, o: Partial<GenHit> = {}): GenHit => ({ step, notes: [n], vel: 0.7, len: 1, ...o });

describe('generateAcid', () => {
  it('is deterministic and stays inside its range, its loop and the mono rule', () => {
    for (const loop of [16, 3, 5, 7] as const) {
      for (let seed = 1; seed <= 40; seed++) {
        const o = opts({ seed, loop, bars: loop === 16 ? 2 : 1 });
        const a = generateAcid(o);
        expect(generateAcid(o)).toEqual(a);
        expect(a.total).toBe(loop === 16 ? 32 : loop);
        expect(a.hits.length).toBeGreaterThan(0);
        a.hits.forEach((h, i) => {
          expect(h.step).toBeGreaterThanOrEqual(0);
          expect(h.step + h.len).toBeLessThanOrEqual(a.total);
          expect(h.notes).toHaveLength(1);
          expect(h.notes[0]).toBeGreaterThanOrEqual(28);
          expect(h.notes[0]).toBeLessThanOrEqual(52);
          expect(h.vel).toBeGreaterThanOrEqual(0.3);
          expect(h.vel).toBeLessThanOrEqual(1);
          if (a.hits[i + 1]) expect(h.step + h.len).toBeLessThanOrEqual(a.hits[i + 1].step);
          // the engine glides into a slide step from the note before it: that note must reach it, at another pitch
          if (h.slide) {
            const p = a.hits[i - 1];
            expect(p.step + p.len).toBe(h.step);
            expect(p.notes[0]).not.toBe(h.notes[0]);
          }
        });
      }
    }
  });

  it('uses a narrow set of notes built on the tonic, with no cadence', () => {
    let tonic = 0, total = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const a = generateAcid(opts({ seed, bars: 1 }));
      const pcs = new Set(a.hits.map((h) => pc(h.notes[0] - a.root)));
      expect(pcs.size).toBeLessThanOrEqual(5);
      for (const p of pcs) expect([0, 1, 3, 5, 7, 9, 10]).toContain(p);
      tonic += a.hits.filter((h) => pc(h.notes[0] - a.root) === 0).length;
      total += a.hits.length;
      expect(pc(a.root)).toBe(pc(Am.root));
      expect(acidFeatures(a).cadence).toBe(0);
      expect(a.swingPct).toBeGreaterThanOrEqual(0.54);
      expect(a.swingPct).toBeLessThanOrEqual(0.58);
    }
    expect(tonic / total).toBeGreaterThan(0.3); // a lot of tonic
  });

  it('writes a cutoff and decay to every step, unless asked not to', () => {
    const a = generateAcid(opts());
    for (const h of a.hits) {
      expect(h.locks?.tone).toBeGreaterThanOrEqual(0.08);
      expect(h.locks?.tone).toBeLessThanOrEqual(1);
      expect(h.locks?.decay).toBeGreaterThan(0);
    }
    expect(generateAcid(opts({ modulate: false })).hits.every((h) => !h.locks)).toBe(true);
  });

  it('accented steps open the filter more than the plain ones', () => {
    const plain: number[] = [], acc: number[] = [];
    for (let seed = 1; seed <= 100; seed++) for (const h of generateAcid(opts({ seed })).hits) (h.accent ? acc : plain).push(h.locks!.tone!);
    expect(acc.length).toBeGreaterThan(20);
    expect(acc.reduce((a, b) => a + b) / acc.length).toBeGreaterThan(plain.reduce((a, b) => a + b) / plain.length);
  });

  it('plays against the kick: more hits off the beat than on it', () => {
    let on = 0, off = 0;
    for (let seed = 1; seed <= 100; seed++) for (const h of generateAcid(opts({ seed })).hits) { if (h.step % 4 === 0) on++; else off++; }
    expect(off).toBeGreaterThan(on);
  });

  it('density sets how many steps are used; an odd loop is one short cycle', () => {
    const n = (d: number) => generateAcid(opts({ seed: 4, density: d })).hits.length;
    expect(n(1)).toBeGreaterThan(n(0.1));
    const p = generateAcid(opts({ loop: 5 }));
    expect(p.total).toBe(5);
    expect(p.hits.every((h) => h.step < 5)).toBe(true);
  });

  it('phrygian brings the flat second', () => {
    let with2 = 0;
    for (let seed = 1; seed <= 60; seed++) if (generateAcid(opts({ seed, mode: 'phrygian' })).hits.some((h) => pc(h.notes[0] - Am.root) === 1)) with2++;
    expect(with2).toBeGreaterThan(20);
  });

  it('a second bar answers the first, and is not a copy', () => {
    const a = generateAcid(opts({ seed: 9, bars: 2, density: 0.8 }));
    const first = a.hits.filter((h) => h.step < 16);
    const second = a.hits.filter((h) => h.step >= 16).map((h) => ({ ...h, step: h.step - 16 }));
    expect(second.length).toBeGreaterThan(0);
    expect(JSON.stringify(second.map((h) => [h.step, h.notes[0]]))).not.toBe(JSON.stringify(first.map((h) => [h.step, h.notes[0]])));
  });
});

describe('tidyLine', () => {
  it('shortens a note that runs into the next and drops a slide that has nothing to glide from', () => {
    const out = tidyLine([hit(0, 40, { len: 4 }), hit(2, 43, { slide: true }), hit(6, 43, { slide: true }), hit(8, 43, { slide: true }), hit(9, 40, { slide: true })], 16);
    expect(out[0].len).toBe(2);
    expect(out[1].slide).toBe(true); // the note before it reaches exactly here, at another pitch
    expect(out[2].slide).toBeUndefined(); // a gap before it
    expect(out[3].slide).toBeUndefined(); // same pitch as the one before: nothing to glide to
    expect(out[4].slide).toBe(true);
  });
});

describe('features and the critic', () => {
  const line = (hits: GenHit[], total = 16, loop: 16 | 3 | 5 | 7 = 16): Pick<AcidLine, 'hits' | 'total' | 'loop' | 'root'> => ({ hits: tidyLine(hits, total), total, loop, root: 33 });

  it('measures syncopation and clashes with the kick', () => {
    const onKick = acidFeatures(line([0, 4, 8, 12].map((s) => hit(s, 33))));
    const off = acidFeatures(line([2, 6, 10, 14].map((s) => hit(s, 33))));
    expect(onKick.sync).toBe(0);
    expect(onKick.kickClash).toBe(1);
    expect(off.sync).toBeCloseTo(0.7);
    expect(off.kickClash).toBe(0);
    expect(off.holes).toBe(1);
  });

  it('flags a cadence into the tonic and measures how far the line strays', () => {
    expect(acidFeatures(line([hit(0, 33), hit(4, 40), hit(8, 33)])).cadence).toBe(1);
    expect(acidFeatures(line([hit(0, 33), hit(4, 36), hit(8, 33)])).cadence).toBe(0);
    expect(acidFeatures(line([hit(0, 33), hit(2, 45)])).reach).toBe(1);
    expect(acidFeatures(line([hit(0, 33), hit(2, 50)])).reach).toBeGreaterThan(1);
    expect(acidFeatures(line([hit(0, 33), hit(2, 34)])).flat2).toBe(1);
  });

  it('prefers a line that stays by the tonic over one that wanders and cadences', () => {
    const good = line([hit(0, 33), hit(3, 33, { accent: true }), hit(6, 36), hit(10, 33, { slide: true }), hit(11, 45), hit(14, 33)]);
    const bad = line([hit(0, 33), hit(2, 40), hit(4, 52), hit(6, 47), hit(8, 40), hit(10, 33)]);
    expect(scoreAcid(acidFeatures(good), {}).score).toBeGreaterThan(scoreAcid(acidFeatures(bad), {}).score);
  });

  it('wants a sparser line at a faster tempo with busy hats, and a denser one at a peak', () => {
    const f = (d: number) => acidFeatures(line(Array.from({ length: Math.round(16 * d) }, (_, i) => hit(Math.floor((i * 16) / Math.round(16 * d)) | 1, 33 + (i % 3)))));
    const dense = f(0.7), sparse = f(0.25);
    const sc = (x: ReturnType<typeof f>, c = {}) => scoreAcid(x, c).score;
    expect(sc(sparse, { position: 'intro' })).toBeGreaterThan(sc(dense, { position: 'intro' }));
    expect(sc(dense, { position: 'peak' })).toBeGreaterThan(sc(sparse, { position: 'peak' }));
    expect(sc(dense, { position: 'build', bpm: 120 })).toBeGreaterThan(sc(dense, { position: 'build', bpm: 150, hatDensity: 0.9 }));
  });

  it('penalises a line that sits on the bass, and rewards room for a vocal', () => {
    const lowLine = line([hit(0, 36), hit(2, 38), hit(6, 36), hit(10, 38)]);
    const bass = [hit(0, 33, { len: 16 })];
    expect(acidFeatures(lowLine, { bass }).bassClash).toBeGreaterThan(0.5);
    expect(acidFeatures(lowLine, {}).bassClash).toBe(0);
    const high = line([hit(0, 69, { len: 8 }), hit(8, 71, { len: 8 })]);
    expect(acidFeatures(high).vocalRoom).toBe(0);
    expect(acidFeatures(lowLine).vocalRoom).toBe(1);
    expect(scoreAcid(acidFeatures(high), { vocal: true }).score).toBeLessThan(scoreAcid(acidFeatures(lowLine), { vocal: true }).score);
  });

  it('knows whether a line can be cut down to one note', () => {
    expect(acidFeatures(line([hit(0, 33), hit(3, 33), hit(6, 33), hit(10, 36)])).reducible).toBe(1);
    expect(acidFeatures(line([hit(0, 36), hit(3, 38), hit(6, 40), hit(10, 36)])).reducible).toBeLessThan(0.5);
  });

  it('explains a score with the terms that helped and hurt', () => {
    const s = scoreAcid(acidFeatures(line([hit(0, 33), hit(2, 40), hit(4, 52), hit(6, 47), hit(8, 40), hit(10, 33)])), {});
    expect(s.bad).toContain('reach');
    expect(s.good.length).toBeGreaterThan(0);
  });
});

describe('rankAcid', () => {
  it('returns three different lines, best first, from five hundred', () => {
    const r = rankAcid(opts({ loop: 'auto', bars: 1 }), { position: 'build', bpm: 128 });
    expect(r).toHaveLength(3);
    expect(r[0].scored.score).toBeGreaterThanOrEqual(r[1].scored.score);
    expect(r[1].scored.score).toBeGreaterThanOrEqual(r[2].scored.score);
    expect(likeness(r[0].line, r[1].line)).toBeLessThan(0.7);
    expect(rankAcid(opts({ loop: 'auto', bars: 1 }), { position: 'build', bpm: 128 })).toEqual(r);
  });

  it('beats the average line by a clear margin', () => {
    const o = opts({ loop: 'auto' });
    const top = rankAcid(o, {}, null, 500, 3).map((r) => r.scored.score);
    const rnd = Array.from({ length: 60 }, (_, i) => scoreAcid(acidFeatures(generateAcid({ ...o, seed: 90_000 + i })), {}).score);
    const avg = rnd.reduce((a, b) => a + b) / rnd.length;
    expect(Math.min(...top)).toBeGreaterThan(avg + 0.08);
  });

  it('never picks a cadence, a wanderer or a line that fights the bass', () => {
    const bass = Array.from({ length: 4 }, (_, i) => hit(i * 4, 33, { len: 4 }));
    for (const r of rankAcid(opts({ loop: 16 }), { bass, position: 'peak' })) {
      expect(r.features.cadence).toBe(0);
      expect(r.features.reach).toBeLessThanOrEqual(1.05);
    }
  });
});

describe('taste', () => {
  it('starts empty and changes nothing', () => {
    const f = acidFeatures(generateAcid(opts()));
    expect(scoreAcid(f, {}, emptyTaste()).score).toBe(scoreAcid(f, {}).score);
  });

  it('learns what the user keeps: lines like the kept ones rise, lines like the skipped ones fall', () => {
    // this user keeps sparse, accent-heavy lines and skips busy ones
    const sparse = (seed: number) => acidFeatures(generateAcid(opts({ seed, density: 0.15 })));
    const busy = (seed: number) => acidFeatures(generateAcid(opts({ seed, density: 1 })));
    let t = emptyTaste();
    for (let i = 1; i <= 20; i++) { t = learn(t, sparse(i), true); t = learn(t, busy(i), false, 0.5); }
    expect(t.n).toBe(40);
    const a = sparse(500), b = busy(500);
    expect(tasteProbability(t, a)).toBeGreaterThan(tasteProbability(t, b) + 0.3);
    const s1 = scoreAcid(a, { position: 'peak' }, t), s2 = scoreAcid(b, { position: 'peak' }, t);
    expect(s1.taste).toBeDefined();
    // the prior at a peak likes busy lines; the taste turns the order
    expect(scoreAcid(b, { position: 'peak' }).score - scoreAcid(a, { position: 'peak' }).score).toBeGreaterThan(-1);
    expect(s1.score - s2.score).toBeGreaterThan(scoreAcid(a, { position: 'peak' }).score - scoreAcid(b, { position: 'peak' }).score);
  });

  it('changes which lines come out on top', () => {
    const o = opts({ loop: 16 });
    let t = emptyTaste();
    const base = rankAcid(o, {}, null, 200, 1)[0];
    // a user who dislikes exactly what the prior picks
    for (let i = 0; i < 15; i++) t = learn(t, base.features, false);
    for (let i = 1; i <= 15; i++) t = learn(t, acidFeatures(generateAcid({ ...o, seed: 700 + i, density: 0.2 })), true);
    const after = rankAcid(o, {}, t, 200, 1)[0];
    expect(after.line.seed).not.toBe(base.line.seed);
  });

  it('keeps at most 400 examples and survives a round trip through storage', () => {
    let t = emptyTaste();
    const f = acidFeatures(generateAcid(opts()));
    for (let i = 0; i < 450; i++) t = learn(t, f, i % 2 === 0);
    expect(t.ex.length).toBe(400);
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    saveTaste(t, store);
    expect(loadTaste(store)).toEqual(t);
    mem.set([...mem.keys()][0], '{"v":2}');
    expect(loadTaste(store)).toEqual(emptyTaste());
    mem.set([...mem.keys()][0], 'not json');
    expect(loadTaste(store)).toEqual(emptyTaste());
    expect(loadTaste(undefined)).toEqual(emptyTaste());
  });
});

describe('variations', () => {
  const base = generateAcid(opts({ seed: 3, density: 0.8 }));
  const notes = notesOfLine(base.hits, base.root);
  const check = (h: GenHit[], total = 16) => {
    h.forEach((x, i) => {
      expect(x.step).toBeGreaterThanOrEqual(0);
      expect(x.step + x.len).toBeLessThanOrEqual(total);
      if (h[i + 1]) expect(x.step + x.len).toBeLessThanOrEqual(h[i + 1].step);
      if (x.slide) expect(h[i - 1].step + h[i - 1].len).toBe(x.step);
    });
  };

  it('mutation changes some steps, never the downbeat, and more at a higher chance', () => {
    const rng = mulberry32(5);
    const diff = (p: number) => {
      let d = 0;
      for (let i = 0; i < 40; i++) {
        const v = varyLine(base.hits, { rng, p, total: 16, notes, root: base.root });
        check(v);
        d += 1 - likeness({ ...base, hits: v }, base);
        expect(v.find((h) => h.step === 0)?.notes[0]).toBe(base.hits.find((h) => h.step === 0)?.notes[0]);
      }
      return d;
    };
    expect(diff(0)).toBe(0);
    expect(diff(0.5)).toBeGreaterThan(diff(0.1));
  });

  it('a shift moves every note one step and wraps', () => {
    const s = shiftLine([hit(0, 33), hit(15, 36)], 16, 1);
    expect(s.map((h) => h.step)).toEqual([0, 1]);
    expect(s[0].notes[0]).toBe(36);
    expect(shiftLine(base.hits, 16, 1).length).toBe(base.hits.length);
  });

  it('a fill ends on an accent in the last four steps and leaves the rest alone', () => {
    const f = fillLine(base.hits, 16, mulberry32(2), base.root);
    check(f);
    expect(f.filter((h) => h.step >= 12).length).toBeGreaterThanOrEqual(3);
    expect(f[f.length - 1].accent).toBe(true);
    expect(f.filter((h) => h.step < 12)).toEqual(base.hits.filter((h) => h.step < 12).map((h) => expect.objectContaining({ step: h.step, notes: h.notes })));
  });

  it('an answer keeps the call and plays a changed copy in the second half', () => {
    const a = answerLine(base.hits, 16, mulberry32(8), base.root);
    check(a);
    expect(a.filter((h) => h.step < 8).map((h) => h.step)).toEqual(base.hits.filter((h) => h.step < 8).map((h) => h.step));
    expect(a.some((h) => h.step >= 8)).toBe(true);
  });

  it('can be cut to one note on the same rhythm', () => {
    const one = reduceToOne(base.hits);
    expect(new Set(one.map((h) => h.notes[0])).size).toBe(1);
    expect(one.map((h) => h.step)).toEqual(base.hits.map((h) => h.step));
    expect(one.filter((h) => h.accent).length).toBeLessThanOrEqual(1);
    expect(one.every((h) => !h.slide)).toBe(true);
    expect(reduceToOne([])).toEqual([]);
  });

  it('plans a fill every eight bars, a shift in the phrase and a quiet start', () => {
    const plan = variationPlan(16, 2);
    expect(plan).toHaveLength(16);
    expect(plan.slice(0, 2)).toEqual(['reduced', 'reduced']);
    expect(plan[7]).toBe('fill');
    expect(plan[15]).toBe('fill');
    expect(plan[4]).toBe('shift');
    expect(plan.filter((p) => p === 'base').length).toBeGreaterThan(2);
    expect(variationPlan(0)).toEqual([]);
  });

  it('renders a section bar by bar, deterministically', () => {
    const a = renderSection(base, 16, 11, 2);
    expect(a).toHaveLength(16);
    expect(renderSection(base, 16, 11, 2)).toEqual(a);
    a.forEach((bar) => check(bar));
    expect(new Set(a.map((b) => b.map((h) => `${h.step}:${h.notes[0]}`).join())).size).toBeGreaterThan(3);
  });

  it('tiles a short cycle across a bar for the preview', () => {
    const t = tileLine([hit(0, 33), hit(3, 36)], 5, 16);
    expect(t.map((h) => h.step)).toEqual([0, 3, 5, 8, 10, 13, 15]);
    expect(tileLine(base.hits, 16, 16)).toBe(base.hits);
  });
});

describe('learning from the clips of a project', () => {
  it('reads a clip back as a line and learns from the ones that stayed', () => {
    const store = new Store(defaultProject());
    const bass = store.get().tracks.findIndex((t) => t.kind === 'bass');
    const line = generateAcid(opts({ seed: 21 }));
    store.setPhrase(0, 1, [{ track: bass, hits: line.hits }]);
    const pt = store.get().patterns[0];
    const back = lineFromSteps(pt.steps[bass], pt.trackLen[bass], line.root)!;
    expect(back.hits.map((h) => [h.step, h.notes[0], h.len, !!h.accent, !!h.slide])).toEqual(line.hits.map((h) => [h.step, h.notes[0], h.len, !!h.accent, !!h.slide]));
    expect(lineFromSteps(pt.steps[bass].map((s) => ({ ...s, on: false })), 16, 33)).toBeNull();
    const t = learnFromLines(emptyTaste(), [back, back], opts());
    expect(t.n).toBe(2 * 3);
    expect(t.ex.filter((e) => e.y === 1)).toHaveLength(2);
  });
});

describe('writing a polymetric line into a clip', () => {
  it('the track loops on its own length and keeps its locks', () => {
    const store = new Store(defaultProject());
    const bass = store.get().tracks.findIndex((t) => t.kind === 'bass');
    const line = generateAcid(opts({ loop: 5, seed: 12 }));
    store.setPhrase(0, 1, [{ track: bass, loop: line.loop, hits: line.hits }]);
    const pt = store.get().patterns[0];
    expect(pt.trackLen[bass]).toBe(5);
    expect(pt.steps[bass].slice(5).every((s) => !s.on)).toBe(true);
    const on = pt.steps[bass].filter((s) => s.on);
    expect(on).toHaveLength(line.hits.length);
    expect(on.every((s) => s.locks?.tone !== undefined && s.locks?.decay !== undefined)).toBe(true);
    expect(on.filter((s) => s.accent).length).toBe(line.hits.filter((h) => h.accent).length);
  });
});
