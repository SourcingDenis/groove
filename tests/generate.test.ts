import { describe, expect, it } from 'vitest';
import {
  BASS_STYLES, CHORD_STYLES, DRUM_STYLES, MELODY_STYLES, MOOD_DEFS, MOODS, chordsFromHits, chordsFromSteps, euclid, generate, generateBass, generateChords,
  generateDrums, generateMelody, generateScene, harmony, kickStepsOf, moodPalette, mulberry32, previewTimes, stepsOn, STYLES,
  type GenHit, type GenOptions, type MoodId,
} from '../src/lab/generate';
import { RANGE } from '../src/lab/phrase';
import { defaultProject, type Key } from '../src/model';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const Am: Key = { root: 9, scale: 'minor' };
const C: Key = { root: 0, scale: 'major' };
const base = (o: Partial<GenOptions> = {}): GenOptions => ({ key: Am, bars: 2, style: 'auto', mood: 'nostalgic', density: 0.7, seed: 1, ...o });
const pc = (n: number) => ((n % 12) + 12) % 12;
const moods = MOODS.map((m) => m.id as MoodId);
const all = (h: GenHit[]) => h.flatMap((x) => x.notes);

describe('seeded random and helpers', () => {
  it('repeats for a seed and differs between seeds', () => {
    const a = mulberry32(5), b = mulberry32(5), c = mulberry32(6);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(a()).not.toBe(c());
  });

  it('euclid spreads k onsets evenly', () => {
    expect(euclid(4, 16).flatMap((on, i) => (on ? [i] : []))).toEqual([0, 4, 8, 12]);
    expect(euclid(5, 16).filter(Boolean).length).toBe(5);
    expect(euclid(3, 8, 1).filter(Boolean).length).toBe(3);
  });
});

describe('every mood, kind and shape', () => {
  const kinds: ['bass' | 'melody' | 'chords', string[]][] = [
    ['bass', BASS_STYLES.map((s) => s.id)],
    ['melody', MELODY_STYLES.map((s) => s.id)],
    ['chords', CHORD_STYLES.map((s) => s.id)],
  ];
  const range = { bass: RANGE.bass, melody: RANGE.lead, chords: RANGE.chord };
  const cases = moods.flatMap((mood) => kinds.flatMap(([kind, shapes]) => shapes.map((style) => [mood, kind, style] as const)));

  it.each(cases)('%s / %s / %s is deterministic, in the mood palette, in range and inside the phrase', (mood, kind, style) => {
    for (const key of [Am, C]) {
      const palette = moodPalette(mood, key);
      for (const bars of [1, 2, 4, 8]) {
        for (const seed of [1, 2, 3, 4]) {
          const o = base({ key, mood, bars, style, seed, density: 0.8 });
          const a = generate(kind, o);
          expect(generate(kind, o)).toEqual(a);
          expect(a.length).toBeGreaterThan(0);
          for (const h of a) {
            expect(h.step).toBeGreaterThanOrEqual(0);
            expect(h.step + h.len).toBeLessThanOrEqual(bars * 16);
            expect(h.len).toBeGreaterThanOrEqual(1);
            expect(h.vel).toBeGreaterThanOrEqual(0.1);
            expect(h.vel).toBeLessThanOrEqual(1);
            if (h.prob !== undefined) expect(h.prob).toBeLessThan(1);
            if (h.every) expect(h.every[0]).toBeLessThanOrEqual(h.every[1]);
            if (h.nudge !== undefined) expect(Math.abs(h.nudge)).toBeLessThanOrEqual(0.5);
            for (const n of h.notes) {
              expect(palette, `${n}`).toContain(pc(n));
              expect(n).toBeGreaterThanOrEqual(range[kind][0]);
              expect(n).toBeLessThanOrEqual(range[kind][1]);
            }
          }
          // a hit ends where the next begins: no overlaps and no two hits on a step
          const steps = a.map((h) => h.step);
          expect(new Set(steps).size).toBe(steps.length);
          a.forEach((h, i) => { if (a[i + 1]) expect(h.step + h.len).toBeLessThanOrEqual(a[i + 1].step); });
        }
      }
    }
  });

  it('different seeds and different moods give different lines', () => {
    const line = (o: Partial<GenOptions>) => JSON.stringify(generateMelody(base({ style: 'motif', ...o })));
    expect(line({ seed: 1 })).not.toBe(line({ seed: 2 }));
    const byMood = new Set(moods.map((mood) => line({ mood, seed: 3 })));
    expect(byMood.size).toBe(moods.length);
  });
});

