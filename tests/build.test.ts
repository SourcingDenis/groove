import { describe, expect, it } from 'vitest';
import { answer, barsFor, bassRoots, buildPart, loopOf, repeatHits, nextRole, roleOf, sceneContext, tiled, type Role } from '../src/lab/build';
import { harmonizeMelody, harmony, harmonyOverBass, type DrumHits, type GenHit } from '../src/lab/generate';
import { defaultProject, type Key } from '../src/model';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const key: Key = { root: 9, scale: 'minor' };
const opts = (seed: number) => ({ key, mood: 'nostalgic' as const, bars: 2, density: 0.6, seed, style: 'auto' });
const T = { kick: 0, snare: 1, hat: 2, bass: 3, lead: 4, chord: 5, bell: 6 };

/** A project whose scene 2 is empty, with the parts written into it one by one. */
function scene() {
  const s = new Store(plainProject());
  const write = (track: number, hits: GenHit[], bars = 2) => s.setPhrase(1, bars, [{ track, hits }]);
  return { s, write };
}

describe('building a track part by part', () => {
  it('names a role for every instrument but audio', () => {
    expect(['beat', 'kick', 'hat', 'bass', 'chord', 'lead', 'bell', 'sampler'].map((k) => roleOf(k as never))).toEqual(
      ['beat', 'beat', 'beat', 'bass', 'chords', 'lead', 'bells', null],
    );
    expect([16, 32, 64, 128].map(barsFor)).toEqual([1, 2, 4, 8]);
  });

  it('an empty scene gives no context', () => {
    const { s } = scene();
    expect(sceneContext(s.get(), 1, 2)).toEqual({ from: [] });
  });

  it('the bass locks to the kick already in the scene', () => {
    const { s, write } = scene();
    write(T.kick, [0, 6, 10].map((step) => ({ step, notes: [], vel: 1, len: 1 })), 1);
    const ctx = sceneContext(s.get(), 1, 2);
    expect(ctx.kick).toEqual([0, 6, 10]);
    expect(ctx.from).toContain('beat');
    const bass = buildPart('bass', { ...opts(7), style: 'kick' }, ctx) as GenHit[];
    const firstBar = bass.filter((h) => h.step < 16).map((h) => h.step);
    expect(firstBar.filter((st) => [0, 6, 10].includes(st)).length).toBeGreaterThanOrEqual(2);
  });

  it('a one-bar clip is heard twice under a two-bar part', () => {
    const { s, write } = scene();
    write(T.kick, [{ step: 4, notes: [], vel: 1, len: 1 }], 1);
    const row = tiled(s.get(), 1, T.kick, 2)!;
    expect(row.length).toBe(32);
    expect(row[4].on && row[20].on).toBe(true);
  });

  it('chords are built on the roots of the bass line', () => {
    const { s, write } = scene();
    // A, then F, in a two-bar bass line
    write(T.bass, [{ step: 0, notes: [33], vel: 1, len: 8 }, { step: 16, notes: [29], vel: 1, len: 8 }]);
    const ctx = sceneContext(s.get(), 1, 2);
    expect(ctx.bassRoots).toEqual([9, 5]);
    for (const seed of [1, 2, 3, 4, 5]) {
      const chords = buildPart('chords', opts(seed), ctx) as GenHit[];
      const bar = (b: number) => chords.find((h) => h.step >= b * 16 - 2 && h.step < b * 16 + 16)!;
      expect(bar(0).notes.map((n) => n % 12)).toContain(9);
      expect(bar(1).notes.map((n) => n % 12)).toContain(5);
    }
  });

  it('a pedal bass leaves the mood’s own progression above it', () => {
    const own = harmonyOverBass(key, 'nostalgic', [9, 9], 3);
    const again = harmonyOverBass(key, 'nostalgic', [null, null], 3);
    expect(own).toEqual(again);
  });

  it('the same root gets the same chord every time it comes back', () => {
    const h = harmonyOverBass(key, 'melancholy', [9, 5, 9, 5], 11);
    expect(h[2]).toEqual(h[0]);
    expect(h[3]).toEqual(h[1]);
    expect(h.map((c) => c.root)).toEqual([9, 5, 9, 5]);
  });

  it('the lead leans on the chord clip', () => {
    const { s, write } = scene();
    write(T.chord, [{ step: 0, notes: [57, 60, 64], vel: 0.8, len: 16 }, { step: 16, notes: [53, 57, 60], vel: 0.8, len: 16 }]);
    const ctx = sceneContext(s.get(), 1, 2);
    expect(ctx.chords).toEqual([[57, 60, 64], [53, 57, 60]]);
    const lead = buildPart('lead', { ...opts(5), style: 'arp' }, ctx) as GenHit[];
    expect(lead.length).toBeGreaterThan(0);
    // broken chords: the notes on the bar's downbeats are tones of that bar's chord
    const at = (st: number) => lead.find((h) => h.step === st);
    if (at(0)) expect([9, 0, 4]).toContain(at(0)!.notes[0] % 12);
    if (at(16)) expect([5, 9, 0]).toContain(at(16)!.notes[0] % 12);
  });

  it('bells answer the lead in its gaps and sit above it', () => {
    const { s, write } = scene();
    const lead: GenHit[] = [0, 4, 8, 12, 16, 20, 24, 28].map((step) => ({ step, notes: [69], vel: 0.8, len: 2 }));
    write(T.lead, lead);
    const ctx = sceneContext(s.get(), 1, 2);
    expect(ctx.lead?.length).toBe(8);
    for (const seed of [1, 2, 3, 4]) {
      const bells = buildPart('bells', opts(seed), ctx) as GenHit[];
      expect(bells.length).toBeGreaterThanOrEqual(2);
      const clash = bells.filter((h) => h.step % 4 === 0).length;
      expect(clash).toBeLessThanOrEqual(Math.max(0, 2 - bells.filter((h) => h.step % 4 !== 0).length));
      for (const h of bells) for (const n of h.notes) expect(n).toBeGreaterThanOrEqual(60);
    }
  });

  it('answer keeps two notes even under a lead that never rests', () => {
    const lead = Array.from({ length: 16 }, (_, step) => ({ step, notes: [60], vel: 1, len: 1 }));
    const bells = [0, 3, 7].map((step) => ({ step, notes: [72], vel: 1, len: 1 }));
    expect(answer(bells, lead).length).toBe(2);
  });

  it('the beat comes back as a drum set', () => {
    const d = buildPart('beat', opts(9), { from: [] }) as DrumHits;
    expect(d.kick.length).toBeGreaterThan(0);
    expect(Object.keys(d).sort()).toEqual(['hat', 'kick', 'snare']);
  });

  it('the parts being generated are not their own context', () => {
    const { s, write } = scene();
    write(T.bass, [{ step: 0, notes: [33], vel: 1, len: 8 }]);
    expect(sceneContext(s.get(), 1, 2, [T.bass]).bassRoots).toBeUndefined();
  });

  it('reads the bass root on the downbeat, else the lowest note', () => {
    const { s, write } = scene();
    write(T.bass, [{ step: 0, notes: [45], vel: 1, len: 1 }, { step: 4, notes: [33], vel: 1, len: 1 }, { step: 20, notes: [41], vel: 1, len: 1 }, { step: 24, notes: [36], vel: 1, len: 1 }]);
    expect(bassRoots(tiled(s.get(), 1, T.bass, 2)!, 2)).toEqual([9, 0]);
  });

  it('goes on in order: beat, bass, chords, lead, bells', () => {
    const none: Record<Role, boolean> = { beat: false, bass: false, chords: false, lead: false, bells: false };
    expect(nextRole(none)).toBe('beat');
    expect(nextRole({ ...none, beat: true }, 'beat')).toBe('bass');
    expect(nextRole({ ...none, beat: true, bass: true }, 'bass')).toBe('chords');
    expect(nextRole({ beat: true, bass: true, chords: true, lead: true, bells: false }, 'lead')).toBe('bells');
    // a part skipped earlier comes back round
    expect(nextRole({ beat: true, bass: false, chords: true, lead: true, bells: true }, 'bells')).toBe('bass');
    expect(nextRole({ beat: true, bass: true, chords: true, lead: true, bells: true }, 'bells')).toBe(null);
  });

  it('is the same for the same seed', () => {
    const { s, write } = scene();
    write(T.bass, [{ step: 0, notes: [33], vel: 1, len: 8 }, { step: 16, notes: [29], vel: 1, len: 8 }]);
    const ctx = sceneContext(s.get(), 1, 2);
    for (const r of ['bass', 'chords', 'lead', 'bells'] as Role[]) expect(buildPart(r, opts(42), ctx)).toEqual(buildPart(r, opts(42), ctx));
  });
});

