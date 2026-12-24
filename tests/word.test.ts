import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { yin, hzToMidi } from '../src/lab/analysis';
import { planSong } from '../src/lab/guide';
import { GENRES } from '../src/lab/starter';
import { clampCut, findWord, makePart, MIN_HALF, piece, splitWord, steady, weigh, WORD_PARTS, wordProject, wordTracks, type WordSounds } from '../src/lab/word';
import { UK } from '../src/lang/uk';

const SR = 44100;
/** Something like "groove" said by a voice of `f0` Hz: silence, a quiet closed "gr", a loud open "oo" that falls, silence. */
function groove(f0: number, fall = 4): Float32Array {
  const x = new Float32Array(Math.round(1.4 * SR));
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR - 0.4;
    if (t < 0 || t > 0.6) continue;
    ph += (f0 * 2 ** ((-fall * t) / 0.6 / 12)) / SR;
    const open = t > 0.14 ? Math.min(1, (t - 0.14) / 0.02) : 0;
    const loud = Math.min(1, t / 0.01) * Math.min(1, (0.6 - t) / 0.08) * (0.18 + 0.6 * open);
    let v = 0;
    for (let h = 1; h < 16; h++) v += Math.sin(2 * Math.PI * h * ph) / h ** (open ? 1.3 : 1);
    x[i] = v * loud * 0.4;
  }
  return x;
}
const noise = (n: number) => { let s = 1; return Float32Array.from({ length: n }, () => { s = (s * 16807) % 2147483647; return (s / 2147483647) * 2 - 1; }); };
const peak = (x: Float32Array) => x.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
const midiAt = (x: Float32Array, s: number) => { const hz = yin(x.subarray(Math.round(s * SR), Math.round(s * SR) + 4096), SR, 40, 1000); return hz ? hzToMidi(hz) : null; };
/** share of the power under `hz`, by a one-pole filter run twice */
function lowShare(x: Float32Array, hz: number) {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / SR);
  let a = 0, b = 0, low = 0, all = 0;
  for (const v of x) { a += k * (v - a); b += k * (a - b); low += b * b; all += v * v; }
  return low / all;
}

describe('finding the word', () => {
  it('leaves the silence out and cuts where the vowel opens', () => {
    const x = groove(120);
    const c = findWord(x, SR);
    const s = (v: number) => (v * x.length) / SR;
    expect(s(c.from)).toBeGreaterThan(0.39);
    expect(s(c.from)).toBeLessThan(0.42);
    expect(s(c.to)).toBeGreaterThan(0.95);
    expect(s(c.to)).toBeLessThan(1.1);
    expect(Math.abs(s(c.cut) - 0.54)).toBeLessThan(0.035);
  });
  it('does not take a click before the word for the word', () => {
    const x = groove(120);
    x.fill(0.3, 1000, 1040);
    expect((findWord(x, SR).from * x.length) / SR).toBeGreaterThan(0.3);
  });
  it('says something sane about silence and about very short sounds', () => {
    expect(findWord(new Float32Array(4000), SR)).toEqual({ from: 0, cut: 0.5, to: 1 });
    const c = findWord(noise(2000), SR);
    expect(c.from).toBeLessThan(c.cut);
    expect(c.cut).toBeLessThan(c.to);
  });
  it('keeps the lines in order and apart', () => {
    const c = clampCut({ from: 0.9, cut: 0.1, to: 0.2 }, 1);
    expect(c.cut - c.from).toBeGreaterThanOrEqual(MIN_HALF - 1e-9);
    expect(c.to - c.cut).toBeGreaterThanOrEqual(MIN_HALF - 1e-9);
    expect(c.to).toBeLessThanOrEqual(1);
  });
  it('names the halves', () => {
    expect(splitWord('groove')).toEqual(['gr', 'oove']);
    expect(splitWord(' грув ')).toEqual(['гр', 'ув']);
    expect(splitWord('ok')).toEqual(['o', 'k']);
    expect(splitWord('')).toEqual(['1', '2']);
  });
});