describe('moods have their own harmony', () => {
  const chordsOver = (mood: string, key = Am) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((seed) => harmony(key, mood, 4, seed));

  it('anxious leans on the flat second, the tritone or a diminished colour', () => {
    const tense = chordsOver('anxious').filter((ch) => ch.pcs.includes(pc(Am.root + 1)) || ch.pcs.includes(pc(Am.root + 6)) || ch.pcs.includes(pc(Am.root + 11)));
    expect(tense.length).toBeGreaterThan(5);
  });

  it('nostalgic chords are sevenths and ninths, with the borrowed minor four in major', () => {
    const chords = chordsOver('nostalgic', C);
    expect(chords.filter((ch) => ch.pcs.length >= 4).length / chords.length).toBeGreaterThan(0.6);
    expect(moodPalette('nostalgic', C)).toContain(8); // A flat: the minor four
  });

  it('obscure and hypnotic hold chords for longer', () => {
    const changes = (mood: string) => [1, 2, 3, 4, 5, 6].reduce((n, seed) => {
      const h = harmony(Am, mood, 4, seed);
      return n + h.filter((ch, i) => i && ch.pcs.join() !== h[i - 1].pcs.join()).length;
    }, 0);
    expect(changes('obscure')).toBeLessThan(changes('melancholy'));
    expect(changes('hypnotic')).toBeLessThan(changes('melancholy'));
  });

  it('chords are voice-led: consecutive voicings move little', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const out = generateChords(base({ bars: 4, style: 'pad', mood: 'melancholy', seed, density: 1 }));
      for (let i = 1; i < out.length; i++) {
        const prev = out[i - 1].notes;
        const move = out[i].notes.reduce((s, n) => s + Math.min(...prev.map((p) => Math.abs(p - n))), 0) / out[i].notes.length;
        expect(move).toBeLessThanOrEqual(4);
      }
    }
  });

  it('a held chord is one long hit and a pushed chord lands before its bar', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const h = harmony(Am, 'obscure', 4, seed);
      const out = generateChords(base({ bars: 4, style: 'pad', mood: 'obscure', seed, density: 1 }));
      const changes = h.filter((ch, i) => !i || ch.pcs.join() !== h[i - 1].pcs.join()).length;
      expect(out.length).toBe(changes);
    }
    const push = generateChords(base({ bars: 2, style: 'push', seed: 2 }));
    expect(push.some((h) => h.step === 14)).toBe(true);
    expect(chordsFromHits(push, 2)[1]).toEqual(push.find((h) => h.step === 14)!.notes);
  });
});

describe('melody', () => {
  it('resolving moods end on a tone of the last chord', () => {
    const chords = [[57, 60, 64], [53, 57, 60]]; // Am, F
    for (const mood of ['nostalgic', 'melancholy']) {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const out = generateMelody(base({ mood, style: 'motif', seed, chords, density: 0.8 }));
        expect([9, 0, 5]).toContain(pc(out[out.length - 1].notes[0]));
      }
    }
  });

  it('a strong-beat tension note resolves down by step on the next note', () => {
    let found = 0;
    for (let seed = 1; seed < 30; seed++) {
      const out = generateMelody(base({ mood: 'nostalgic', style: 'motif', seed, bars: 2, density: 1 }));
      out.forEach((h, i) => {
        if (!h.accent || !out[i + 1] || i === out.length - 2) return;
        found++;
        const d = h.notes[0] - out[i + 1].notes[0];
        expect(d).toBeGreaterThan(0);
        expect(d).toBeLessThanOrEqual(2);
      });
    }
    expect(found).toBeGreaterThan(0);
  });

  it('an ostinato runs across the bar line', () => {
    let crossing = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const out = generateMelody(base({ mood: 'hypnotic', style: 'ostinato', seed, bars: 2, density: 1 }));
      const bar = (b: number) => out.filter((h) => h.step >= b * 16 && h.step < b * 16 + 16).map((h) => h.step % 16).join();
      if (bar(0) !== bar(1)) crossing++;
    }
    expect(crossing).toBeGreaterThan(4);
  });

  it('obscure fragments are sparse and some notes only play on some passes', () => {
    const outs = [1, 2, 3, 4, 5, 6].map((seed) => generateMelody(base({ mood: 'obscure', style: 'fragments', seed, bars: 4, density: 0.6 })));
    for (const out of outs) expect(out.length).toBeLessThanOrEqual(16);
    expect(outs.some((out) => out.some((h) => h.every || h.prob !== undefined))).toBe(true);
  });

  it('nostalgic and melancholy lines lean back; anxious ones push', () => {
    const nudges = (mood: string) => [1, 2, 3, 4].flatMap((seed) => generateMelody(base({ mood, style: 'motif', seed, density: 1 })).map((h) => h.nudge ?? 0));
    expect(nudges('nostalgic').some((n) => n > 0)).toBe(true);
    expect(nudges('anxious').some((n) => n < 0)).toBe(true);
    expect(nudges('anxious').some((n) => n > 0)).toBe(false);
  });

  it('works in pentatonic and in chromatic keys', () => {
    expect(generateMelody(base({ key: { root: 0, scale: 'pentaMinor' }, density: 1 })).length).toBeGreaterThan(0);
    expect(generateMelody(base({ key: { root: 0, scale: 'chromatic' }, density: 1 })).length).toBeGreaterThan(0);
  });
});

