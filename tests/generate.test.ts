import { describe, expect, it } from 'vitest';
import { BASS_STYLES, CHORD_STYLES, DRUM_STYLES, generateDrums, kickStepsOf, chordsFromSteps, generate, generateBass, generateChords, chordsFromHits, generateMelody, generateScene, previewTimes, MELODY_STYLES, mulberry32, stepsOn, type GenHit, type GenOptions } from '../src/lab/generate';
import { RANGE } from '../src/lab/phrase';
import { defaultProject, hit, type Key } from '../src/model';
import { inScale } from '../src/notes';
import { Store } from '../src/store/store';

const Am: Key = { root: 9, scale: 'minor' };
const base = (o: Partial<GenOptions> = {}): GenOptions => ({ key: Am, bars: 2, style: 'root', density: 0.7, seed: 1, ...o });

const notesOf = (h: GenHit[]) => h.flatMap((x) => x.notes);

describe('seeded random', () => {
  it('repeats for a seed and differs between seeds', () => {
    const a = mulberry32(5), b = mulberry32(5), c = mulberry32(6);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(a()).not.toBe(c());
  });
});

describe('every generator', () => {
  const cases: ['bass' | 'melody' | 'chords', string][] = [
    ...BASS_STYLES.map((s) => ['bass', s.id] as ['bass', string]),
    ...MELODY_STYLES.map((s) => ['melody', s.id] as ['melody', string]),
    ...CHORD_STYLES.map((s) => ['chords', s.id] as ['chords', string]),
  ];
  const range = { bass: RANGE.bass, melody: RANGE.lead, chords: RANGE.chord };

  it.each(cases)('%s / %s is deterministic, in key, in range and inside the phrase', (kind, style) => {
    for (const bars of [1, 2, 4]) {
      for (const seed of [1, 2, 3, 4, 5]) {
        const o = base({ bars, style, seed, density: 0.8 });
        const a = generate(kind, o);
        expect(generate(kind, o)).toEqual(a);
        expect(a.length).toBeGreaterThan(0);
        for (const h of a) {
          expect(h.step).toBeGreaterThanOrEqual(0);
          expect(h.step + h.len).toBeLessThanOrEqual(bars * 16);
          expect(h.len).toBeGreaterThanOrEqual(1);
          for (const n of h.notes) {
            expect(inScale(n, Am)).toBe(true);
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
  });

  it('different seeds give different lines', () => {
    const a = JSON.stringify(generateMelody(base({ style: 'stepwise', seed: 1 })));
    const b = JSON.stringify(generateMelody(base({ style: 'stepwise', seed: 2 })));
    expect(a).not.toBe(b);
  });
});

describe('bass', () => {
  it('plays on every kick at full density', () => {
    const kick = [0, 3, 8, 11];
    for (const seed of [1, 2, 3]) {
      const steps = generateBass(base({ style: 'root', density: 1, seed, kickSteps: kick })).map((h) => h.step % 16);
      for (const k of kick) expect(steps).toContain(k);
    }
  });

  it('density thins the line', () => {
    const total = (d: number) => [1, 2, 3, 4, 5, 6].reduce((n, seed) => n + generateBass(base({ style: 'acid', density: d, seed })).length, 0);
    expect(total(1)).toBeGreaterThan(total(0.5));
    expect(total(0.5)).toBeGreaterThan(total(0.05));
  });

  it('follows the roots of a chord clip', () => {
    // F in bar 1, G in bar 2: the downbeat roots are F and G
    const out = generateBass(base({ style: 'root', density: 1, chords: [[53, 57, 60], [55, 59, 62]] }));
    expect(out.find((h) => h.step === 0)!.notes[0] % 12).toBe(5);
    expect(out.find((h) => h.step === 16)!.notes[0] % 12).toBe(7);
  });

  it('slides and accents only come with the acid style and always glide into a next note', () => {
    for (const style of ['root', 'offbeat', 'octave', 'sub']) {
      expect(generateBass(base({ style, density: 1 })).some((h) => h.slide || h.accent)).toBe(false);
    }
    let found = false;
    for (let seed = 1; seed < 20; seed++) {
      const out = generateBass(base({ style: 'acid', density: 1, seed }));
      out.forEach((h, i) => { if (h.slide) { found = true; expect(out[i + 1]?.step).toBe(h.step + h.len); } });
    }
    expect(found).toBe(true);
    expect(generateBass(base({ style: 'acid', density: 1, expressive: false })).some((h) => h.accent)).toBe(false);
  });
});

describe('chords', () => {
  it('plays a diatonic triad (or seventh) per bar on the chosen rhythm', () => {
    const out = generateChords(base({ bars: 4, style: 'whole', density: 0.5 }));
    expect(out.map((h) => h.step)).toEqual([0, 16, 32, 48]);
    for (const h of out) expect(h.notes.length).toBe(3);
    expect(generateChords(base({ bars: 1, style: 'whole', density: 0.9 }))[0].notes.length).toBe(4);
    expect(generateChords(base({ style: 'stabs', density: 1 })).map((h) => h.step % 16)).toEqual([2, 6, 10, 14, 2, 6, 10, 14]);
  });

  it('uses a major progression in a major key', () => {
    const out = generateChords({ ...base({ bars: 1, style: 'whole', density: 0.5 }), key: { root: 0, scale: 'major' } });
    expect(out[0].notes.map((n) => n % 12).sort()).toEqual([0, 4, 7].sort()); // C major triad: the progression starts on I
  });
});

describe('melody', () => {
  it('ends on a tone of the last chord', () => {
    const chords = [[57, 60, 64], [53, 57, 60]]; // Am, F
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const out = generateMelody(base({ style: 'stepwise', seed, chords, density: 0.8 }));
      expect([9, 0, 5]).toContain(out[out.length - 1].notes[0] % 12);
    }
  });

  it('a hook repeats its first bar', () => {
    const out = generateMelody(base({ style: 'hook', bars: 4, density: 1, seed: 3 }));
    const bar = (b: number) => out.filter((h) => h.step >= b * 16 && h.step < b * 16 + 8).map((h) => [h.step % 16, h.notes[0]]);
    expect(bar(1)).toEqual(bar(0));
    expect(bar(2)).toEqual(bar(0));
  });

  it('works in pentatonic and in chromatic (which falls back to minor)', () => {
    const pent = generateMelody(base({ key: { root: 0, scale: 'pentaMinor' }, density: 1 }));
    for (const n of notesOf(pent)) expect(inScale(n, { root: 0, scale: 'pentaMinor' })).toBe(true);
    expect(generateMelody(base({ key: { root: 0, scale: 'chromatic' }, density: 1 })).length).toBeGreaterThan(0);
  });
});

describe('helpers and the store', () => {
  it('reads the chords of a clip and the kick steps', () => {
    const p = defaultProject();
    const chord = chordsFromSteps(p.patterns[0].steps[5], 2);
    expect(chord[0]).toEqual([57, 60, 64]);
    expect(chord[1]).toEqual([]);
    expect(stepsOn(p.patterns[0].steps[0])).toEqual([0, 4, 8, 12]);
  });

  it('writing a generated line is one undo step and keeps slides and accents', () => {
    const s = new Store();
    const before = JSON.stringify(s.get().patterns[0].steps[3]);
    s.setPhrase(0, 2, [{ track: 3, hits: [{ step: 0, notes: [33], vel: 0.9, len: 2, slide: true }, { step: 2, notes: [36], vel: 0.9, len: 1, accent: true }] }]);
    const row = s.get().patterns[0].steps[3];
    expect(row[0]).toMatchObject({ on: true, len: 2, slide: true });
    expect(row[2]).toMatchObject({ on: true, accent: true });
    expect(s.get().patterns[0].length).toBe(32);
    s.undo();
    expect(JSON.stringify(s.get().patterns[0].steps[3])).toBe(before);
  });
});

describe('scene', () => {
  const o = { key: Am, bars: 4, density: 0.8, seed: 11 };

  it('is deterministic and picks styles from the seed', () => {
    const a = generateScene(o);
    expect(generateScene(o)).toEqual(a);
    const styles = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => JSON.stringify(generateScene({ ...o, seed }).styles)));
    expect(styles.size).toBeGreaterThan(1);
  });

  it('bass roots and melody ends belong to the chords of each bar', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = generateScene({ ...o, seed, density: 1 });
      for (let bar = 0; bar < 4; bar++) {
        const chord = chordsFromHits(r.chords, 4)[bar].map((n) => n % 12);
        const down = r.bass.find((h) => h.step === bar * 16);
        if (down) expect(chord).toContain(down.notes[0] % 12);
      }
      const last = r.melody[r.melody.length - 1].notes[0] % 12;
      expect(chordsFromHits(r.chords, 4)[3].map((n) => n % 12)).toContain(last);
    }
  });
});