describe('instruments out of a word', () => {
  for (const f0 of [95, 210]) {
    it(`holds a voice of ${f0} Hz on one note`, () => {
      const x = groove(f0);
      const c = findWord(x, SR);
      const s = steady(piece(x, SR, c.cut, c.to), SR, 2);
      expect(s.pitched).toBe(true);
      expect(s.x.length).toBe(2 * SR);
      // the voice fell by four semitones; the instrument stays put, all the way round its loop
      for (const t of [0.1, 0.5, 0.9, 1.3, 1.8]) expect(Math.abs(midiAt(s.x, t)! - s.root), `${t}`).toBeLessThan(0.35);
      expect(Math.abs(s.root - hzToMidi(f0))).toBeLessThan(5);
    });
  }
  it('gives a hiss a note', () => {
    const s = steady(noise(9000), SR, 1);
    expect(s.pitched).toBe(false);
    expect(Math.abs(s.root - 48)).toBeLessThan(0.5);
  });
  it('every part of every kind of sound can be heard, is finite and starts at once', () => {
    const word = groove(120);
    const c = findWord(word, SR);
    for (const src of [piece(word, SR, c.from, c.cut), piece(word, SR, c.cut, c.to), noise(8000), noise(1800)]) {
      for (const { id } of WORD_PARTS) {
        if (id === 'word') continue;
        const m = makePart(id, src, SR);
        expect(m.x.every(Number.isFinite), id).toBe(true);
        expect(peak(m.x), id).toBeCloseTo(0.89, 1);
        expect(peak(m.x.subarray(0, 0.06 * SR)), id).toBeGreaterThan(0.1);
        if (id === 'kick' || id === 'closed' || id === 'snare') expect(peak(m.x.subarray(0, 0.012 * SR)), id).toBeGreaterThan(0.3);
        expect(m.root !== undefined, id).toBe(['bass', 'lead', 'chord', 'bell'].includes(id));
      }
    }
  });
  it('makes a deep kick, a bright hat and a snare between them from the same half', () => {
    const word = groove(120);
    const c = findWord(word, SR);
    const gr = piece(word, SR, c.from, c.cut);
    const [kick, snare, hat] = (['kick', 'snare', 'closed'] as const).map((id) => lowShare(makePart(id, gr, SR).x, 300));
    expect(kick).toBeGreaterThan(0.5);
    expect(hat).toBeLessThan(0.01);
    expect(snare).toBeLessThan(kick);
    expect(snare).toBeGreaterThan(hat);
  });
});

describe('a project out of a word', () => {
  const sounds: WordSounds = Object.fromEntries(WORD_PARTS.map(({ id }) => [id, { id: `s-${id}`, name: `groove · ${id}`, ...(id === 'bass' ? { root: 45.2, loop: true } : {}) }]));
  it('plays nothing but the word, on every track, in every style', () => {
    for (const g of GENRES) {
      const p = wordProject(g, sounds, 0.3, 5);
      const at = wordTracks(p);
      for (const { id } of WORD_PARTS) expect(p.tracks[at[id]!].sample, `${g.id} ${id}`).toBe(`s-${id}`);
      expect(p.tracks.every((t) => t.sample)).toBe(true);
      for (const id of ['kick', 'word', 'bell', 'bass', 'chord'] as const) expect(p.patterns[0].has[at[id]!], `${g.id} ${id}`).toBe(true);
    }
  });
  it('cuts the sampler in the two halves and plays both', () => {
    const p = wordProject(GENRES[0], sounds, 0.3, 5);
    const t = wordTracks(p).word!;
    expect(p.tracks[t].slices).toBe(2);
    expect(p.tracks[t].cuts).toEqual([0.3]);
    expect(new Set(p.patterns[0].steps[t].filter((s) => s.on).map((s) => s.notes[0]))).toEqual(new Set([0, 1]));
    expect(p.tracks[wordTracks(p).bass!]).toMatchObject({ root: 45.2, loop: true });
  });
  it('is the same for the same seed', () => {
    expect(wordProject(GENRES[1], sounds, 0.3, 9)).toEqual(wordProject(GENRES[1], sounds, 0.3, 9));
  });
  it('has every label in Ukrainian or the same in both', () => {
    const screen = readFileSync('src/ui/WordTrack.svelte', 'utf8');
    const labels = [...WORD_PARTS.map((p) => p.label), ...[...screen.matchAll(/label: '([^']+)'/g)].map((m) => m[1])];
    expect(labels.length).toBeGreaterThan(18);
    for (const l of labels) if (l !== 'Chord' && l !== 'Bell') expect(l in UK, l).toBe(true);
  });
});

describe('the song', () => {
  it('has the word in the way in and in the break, not only in the drops', () => {
    const p = wordProject(GENRES[1], {}, 0.3, 5);
    const word = wordTracks(p).word!;
    const bars = (hook?: number) => planSong(p, 0, 'club', 1, -1, hook)!.arr.filter((b) => b.track === word).map((b) => b.start);
    expect(bars()).not.toContain(0);
    expect(bars(word)).toContain(0);
    expect(bars(word)).toContain(32);
  });
});

describe('the mix', () => {
  it('brings a quiet hat and a loud lead to their places beside the kick', () => {
    const word = groove(120);
    const c = findWord(word, SR);
    const heard = Object.fromEntries(WORD_PARTS.map(({ id, half }) => {
      const src = half ? piece(word, SR, c.cut, c.to) : piece(word, SR, c.from, c.cut);
      return [id, weigh(id, id === 'word' ? { x: src } : makePart(id, src, SR), SR)];
    }));
    const p = wordProject(GENRES[1], {}, 0.3, 5, heard);
    const at = wordTracks(p);
    const level = (id: 'kick' | 'lead' | 'closed' | 'bass') => heard[id].lufs + p.tracks[at[id]!].vol;
    expect(Math.abs(level('lead') - (level('kick') - 9))).toBeLessThan(3.6);
    expect(Math.abs(level('closed') - (level('kick') - 21))).toBeLessThan(3.6);
    expect(Math.abs(level('bass') - (level('kick') - 4))).toBeLessThan(3.6);
  });
});