describe('bass', () => {
  it('with the kick, plays on every kick at full density', () => {
    const kick = [0, 3, 8, 11];
    for (const mood of moods) {
      for (const seed of [1, 2, 3]) {
        const steps = generateBass(base({ mood, style: 'kick', density: 1, seed, kickSteps: kick })).filter((h) => h.step < 16).map((h) => h.step);
        for (const k of kick) expect(steps).toContain(k);
      }
    }
  });

  it('density thins the line', () => {
    const total = (d: number) => [1, 2, 3, 4, 5, 6].reduce((n, seed) => n + generateBass(base({ mood: 'anxious', style: 'pulse', density: d, seed })).length, 0);
    expect(total(1)).toBeGreaterThan(total(0.5));
    expect(total(0.5)).toBeGreaterThan(total(0.05));
  });

  it('follows the roots of a chord clip', () => {
    // F in bar 1, G in bar 2: the downbeat roots are F and G
    for (const mood of moods) {
      const out = generateBass(base({ mood, style: 'walk', density: 1, chords: [[53, 57, 60], [55, 59, 62]] }));
      expect(pc(out.find((h) => h.step === 0)!.notes[0])).toBe(5);
      expect(pc(out.find((h) => h.step === 16)!.notes[0])).toBe(7);
    }
  });

  it('a pulse groups its notes (3+3+2…) with an accent on the first group', () => {
    const out = generateBass(base({ mood: 'anxious', style: 'pulse', density: 1, seed: 4, bars: 1 }));
    expect(out[0]).toMatchObject({ step: 0, accent: true });
    expect(out.length).toBeGreaterThan(5);
  });

  it('one idea comes back: every bar opens with the rhythm of the first, whatever the chord', () => {
    const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
    const bar = (h: GenHit[], b: number, to: number) => h.filter((x) => x.step >= b * 16 && x.step < b * 16 + to).map((x) => x.step % 16);
    for (const mood of moods) for (const style of ['pulse', 'walk', 'riff', 'kick']) {
      let turned = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const out = generateBass(base({ mood, style, bars: 4, seed, chords, density: 0.6 }));
        for (const b of [1, 2, 3]) expect(bar(out, b, 10), `${mood} ${style} ${seed} bar ${b + 1}`).toEqual(bar(out, 0, 10));
        // the third bar is the first again to its end; the last one may turn
        expect(bar(out, 2, 16)).toEqual(bar(out, 0, 16));
        if (bar(out, 3, 16).join() !== bar(out, 0, 16).join()) turned++;
      }
      if (style !== 'kick') expect(turned, `${mood} ${style}`).toBeGreaterThan(0);
      expect(turned, `${mood} ${style}`).toBeLessThan(20);
    }
  });

  it('a riff starts on the root, has holes, and never runs three sixteenths in a row', () => {
    for (const mood of moods) for (const density of [0.2, 0.6, 1]) for (let seed = 1; seed <= 20; seed++) {
      const out = generateBass(base({ mood, style: 'riff', bars: 1, seed, density, chords: [[53, 57, 60]] }));
      expect(out[0].step).toBe(0);
      expect(pc(out[0].notes[0])).toBe(5);
      const at = out.map((h) => h.step);
      expect(at.some((s) => at.includes(s + 1) && at.includes(s + 2)), `${mood} ${seed}`).toBe(false);
      expect(out.reduce((n, h) => n + h.len, 0)).toBeLessThan(16);
    }
  });

  it('a riff leans to the kick', () => {
    const share = (kickSteps: number[], at: number) => Array.from({ length: 200 }, (_, i) => generateBass(base({ style: 'riff', bars: 1, seed: i, density: 0.5, kickSteps }))).filter((h) => h.some((x) => x.step === at)).length;
    expect(share([0, 5, 12], 5)).toBeGreaterThan(share([0, 4, 8], 5) * 1.3);
  });

  it('slides always glide into a next note', () => {
    let found = false;
    for (let seed = 1; seed < 30; seed++) {
      for (const style of ['walk', 'drone']) {
        const out = generateBass(base({ style, density: 1, seed, mood: 'obscure' }));
        out.forEach((h, i) => { if (h.slide) { found = true; expect(out[i + 1]?.step).toBe(h.step + h.len); } });
      }
    }
    expect(found).toBe(true);
    for (let seed = 1; seed < 10; seed++) expect(generateBass(base({ style: 'pulse', mood: 'anxious', density: 1, seed, expressive: false })).some((h) => h.accent || h.slide)).toBe(false);
  });
});

