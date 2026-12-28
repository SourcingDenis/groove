import { describe, expect, it } from 'vitest';
import { arrBars } from '../src/arrangement';
import { seededDice } from '../src/engine/sequencer';
import { checkSound, trimmedLength, truePeak } from '../src/export/check';
import { jobs, missing, sheetText, shortBars, shorten, sizeOf, VERSION_IDS } from '../src/export/release';
import { wavBytes } from '../src/export/wav';
import { pack, zip, zipBlob } from '../src/export/zip';
import type { Project } from '../src/model';
import { plainProject } from './fixtures';

const SR = 44100;
const sine = (hz: number, amp: number, seconds = 2, phase = 0) => Float32Array.from({ length: SR * seconds }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR + phase));
const faded = (s: Float32Array) => s.map((v, i) => v * Math.min(1, (s.length - 1 - i) / (SR * 0.2)) ** 3);

describe('listening to a finished file', () => {
  const good = faded(sine(440, 0.5));
  it('finds nothing wrong with a clean one', () => {
    const r = checkSound([good, good], SR, 'mix');
    expect(r.problems).toEqual([]);
    expect(r.peak).toBeCloseTo(-6, 0);
  });
  it('tells silence, clipping, a cut end, a late start, a quiet mix and a mix that is gone in mono', () => {
    const of = (l: Float32Array, r = l) => checkSound([l, r], SR, 'mix').problems;
    expect(of(new Float32Array(SR))).toEqual(['silent']);
    expect(of(faded(sine(440, 2)).map((v) => Math.max(-1, Math.min(1, v))))).toContain('clipped');
    expect(of(sine(440, 0.5))).toEqual(['cut']);
    expect(of(Float32Array.from([...new Float32Array(SR), ...good]))).toEqual(['late']);
    expect(of(good.map((v) => v / 50))).toEqual(['quiet']);
    expect(of(good, good.map((v) => -v))).toEqual(['mono']);
    expect(of(good.map((v) => v + 0.05))).toContain('dc');
    expect(of(Float32Array.from([0, NaN]))).toEqual(['broken']);
  });
  it('does not ask a stem to be loud or to start at once', () => {
    const stem = Float32Array.from([...new Float32Array(SR), ...good.map((v) => v / 50)]);
    expect(checkSound([stem, stem], SR, 'part').problems).toEqual([]);
  });
  it('sees the peak between two samples', () => {
    // a quarter of the sample rate, an eighth of a turn off: the samples only reach 0.707
    const s = sine(SR / 4, 1, 1, Math.PI / 4);
    expect(Math.max(...s.slice(0, 100))).toBeCloseTo(0.707, 2);
    expect(truePeak([s])).toBeGreaterThan(0.97);
    expect(truePeak([s])).toBeLessThan(1.05);
  });
  it('cuts the silence off the end, but not off the song', () => {
    const s = new Float32Array(1000);
    s[600] = 0.5;
    expect(trimmedLength([s], 100)).toBe(601);
    expect(trimmedLength([s], 800)).toBe(800);
  });
});

/** Intro 8 · Verse 16 · Drop 16 · Verse 16 · Drop 16 · Outro 8 = 80 bars */
function longSong(): Project {
  const p = plainProject();
  const t = (track: number, start: number, bars: number) => ({ track, scene: 0, start, bars });
  p.arr = [t(0, 0, 80), t(3, 8, 64), t(2, 24, 16), t(2, 56, 16)];
  p.marks = [[0, 'Intro'], [8, 'Verse'], [24, 'Drop'], [40, 'Verse'], [56, 'Drop'], [72, 'Outro']].map(([bar, label]) => ({ bar: bar as number, label: label as string }));
  return p;
}