describe('the chain of accepted parts', () => {
  it('loops them together, the shorter ones repeated', () => {
    const { s, write } = scene();
    const at = (...steps: number[]) => steps.map((step) => ({ step, notes: [40], vel: 1, len: 1 }));
    write(T.kick, at(0), 1);
    write(T.bass, at(0, 20), 2);
    const l = loopOf(s.get(), 1, [T.kick, T.bass, T.lead]);
    expect(l.bars).toBe(2);
    expect(l.parts.map((p) => [p.track, p.hits.map((h) => h.step)])).toEqual([[T.kick, [0, 16]], [T.bass, [0, 20]]]);
    expect(loopOf(s.get(), 1, [T.kick], 4).parts[0].hits.map((h) => h.step)).toEqual([0, 16, 32, 48]);
    expect(repeatHits(at(3), 1, 2).map((h) => h.step)).toEqual([3, 19]);
  });
});

describe('melody first: chords and bass under a melody', () => {
  const key: Key = { root: 9, scale: 'minor' };
  // A minor, F, C, G as arpeggios, each note a beat long
  const arp = [[57, 60, 64, 69], [53, 57, 60, 65], [60, 64, 67, 72], [55, 59, 62, 67]];
  const melody: GenHit[] = arp.flatMap((notes, b) => notes.map((n, i) => ({ step: b * 16 + i * 4, notes: [n], vel: 0.8, len: 4 })));

  it('finds chords that hold the melody’s notes', () => {
    for (const mood of ['nostalgic', 'melancholy', 'obscure', 'hypnotic', 'anxious']) {
      const h = harmonizeMelody(key, mood, melody, 4, 7);
      expect(h.length).toBe(4);
      const held = melody.filter((m) => h[Math.floor(m.step / 16)].pcs.includes(m.notes[0] % 12)).length / melody.length;
      expect(held, mood).toBeGreaterThanOrEqual(0.75);
      // the downbeat of every bar is a chord tone
      arp.forEach((notes, b) => expect(h[b].pcs, `${mood} bar ${b + 1}`).toContain(notes[0] % 12));
    }
  });

  it('keeps the roots of a bass already there', () => {
    const h = harmonizeMelody(key, 'nostalgic', melody, 4, 3, [9, 5, 0, 7]);
    expect(h.map((c) => c.root)).toEqual([9, 5, 0, 7]);
  });

  it('is the same for the same seed, and the mood’s own without a melody', () => {
    expect(harmonizeMelody(key, 'melancholy', melody, 4, 11)).toEqual(harmonizeMelody(key, 'melancholy', melody, 4, 11));
    expect(harmonizeMelody(key, 'melancholy', [], 4, 11)).toEqual(harmony(key, 'melancholy', 4, 11));
  });

  it('a lead in the scene: the chord part is built under it, the bass on the same chords', () => {
    const { s, write } = scene();
    write(T.lead, melody.filter((m) => m.step < 32));
    const ctx = sceneContext(s.get(), 1, 2);
    expect(ctx.melody?.length).toBe(8);
    for (const seed of [1, 2, 3]) {
      const chords = buildPart('chords', opts(seed), ctx) as GenHit[];
      const at = (st: number) => [...chords].reverse().find((h) => h.step <= st) ?? chords[0];
      expect(at(0).notes.map((n) => n % 12)).toContain(9);
      expect(at(16).notes.map((n) => n % 12)).toContain(5);
    }
  });

  it('bells alone count as the melody', () => {
    const { s, write } = scene();
    write(T.bell, [{ step: 0, notes: [81], vel: 0.8, len: 8 }]);
    const ctx = sceneContext(s.get(), 1, 2);
    expect(ctx.melody?.length).toBe(1);
    expect(ctx.from).toContain('bells');
  });

  it('a melody and no beat: chords, then bass, then the beat, then the bells', () => {
    const none: Record<Role, boolean> = { beat: false, bass: false, chords: false, lead: false, bells: false };
    expect(nextRole({ ...none, lead: true }, 'lead')).toBe('chords');
    expect(nextRole({ ...none, lead: true, chords: true }, 'chords')).toBe('bass');
    expect(nextRole({ ...none, lead: true, chords: true, bass: true }, 'bass')).toBe('beat');
    expect(nextRole({ ...none, lead: true, chords: true, bass: true, beat: true }, 'beat')).toBe('bells');
  });
});