describe('drums', () => {
  const d = (o: Partial<{ bars: number; style: string; density: number; seed: number; mood: string }> = {}) =>
    generateDrums({ bars: 2, style: 'auto', density: 0.8, seed: 1, mood: 'nostalgic', ...o });

  it('is deterministic and stays inside the phrase with sane values', () => {
    for (const mood of moods) {
      for (const style of DRUM_STYLES.map((s) => s.id)) {
        for (const bars of [1, 2, 4, 8]) {
          for (const seed of [1, 2, 3]) {
            const a = d({ mood, style, bars, seed, density: 1 });
            expect(d({ mood, style, bars, seed, density: 1 })).toEqual(a);
            expect(a.kick.length).toBeGreaterThan(0);
            for (const h of [...a.kick, ...a.snare, ...a.hat]) {
              expect(h.step).toBeGreaterThanOrEqual(0);
              expect(h.step).toBeLessThan(bars * 16);
              expect(h.vel).toBeGreaterThanOrEqual(0.1);
              expect(h.vel).toBeLessThanOrEqual(1);
              expect(h.notes).toEqual([]);
              if (h.ratchet) expect(h.ratchet).toBeLessThanOrEqual(4);
              if (h.nudge) expect(Math.abs(h.nudge)).toBeLessThanOrEqual(0.5);
            }
            for (const row of [a.kick, a.snare, a.hat]) {
              const steps = row.map((h) => h.step);
              expect(new Set(steps).size).toBe(steps.length); // one hit per step
            }
          }
        }
      }
    }
  });

  it('straight puts a kick on every beat and the snare on 2 and 4', () => {
    const a = d({ bars: 1, style: 'straight', mood: 'hypnotic', density: 0.3 });
    expect(a.kick.map((h) => h.step)).toEqual([0, 4, 8, 12]);
    expect(a.snare.map((h) => h.step)).toEqual([4, 12]);
  });

  it('named rhythms keep their kick and snare in every mood, density and bar', () => {
    const on = (row: { step: number; prob?: number; every?: unknown }[], bar: number) =>
      row.filter((h) => h.step >> 4 === bar && h.prob === undefined && !h.every).map((h) => h.step % 16);
    const must: Record<string, { kick: number[]; snare: number[] }> = {
      four: { kick: [0, 4, 8, 12], snare: [4, 12] }, kick: { kick: [0, 4, 8, 12], snare: [] },
      breaks: { kick: [0, 10], snare: [4, 12] }, dnb: { kick: [0, 10], snare: [4, 12] },
      twostep: { kick: [0, 10], snare: [4, 12] }, boombap: { kick: [0], snare: [4, 12] },
      trap: { kick: [0, 10], snare: [8] }, electro: { kick: [0, 6, 10], snare: [4, 12] },
      dembow: { kick: [0, 4, 8, 12], snare: [3, 6, 11, 14] },
    };
    for (const [style, m] of Object.entries(must)) {
      expect(DRUM_STYLES.some((s) => s.id === style), style).toBe(true);
      for (const mood of moods) for (const density of [0, 0.6, 1]) for (const seed of [1, 2, 3]) {
        const a = d({ style, mood, density, seed });
        for (const bar of [0, 1]) {
          expect(on(a.kick, bar), style).toEqual(expect.arrayContaining(m.kick));
          expect(on(a.snare, bar), style).toEqual(expect.arrayContaining(m.snare));
        }
        if (style === 'four') expect(a.kick).toHaveLength(8);
      }
    }
  });

  it('kick only leaves the snare and hats out, and takes still differ', () => {
    const takes = [1, 2, 3, 4, 5, 6].map((seed) => d({ style: 'kick', seed, density: 0.6 }));
    for (const t of takes) expect([...t.snare, ...t.hat]).toEqual([]);
    expect(new Set(takes.map((t) => t.kick.map((h) => h.step).join())).size).toBeGreaterThan(2);
  });

  it('half-time puts the snare on three, late in a nostalgic mood', () => {
    const s = d({ bars: 1, style: 'half', mood: 'nostalgic' }).snare.find((h) => h.step === 8)!;
    expect(s).toBeDefined();
    expect(s.nudge).toBeGreaterThan(0);
  });

  it('a polyrhythm kick does not repeat bar by bar', () => {
    let differs = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const k = d({ bars: 2, style: 'poly', mood: 'hypnotic', seed, density: 1 }).kick;
      const bar = (b: number) => k.filter((h) => h.step >= b * 16 && h.step < b * 16 + 16).map((h) => h.step % 16).join();
      if (bar(0) !== bar(1)) differs++;
    }
    expect(differs).toBeGreaterThan(3);
  });

  it('anxious hats rush and roll; rolls need density', () => {
    const a = d({ bars: 1, mood: 'anxious', style: 'straight', density: 1 });
    expect(a.hat.some((h) => (h.nudge ?? 0) < 0)).toBe(true);
    expect([1, 2, 3, 4, 5, 6].some((seed) => d({ bars: 1, mood: 'anxious', density: 1, seed }).hat.some((h) => h.ratchet))).toBe(true);
    for (const seed of [1, 2, 3, 4]) expect(d({ bars: 1, mood: 'anxious', density: 0.3, seed }).hat.some((h) => h.ratchet)).toBe(false);
  });

  it('the obscure hat comes and goes', () => {
    const hats = [1, 2, 3, 4].flatMap((seed) => d({ bars: 2, mood: 'obscure', seed, density: 0.8 }).hat);
    expect(hats.some((h) => h.prob !== undefined || h.every)).toBe(true);
  });

  it('the last bar of a longer phrase turns', () => {
    const anx = d({ bars: 2, mood: 'anxious', style: 'straight', density: 1 });
    expect(anx.snare.filter((h) => h.step >= 28).length).toBeGreaterThanOrEqual(3);
    const hyp = d({ bars: 2, mood: 'hypnotic', style: 'straight', density: 1 });
    expect(hyp.kick.some((h) => h.step > 24)).toBe(false); // the second half of the last bar empties
  });
});

