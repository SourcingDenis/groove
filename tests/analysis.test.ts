import { oneBarProject } from './fixtures';
import { describe, expect, it } from 'vitest';
import { classifyByPitch, classifyHits, hitFeatures, hzToMidi, onsets, pitchTrack, segmentNotes, snapToGrid, yin } from '../src/lab/analysis';
import { mulberry32 } from '../src/lab/genome';

const SR = 44100;
const silence = (sec: number) => new Float32Array(Math.round(sec * SR));

function put(x: Float32Array, at: number, burst: Float32Array) {
  const s = Math.round(at * SR);
  for (let i = 0; i < burst.length && s + i < x.length; i++) x[s + i] += burst[i];
}
const kick = () => Float32Array.from({ length: 0.15 * SR }, (_, i) => Math.sin(2 * Math.PI * 70 * (i / SR)) * Math.exp(-i / (0.04 * SR)));
function snare() {
  const r = mulberry32(3);
  let lp = 0;
  return Float32Array.from({ length: 0.12 * SR }, (_, i) => { lp += 0.3 * ((r() * 2 - 1) - lp); return lp * 2.5 * Math.exp(-i / (0.03 * SR)); });
}
function hat() {
  const r = mulberry32(4);
  let prev = 0;
  return Float32Array.from({ length: 0.05 * SR }, (_, i) => { const w = r() * 2 - 1; const v = w - prev; prev = w; return v * 0.5 * Math.exp(-i / (0.01 * SR)); });
}
const tone = (hz: number, sec: number, amp = 0.5) => Float32Array.from({ length: Math.round(sec * SR) }, (_, i) => Math.sin(2 * Math.PI * hz * (i / SR)) * amp);

describe('onsets', () => {
  it('finds hits within 10 ms', () => {
    const x = silence(2);
    const at = [0.2, 0.7, 1.1, 1.6];
    put(x, at[0], kick()); put(x, at[1], snare()); put(x, at[2], hat()); put(x, at[3], kick());
    const found = onsets(x, SR);
    expect(found).toHaveLength(4);
    found.forEach((t, i) => expect(Math.abs(t - at[i])).toBeLessThan(0.01));
  });
  it('is quiet on silence and ignores a very faint hiss', () => {
    expect(onsets(silence(1), SR)).toEqual([]);
    const r = mulberry32(1);
    expect(onsets(Float32Array.from({ length: SR }, () => (r() - 0.5) * 0.004), SR)).toEqual([]);
  });
});

describe('classifyHits', () => {
  it('names kick, snare and hat by brightness', () => {
    const x = silence(2.4);
    const plan: [number, () => Float32Array][] = [[0.1, kick], [0.5, snare], [0.9, hat], [1.3, kick], [1.7, snare], [2.1, hat]];
    plan.forEach(([t, f]) => put(x, t, f()));
    const feats = plan.map(([t]) => hitFeatures(x, SR, t - 0.002).centroid);
    expect(classifyHits(feats)).toEqual(['kick', 'snare', 'hat', 'kick', 'snare', 'hat']);
  });
  it('copes with one or two hits', () => {
    expect(classifyHits([])).toEqual([]);
    expect(classifyHits([200])).toEqual(['kick']);
    expect(classifyHits([200, 7000])).toEqual(['kick', 'hat']);
  });
});

describe('pitch', () => {
  it('yin reads sines within 1 %', () => {
    for (const hz of [110, 220, 440, 660]) {
      const got = yin(tone(hz, 0.1).subarray(0, 2048), SR)!;
      expect(Math.abs(got - hz) / hz).toBeLessThan(0.01);
    }
  });
  it('yin gives up on noise', () => {
    const r = mulberry32(8);
    expect(yin(Float32Array.from({ length: 2048 }, () => r() * 2 - 1), SR)).toBeNull();
  });
  it('segments a melody into notes', () => {
    const x = silence(1.6);
    put(x, 0.1, tone(220, 0.4));
    put(x, 0.6, tone(330, 0.3));
    put(x, 1.1, tone(440, 0.4));
    const notes = segmentNotes(pitchTrack(x, SR));
    expect(notes.map((n) => n.midi)).toEqual([57, 64, 69]);
    expect(Math.abs(notes[0].start - 0.1)).toBeLessThan(0.06);
    expect(notes[2].end - notes[2].start).toBeGreaterThan(0.3);
    expect(hzToMidi(440)).toBe(69);
  });
  it('drops blips shorter than the minimum', () => {
    const x = silence(0.6);
    put(x, 0.1, tone(220, 0.03));
    expect(segmentNotes(pitchTrack(x, SR))).toEqual([]);
  });
});

describe('classifyByPitch', () => {
  it('ranks groups low to high and merges close pitches', () => {
    expect(classifyByPitch([])).toEqual([]);
    expect(classifyByPitch([60, 60, 61])).toEqual(['kick', 'kick', 'kick']);
    expect(classifyByPitch([48, 60, 48, 60])).toEqual(['kick', 'snare', 'kick', 'snare']);
    expect(classifyByPitch([48, 60, 72, 48, 72])).toEqual(['kick', 'snare', 'hat', 'kick', 'hat']);
  });
});

describe('snapToGrid', () => {
  it('finds a constant recording delay', () => {
    const bpm = 120; // 16th = 125 ms
    const delay = 0.05;
    const ideal = [0, 2, 4, 7, 8, 12];
    const times = ideal.map((s) => s * 0.125 + delay);
    const r = snapToGrid(times, bpm);
    expect(Math.abs(r.offset - delay)).toBeLessThanOrEqual(0.005);
    expect(r.steps).toEqual(ideal);
  });
  it('keeps zero offset for an already tight take', () => {
    expect(snapToGrid([0.25, 0.5, 1], 120).offset).toBe(0);
  });
});