describe('the short version', () => {
  it('drops repeats first and keeps the beginning and the end', () => {
    const q = shorten(longSong(), 48);
    expect(arrBars(q.arr)).toBe(48);
    expect(q.marks!.map((m) => m.label)).toEqual(['Intro', 'Verse', 'Drop', 'Outro']);
  });
  it('gets to any length, and leaves the song it was made from alone', () => {
    const p = longSong();
    const before = JSON.stringify(p);
    for (const bars of [4, 7, 12, 20, 33, 79]) {
      const n = arrBars(shorten(p, bars).arr);
      expect(n, `${bars}`).toBeLessThanOrEqual(bars);
      expect(n, `${bars}`).toBeGreaterThan(bars / 3);
    }
    expect(JSON.stringify(p)).toBe(before);
  });
});

describe('what the package holds', () => {
  const p = longSong();
  const VOICE = 3;
  const o = { versions: VERSION_IDS, formats: ['24-bit 44.1 kHz'], voice: [VOICE], shortSeconds: 60 };
  it('one file per version and one per track', () => {
    const list = jobs(p, 'Song', o);
    expect(list.map((j) => [j.name, j.tracks])).toEqual([
      ['Song (Master)', [0, 2, 3]], ['Song (Instrumental)', [0, 2]], ['Song (Acapella)', [3]], ['Song (Short)', [0, 2, 3]],
      ['Stems/01-Kick', [0]], ['Stems/03-Hat', [2]], ['Stems/04-Bass', [3]],
    ]);
    expect(arrBars(list[3].project.arr)).toBeLessThanOrEqual(shortBars(p, 60));
    expect(sizeOf(list, { ...o, formats: [...o.formats, '16-bit 44.1 kHz'] })).toBeCloseTo((sizeOf(list, o) * 5) / 3, 0);
  });
  it('says why a version cannot be made', () => {
    expect(missing(p, { ...o, voice: [] }, 'vocals')).toBe('no-voice');
    expect(missing(p, { ...o, voice: [0, 2, 3] }, 'instrumental')).toBe('only-voice');
    expect(missing(p, { ...o, shortSeconds: 600 }, 'short')).toBe('short-already');
    expect(missing({ ...p, arr: [] }, o, 'short')).toBe('no-song');
    expect(jobs(p, 'Song', { ...o, voice: [], versions: ['instrumental', 'vocals'] })).toEqual([]);
  });
  it('writes the problems under the file they are about', () => {
    const text = sheetText(p, 'Song', [{ name: 'a.wav', version: 'master', seconds: 61, loudness: -9.04, peak: -Infinity, problems: ['cut'] }], (x) => `<${x}>`);
    expect(text).toContain('a.wav  1:01  -9.0 LUFS  -inf dBTP\r\n    ! <cut>');
  });
});

describe('files', () => {
  it('writes 24-bit samples', () => {
    const v = new DataView(wavBytes([Float32Array.from([1, -1, 0.5])], 48000, 24));
    expect([v.byteLength, v.getUint16(32, true), v.getUint16(34, true), v.getUint32(28, true), v.getUint32(40, true)]).toEqual([53, 3, 24, 144000, 9]);
    const at = (i: number) => v.getUint16(44 + i * 3, true) | (v.getInt8(46 + i * 3) << 16);
    expect([at(0), at(1), at(2)]).toEqual([0x7fffff, -0x800000, 0x400000]);
  });
  it('makes the same archive in pieces as in one', async () => {
    const files = [{ name: 'a.txt', data: new Uint8Array([1, 2, 3]) }, { name: 'ї/b', data: new Uint8Array() }];
    const now = new Date(2026, 0, 2);
    expect(new Uint8Array(await zipBlob(files.map(pack), now).arrayBuffer())).toEqual(zip(files, now));
  });
});

describe('dice of a render', () => {
  it('fall the same way each time and fairly', () => {
    const roll = (t: number, s: number) => seededDice(t, s)();
    expect(roll(3, 17)).toBe(roll(3, 17));
    const all = Array.from({ length: 4000 }, (_, i) => roll(i % 8, i));
    expect(all.filter((x) => x < 0.25).length / 4000).toBeCloseTo(0.25, 1);
    expect(new Set(all).size).toBeGreaterThan(3990);
  });
});