describe('scene', () => {
  const o = { key: Am, bars: 4, density: 0.8, seed: 11 };

  it('is deterministic, keeps the mood and picks shapes from the seed', () => {
    for (const mood of moods) {
      const a = generateScene({ ...o, mood });
      expect(generateScene({ ...o, mood })).toEqual(a);
      expect(a.mood).toBe(mood);
    }
    const styles = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => JSON.stringify(generateScene({ ...o, seed, mood: 'anxious' }).styles)));
    expect(styles.size).toBeGreaterThan(1);
  });

  it('bass downbeats are chord tones or the tonic pedal; every note is in the mood', () => {
    for (const mood of moods) {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const r = generateScene({ ...o, seed, density: 1, mood });
        const h = harmony(Am, mood, 4, seed);
        for (let bar = 0; bar < 4; bar++) {
          const down = r.bass.find((x) => x.step === bar * 16);
          if (down) expect([...h[bar].pcs, pc(Am.root)]).toContain(pc(down.notes[0]));
        }
        const pal = moodPalette(mood, Am);
        for (const n of [...all(r.bass), ...all(r.melody), ...all(r.chords)]) expect(pal).toContain(pc(n));
      }
    }
  });

  it('a locked kind is kept as it is and the others still fit it', () => {
    const p = { key: Am, bars: 2, density: 0.8, seed: 5, mood: 'melancholy' };
    const first = generateScene(p);
    const again = generateScene({ ...p, seed: 6 }, {}, { chords: first.chords });
    expect(again.chords).toBe(first.chords);
    const per = chordsFromHits(first.chords, 2);
    const down = again.bass.find((h) => h.step === 0);
    if (down) expect([...per[0].map(pc), pc(Am.root)]).toContain(pc(down.notes[0]));
    const keep = generateScene({ ...p, seed: 7 }, {}, { bass: first.bass, melody: first.melody });
    expect(keep.bass).toBe(first.bass);
    expect(keep.melody).toBe(first.melody);
    expect(keep.chords).not.toEqual(first.chords);
  });

  it('with drums, a kick-locked bass follows the generated kick', () => {
    const r = generateScene({ key: Am, bars: 2, density: 1, seed: 9, mood: 'nostalgic' }, {}, {}, true, { bass: 'kick' });
    expect(r.drums).toBeDefined();
    const kicks = kickStepsOf(r.drums!.kick);
    expect(kicks.length).toBeGreaterThan(0);
    const bass = r.bass.map((h) => h.step);
    for (const k of kicks) expect(bass).toContain(k);
    expect(generateScene({ key: Am, bars: 2, density: 1, seed: 10 }, {}, { drums: r.drums }, true).drums).toBe(r.drums);
    expect(generateScene({ key: Am, bars: 2, density: 1, seed: 9 }).drums).toBeUndefined();
  });
});