import { beatboxPhrase, foldInto, humDrumsPhrase, humPhrase } from '../src/lab/phrase';

describe('phrases', () => {
  const bpm = 120; // 16th = 0.125 s
  it('beatbox: kicks, snares and hats land on their steps despite a late take', () => {
    const x = silence(2.4);
    const delay = 0.04;
    const plan: [number, () => Float32Array][] = [[0, kick], [2, hat], [4, snare], [6, hat], [8, kick], [10, hat], [12, snare], [14, hat]];
    plan.forEach(([s, f]) => put(x, s * 0.125 + delay, f()));
    const { hits, offset } = beatboxPhrase(x, SR, bpm, 1);
    expect(Math.abs(offset - delay)).toBeLessThanOrEqual(0.005);
    const at = (d: string) => hits.filter((h) => h.drum === d).map((h) => h.step);
    expect(at('kick')).toEqual([0, 8]);
    expect(at('snare')).toEqual([4, 12]);
    expect(at('hat')).toEqual([2, 6, 10, 14]);
  });
  it('beatbox: hits past the phrase end are dropped', () => {
    const x = silence(3);
    put(x, 0, kick()); put(x, 2.5, kick());
    expect(beatboxPhrase(x, SR, bpm, 1).hits.map((h) => h.step)).toEqual([0]);
  });
  it('hum: notes snap to the key, get a length and stay in range', () => {
    const x = silence(2);
    put(x, 0, tone(220, 0.4)); // A3 = 57, step 0, 3 steps
    put(x, 0.5, tone(247, 0.2)); // B3 ~ 59, step 4
    const key = { root: 9, scale: 'minor' as const }; // A minor: B is in the scale
    const { notes } = humPhrase(x, SR, bpm, 1, key, [48, 76]);
    expect(notes.map((n) => [n.step, n.midi])).toEqual([[0, 57], [4, 59]]);
    expect(notes[0].len).toBeGreaterThanOrEqual(3);
    expect(notes[0].len).toBeLessThanOrEqual(4);
    const bassNotes = humPhrase(x, SR, bpm, 1, key, [28, 52]).notes;
    expect(bassNotes[0].midi).toBe(45);
  });
  it('hum to drums: low notes kick, middle snare, high hat, on the rhythm of the tune', () => {
    const x = silence(2.4);
    const delay = 0.03;
    // step -> frequency: A2 (kick), A3 (snare), A4 (hat) — hummed rhythm 0 . 2 . 4 . 6 . 8 . ...
    const plan: [number, number][] = [[0, 110], [2, 440], [4, 220], [6, 440], [8, 110], [10, 440], [12, 220], [14, 440]];
    plan.forEach(([s, hz]) => put(x, s * 0.125 + delay, tone(hz, 0.09)));
    const { hits, offset } = humDrumsPhrase(x, SR, bpm, 1);
    expect(Math.abs(offset - delay)).toBeLessThanOrEqual(0.02);
    const at = (d: string) => hits.filter((h) => h.drum === d).map((h) => h.step);
    expect(at('kick')).toEqual([0, 8]);
    expect(at('snare')).toEqual([4, 12]);
    expect(at('hat')).toEqual([2, 6, 10, 14]);
  });
  it('hum to drums: a louder note hits harder, silence gives nothing, notes past the end are dropped', () => {
    const x = silence(3);
    put(x, 0, tone(110, 0.2, 0.8));
    put(x, 0.5, tone(110, 0.2, 0.2));
    put(x, 2.5, tone(110, 0.2));
    const { hits } = humDrumsPhrase(x, SR, bpm, 1);
    expect(hits.map((h) => h.step)).toEqual([0, 4]);
    expect(hits[0].vel).toBeGreaterThan(hits[1].vel);
    expect(humDrumsPhrase(silence(1), SR, bpm, 1).hits).toEqual([]);
  });
  it('foldInto moves by octaves only', () => {
    expect(foldInto(80, 28, 52)).toBe(44);
    expect(foldInto(20, 28, 52)).toBe(32);
    expect(foldInto(40, 28, 52)).toBe(40);
  });
});

import { Store } from '../src/store/store';

describe('Store.setPhrase', () => {
  it('writes tracks, grows the scene and is one undo step', () => {
    const s = new Store(oneBarProject());
    s.setPhrase(0, 2, [
      { track: 0, hits: [{ step: 0, notes: [], vel: 1 }, { step: 16, notes: [], vel: 0.8 }] },
      { track: 3, hits: [{ step: 4, notes: [40], vel: 0.9, len: 3 }] },
    ]);
    const pt = s.get().patterns[0];
    expect(pt.length).toBe(32);
    expect(pt.trackLen[0]).toBe(32);
    expect(pt.steps[0][16].on && pt.steps[0][0].on && !pt.steps[0][1].on).toBe(true);
    expect(pt.steps[3][4]).toMatchObject({ on: true, notes: [40], len: 3 });
    expect(pt.has[0] && pt.has[3]).toBe(true);
    s.undo();
    expect(s.get().patterns[0].length).toBe(16);
    expect(s.get().patterns[0].steps[3][4].notes).not.toEqual([40]);
    expect(s.canUndo).toBe(false);
  });
  it('refuses a bar count the engine does not know', () => {
    const s = new Store();
    s.setPhrase(0, 3, [{ track: 0, hits: [] }]);
    expect(s.canUndo).toBe(false);
  });
});