describe('preview and locks', () => {
  it('turns hits into timed events', () => {
    const ev = previewTimes([{ step: 4, notes: [40], vel: 0.8, len: 2, slide: true }, { step: 0, notes: [36], vel: 1, len: 1 }], 120);
    expect(ev.map((e) => e.time)).toEqual([0, 4 * 0.125]); // sorted; a 16th at 120 BPM is 0.125 s
    expect(ev[0].gate).toBeUndefined();
    expect(ev[1].gate).toBeCloseTo(2 * 0.125 * 0.98, 6);
    expect(ev[1].slide).toBe(true);
  });

  it('a locked kind is kept as it is and the others still fit it', () => {
    const o = { key: Am, bars: 2, density: 0.8, seed: 5 };
    const first = generateScene(o);
    const again = generateScene({ ...o, seed: 6 }, {}, { chords: first.chords });
    expect(again.chords).toBe(first.chords);
    const per = chordsFromHits(first.chords, 2);
    const down = again.bass.find((h) => h.step === 0);
    if (down) expect(per[0].map((n) => n % 12)).toContain(down.notes[0] % 12);
    // locking bass and melody leaves only the chords to change
    const keep = generateScene({ ...o, seed: 7 }, {}, { bass: first.bass, melody: first.melody });
    expect(keep.bass).toBe(first.bass);
    expect(keep.melody).toBe(first.melody);
    expect(keep.chords).not.toEqual(first.chords);
  });
});