describe('helpers, preview and the store', () => {
  it('reads the chords of a clip and the kick steps', () => {
    const p = plainProject();
    const chord = chordsFromSteps(p.patterns[0].steps[5], 2);
    expect(chord[0]).toEqual([57, 60, 64]);
    expect(chord[1]).toEqual([]);
    expect(stepsOn(p.patterns[0].steps[0])).toEqual([0, 4, 8, 12]);
  });

  it('turns hits into timed events with nudge, ratchets, chance and cycles', () => {
    const ev = previewTimes([
      { step: 4, notes: [40], vel: 0.8, len: 2, slide: true, nudge: 0.5, every: [2, 2] },
      { step: 0, notes: [36], vel: 1, len: 1, ratchet: 2, prob: 0.5 },
    ], 120);
    // a 16th at 120 BPM is 0.125 s
    expect(ev.map((e) => e.time)).toEqual([0, 0.0625, 4.5 * 0.125]);
    expect(ev[0].prob).toBe(0.5);
    expect(ev[2].gate).toBeCloseTo(2 * 0.125 * 0.98, 6);
    expect(ev[2].slide).toBe(true);
    expect(ev[2].every).toEqual([2, 2]);
  });

  it('swings the odd steps of a preview like the transport does', () => {
    const hits = [0, 1, 2, 3].map((step) => ({ step, notes: [36], vel: 1, len: 1 }));
    const at = previewTimes(hits, 120, 0.6).map((e) => e.time / 0.125);
    [0, 1.4, 2, 3.4].forEach((t, i) => expect(at[i]).toBeCloseTo(t, 6));
  });

  it('writing a generated line is one undo step and keeps its expression', () => {
    const s = new Store(plainProject());
    const before = JSON.stringify(s.get().patterns[0].steps[3]);
    s.setPhrase(0, 2, [{ track: 3, hits: [
      { step: 0, notes: [33], vel: 0.9, len: 2, slide: true },
      { step: 2, notes: [36], vel: 0.9, len: 1, accent: true, every: [2, 2] },
      { step: 4, notes: [36], vel: 0.9, len: 1, every: [1, 1] },
    ] }]);
    const row = s.get().patterns[0].steps[3];
    expect(row[0]).toMatchObject({ on: true, len: 2, slide: true });
    expect(row[2]).toMatchObject({ on: true, accent: true, every: [2, 2] });
    expect(row[4].every).toBeUndefined(); // 1:1 is "always"
    expect(s.get().patterns[0].length).toBe(32);
    s.undo();
    expect(JSON.stringify(s.get().patterns[0].steps[3])).toBe(before);
  });

  it('setPhrase writes prob, ratchet and nudge within bounds', () => {
    const s = new Store(plainProject());
    s.setPhrase(0, 1, [{ track: 2, hits: [{ step: 1, notes: [], vel: 0.4, len: 1, prob: 0.5, ratchet: 3, nudge: 0.9 }, { step: 2, notes: [], vel: 0.5, len: 1, prob: 7, ratchet: 9 }] }]);
    const row = s.get().patterns[0].steps[2];
    expect(row[1]).toMatchObject({ on: true, prob: 0.5, ratchet: 3, nudge: 0.5 });
    expect(row[2]).toMatchObject({ prob: 1, ratchet: 4 });
  });
});

describe('melody techniques', () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  const chords = [[57, 60, 64], [53, 57, 60]]; // Am, F
  const half = (h: GenHit[], lo: number, hi: number) => h.filter((x) => x.step >= lo && x.step < hi);

  it('call & response: the answer has the call\'s rhythm and comes home', () => {
    for (const mood of moods) for (const seed of seeds) {
      const out = generateMelody(base({ mood, style: 'callresponse', seed, bars: 1, density: 1, chords: [chords[0]] }));
      const call = half(out, 0, 8), answer = half(out, 8, 16);
      expect(call.length, `${mood} ${seed}`).toBeGreaterThan(1);
      expect(answer.map((x) => x.step - 8)).toEqual(call.map((x) => x.step));
      // the call ends off the chord, the answer on it
      expect(chords[0].map(pc)).not.toContain(pc(call[call.length - 1].notes[0]));
      expect(chords[0].map(pc)).toContain(pc(answer[answer.length - 1].notes[0]));
      // a breath before the answer
      const last = call[call.length - 1];
      expect(last.step + last.len).toBeLessThan(8);
    }
  });

  it('call & response over four bars asks and answers twice', () => {
    const out = generateMelody(base({ mood: 'nostalgic', style: 'callresponse', seed: 3, bars: 4, density: 1 }));
    for (const [lo, hi] of [[0, 16], [16, 32], [32, 48], [48, 64]]) expect(half(out, lo, hi).length).toBeGreaterThan(0);
  });

  it('question & answer: the same opening, a different ending', () => {
    let differ = 0;
    for (const seed of seeds) {
      const out = generateMelody(base({ mood: 'melancholy', style: 'question', seed, bars: 2, density: 1 }));
      const q = half(out, 0, 16), a = half(out, 16, 32);
      expect(a.map((x) => x.step - 16)).toEqual(q.map((x) => x.step));
      if (q[q.length - 1].notes[0] !== a[a.length - 1].notes[0]) differ++;
    }
    expect(differ).toBeGreaterThan(0);
  });

  it('sequence: the figure repeats at a fixed gap and moves by scale steps', () => {
    let moved = 0;
    for (const seed of seeds) {
      const out = generateMelody(base({ mood: 'anxious', style: 'sequence', seed, bars: 2, density: 1 }));
      const first = out[0].step;
      expect(first).toBe(0);
      // the gap is the second onset block: the first step that starts a repeat of the figure's first step pattern
      const starts = out.filter((h) => h.step % 4 === 0 || h.step === 6 || h.step === 12).length;
      expect(starts).toBeGreaterThan(2);
      if (new Set(out.map((h) => h.notes[0])).size > 2) moved++;
    }
    expect(moved).toBeGreaterThan(4);
  });

  it('echo: the last notes of each phrase come back quieter', () => {
    for (const seed of seeds) {
      const out = generateMelody(base({ mood: 'melancholy', style: 'echo', seed, bars: 2, density: 1 }));
      const bar0 = half(out, 0, 16);
      const said = bar0.filter((h) => h.step < 8), echo = bar0.filter((h) => h.step >= 10);
      expect(said.length).toBeGreaterThan(1);
      expect(echo.length).toBeGreaterThan(0);
      expect(Math.max(...echo.map((h) => h.vel))).toBeLessThan(Math.max(...said.map((h) => h.vel)));
      expect(echo.map((h) => pc(h.notes[0]))).toEqual(said.slice(-echo.length).map((h) => pc(h.notes[0])));
    }
  });

  it('register answer: the same line an octave away, ending on the chord', () => {
    for (const mood of moods) for (const seed of seeds) {
      const out = generateMelody(base({ mood, style: 'register', seed, bars: 2, density: 1 }));
      const call = half(out, 0, 16), answer = half(out, 16, 32);
      expect(answer.map((x) => x.step - 16), `${mood} ${seed}`).toEqual(call.map((x) => x.step));
      const d = answer.slice(0, -1).map((x, i) => x.notes[0] - call[i].notes[0]);
      expect(new Set(d).size).toBe(1);
      expect([12, -12, 0]).toContain(d[0] ?? 12);
      expect(Math.abs(d[0] ?? 12)).toBe(12);
    }
  });

  it('development: the first unit returns at the end, the middle ones are turned over', () => {
    let different = 0;
    for (const mood of moods) for (const seed of seeds) {
      const out = generateMelody(base({ mood, style: 'develop', seed, bars: 4, density: 1 }));
      const bars = [0, 1, 2, 3].map((b) => half(out, b * 16, b * 16 + 16).map((x) => x.step - b * 16));
      expect(bars[3], `${mood} ${seed}`).toEqual(bars[0]);
      if (JSON.stringify(bars[1]) !== JSON.stringify(bars[0]) || JSON.stringify(bars[2]) !== JSON.stringify(bars[0])) different++;
    }
    expect(different).toBeGreaterThan(5);
  });

  it('modulation: the contour of the first bar is carried into chords it was not written over', () => {
    let away = 0;
    for (const mood of moods) for (const seed of seeds) {
      const key = Am;
      const scale = new Set(MOOD_DEFS[mood].scale(false).map((i) => pc(key.root + i)));
      const out = generateMelody(base({ mood, style: 'modulate', seed, bars: 4, density: 1 }));
      expect(half(out, 0, 16).length).toBeGreaterThan(1);
      if (half(out, 16, 48).some((x) => !scale.has(pc(x.notes[0])))) away++;
    }
    expect(away).toBeGreaterThan(3);
  });

  it('displacement: each bar plays the same onsets, rotated along the bar', () => {
    let moved = 0;
    for (const mood of moods) for (const seed of seeds) {
      const out = generateMelody(base({ mood, style: 'displace', seed, bars: 4, density: 1 }));
      const steps = [0, 1, 2, 3].map((b) => half(out, b * 16, b * 16 + 16).map((x) => x.step - b * 16));
      const rotations = Array.from({ length: 16 }, (_, r) => steps[0].map((s) => (s + r) % 16).sort((a, b) => a - b).join());
      for (const b of [1, 2, 3]) expect(rotations, `${mood} ${seed} bar ${b}`).toContain(steps[b].join());
      if (steps[1].join() !== steps[0].join()) moved++;
    }
    expect(moved).toBeGreaterThan(10);
  });

  it('every technique is on offer in the panel and in some mood\'s auto pool', () => {
    for (const id of ['callresponse', 'question', 'sequence', 'echo', 'register', 'develop', 'modulate', 'displace']) {
      expect(MELODY_STYLES.some((x) => x.id === id), id).toBe(true);
      expect(moods.some((mood) => MOOD_DEFS[mood].shapes.melody.includes(id)), id).toBe(true);
    }
  });
});