describe('drums', () => {
  const d = (o: Partial<{ bars: number; style: string; density: number; seed: number }> = {}) => generateDrums({ bars: 2, style: 'four', density: 0.8, seed: 1, ...o });

  it('is deterministic and stays inside the phrase with sane values', () => {
    for (const style of DRUM_STYLES.map((s) => s.id)) {
      for (const bars of [1, 2, 4]) {
        for (const seed of [1, 2, 3]) {
          const a = d({ style, bars, seed, density: 1 });
          expect(d({ style, bars, seed, density: 1 })).toEqual(a);
          for (const h of [...a.kick, ...a.snare, ...a.hat]) {
            expect(h.step).toBeGreaterThanOrEqual(0);
            expect(h.step).toBeLessThan(bars * 16);
            expect(h.vel).toBeGreaterThanOrEqual(0.1);
            expect(h.vel).toBeLessThanOrEqual(1);
            expect(h.notes).toEqual([]);
            if (h.ratchet) expect(h.ratchet).toBeLessThanOrEqual(4);
          }
          for (const row of [a.kick, a.snare, a.hat]) {
            const steps = row.map((h) => h.step);
            expect(new Set(steps).size).toBe(steps.length); // one hit per step
          }
        }
      }
    }
  });

  it('four on the floor puts a kick on every beat and the snare on 2 and 4', () => {
    const a = d({ bars: 1, style: 'four', density: 0.3 });
    expect(a.kick.map((h) => h.step)).toEqual([0, 4, 8, 12]);
    expect(a.snare.map((h) => h.step)).toEqual([4, 12]);
  });

  it('half-time has the snare on 3 and trap rolls its hats', () => {
    expect(d({ bars: 1, style: 'half' }).snare.some((h) => h.step === 8 && !h.prob)).toBe(true);
    expect(d({ bars: 1, style: 'trap', density: 1 }).hat.length).toBeGreaterThan(d({ bars: 1, style: 'four', density: 0.3 }).hat.length);
  });

  it('ghost notes are quieter and may not play; ratchets need density', () => {
    const a = d({ bars: 1, style: 'hiphop', density: 1 });
    for (const h of [...a.snare, ...a.hat].filter((x) => x.prob !== undefined)) {
      expect(h.prob).toBeLessThan(1);
      expect(h.vel).toBeLessThan(0.65);
    }
    for (const seed of [1, 2, 3, 4]) {
      expect(d({ bars: 1, style: 'trap', density: 0.3, seed }).hat.some((h) => h.ratchet)).toBe(false);
    }
    expect([1, 2, 3, 4, 5, 6].some((seed) => d({ bars: 1, style: 'trap', density: 1, seed }).hat.some((h) => h.ratchet))).toBe(true);
  });

  it('the last bar of a longer phrase is a fill', () => {
    const a = d({ bars: 2, style: 'four', density: 1 });
    expect(a.snare.some((h) => h.step === 31)).toBe(true);
    expect(a.snare.some((h) => h.step === 15)).toBe(false);
    expect(a.hat.some((h) => h.step >= 30)).toBe(false);
  });

  it('a scene with drums gives the bass the generated kick', () => {
    const r = generateScene({ key: Am, bars: 2, density: 1, seed: 9 }, {}, {}, true);
    expect(r.drums).toBeDefined();
    const kicks = kickStepsOf(r.drums!.kick);
    expect(kicks.length).toBeGreaterThan(0);
    // at full density the bass plays on every kick of the first bar
    const bass = r.bass.map((h) => h.step % 16);
    for (const k of kicks) if (r.styles.bass === 'root') expect(bass).toContain(k);
    // locking the drums keeps them
    expect(generateScene({ key: Am, bars: 2, density: 1, seed: 10 }, {}, { drums: r.drums }, true).drums).toBe(r.drums);
    expect(generateScene({ key: Am, bars: 2, density: 1, seed: 9 }).drums).toBeUndefined();
  });

  it('setPhrase writes prob, ratchet and nudge within bounds', () => {
    const s = new Store();
    s.setPhrase(0, 1, [{ track: 2, hits: [{ step: 1, notes: [], vel: 0.4, len: 1, prob: 0.5, ratchet: 3, nudge: 0.9 }, { step: 2, notes: [], vel: 0.5, len: 1, prob: 7, ratchet: 9 }] }]);
    const row = s.get().patterns[0].steps[2];
    expect(row[1]).toMatchObject({ on: true, prob: 0.5, ratchet: 3, nudge: 0.5 });
    expect(row[2]).toMatchObject({ prob: 1, ratchet: 4 });
  });
});