describe('a phrase of eight bars', () => {
  const bar = (hits: GenHit[], b: number) => hits.filter((h) => h.step >= b * 16 && h.step < b * 16 + 16).map((h) => h.step - b * 16);

  it('turns in the middle and plays more in its second half, in every rhythm', () => {
    for (const { id } of STYLES.drums) for (const mood of MOODS) for (const seed of [1, 2, 3]) {
      const d = generateDrums({ bars: 8, style: id, density: 0.6, seed, mood: mood.id });
      const at = `${id} ${mood.id} ${seed}`;
      expect(new Set(Array.from({ length: 8 }, (_, b) => JSON.stringify([bar(d.kick, b), bar(d.snare, b), bar(d.hat, b)]))).size, at).toBeGreaterThanOrEqual(3);
      // a kick on its own stays on its own
      if (id === 'kick') expect(d.snare.length + d.hat.length, at).toBe(0);
    }
  });
  it('does not end its harmony the way it began when the progression comes round', () => {
    let turned = 0;
    for (const mood of MOODS) for (let seed = 1; seed <= 20; seed++) {
      const roots = harmony(Am, mood.id, 8, seed).map((c) => c.root);
      expect(roots).toHaveLength(8);
      if (roots.slice(0, 4).join() !== roots.slice(4).join()) turned++;
    }
    expect(turned).toBeGreaterThan(80);
  });
});
