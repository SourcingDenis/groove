import { describe, expect, it } from 'vitest';
import { paramList } from '../src/automation';
import { clampParams, defaultDevice, defOf, fillParams, formatParam } from '../src/devices';
import { Squeezer, type SqueezeParams } from '../src/engine/squeezer';
import { defaultProject } from '../src/model';
import { keySources, keyTrack, reduction, SQUEEZE_PRESETS } from '../src/squeeze';
import { MAX_TRACKS, moveTrack, removeTrack } from '../src/tracks';

const SR = 44100;
const P: SqueezeParams = { threshold: -20, ratio: 4, attack: 5, release: 100, knee: 0, keycut: 20, makeup: 0, mix: 1, ext: 0 };
function run(seconds: number, set: Partial<SqueezeParams>, sound: (t: number) => number, key: (t: number) => number = () => 0) {
  const box = new Squeezer(SR), p = { ...P, ...set };
  const n = Math.ceil((seconds * SR) / 128) * 128;
  const out = new Float32Array(n), cuts: number[] = [];
  const x = new Float32Array(128), k = new Float32Array(128), r = new Float32Array(128);
  for (let at = 0; at < n; at += 128) {
    for (let i = 0; i < 128; i++) { x[i] = sound((at + i) / SR); k[i] = key((at + i) / SR); }
    box.process(x, x, k, k, out.subarray(at, at + 128), r, p);
    cuts.push(box.cut);
  }
  return { out, cut: (t: number) => cuts[Math.floor((t * SR) / 128)] };
}
/** a square wave stands at its level: the law can be read off directly */
const square = (db: number, hz = 200) => (t: number) => 10 ** (db / 20) * ((t * hz) % 1 < 0.5 ? 1 : -1);
const level = (x: Float32Array, t: number) => 20 * Math.log10(Math.abs(x[Math.floor(t * SR)]));

describe('the law of the clean compressor', () => {
  it('leaves what is below the threshold, and divides what is above', () => {
    expect(reduction(-30, -20, 4, 0)).toBe(0);
    expect(reduction(-8, -20, 4, 0)).toBeCloseTo(9);
    expect(reduction(-20, -20, 4, 12)).toBeGreaterThan(0);
  });
  it('the knee joins both sides without a step', () => {
    for (let l = -40; l < 0; l += 0.05) expect(Math.abs(reduction(l + 0.05, -20, 8, 12) - reduction(l, -20, 8, 12))).toBeLessThan(0.05);
  });
});

describe('the clean compressor', () => {
  it('comes out as the law says, to a tenth of a decibel', () => {
    expect(level(run(1, {}, square(-8)).out, 0.9)).toBeCloseTo(-17, 1);
    expect(level(run(1, { makeup: 6 }, square(-8)).out, 0.9)).toBeCloseTo(-11, 1);
  });
  it('does not touch a quiet sound at all', () => {
    const { out } = run(0.2, {}, square(-30));
    for (let i = 0; i < out.length; i++) expect(out[i]).toBe(Math.fround(square(-30)(i / SR)));
  });
  it('reacts in its attack and lets go in its release', () => {
    const hit = (t: number) => (t < 0.5 ? square(-8)(t) : 0);
    const { cut } = run(1, { attack: 50, release: 100 }, hit);
    expect(cut(0.05) / 9).toBeCloseTo(0.63, 1);
    expect(cut(0.6) / 9).toBeCloseTo(0.37, 1);
  });
  it('another track decides, its own loudness does not', () => {
    const { cut, out } = run(1, { ext: 1 }, square(0), (t) => (t > 0.5 ? square(-8)(t) : 0));
    expect(cut(0.4)).toBe(0);
    expect(level(out, 0.9)).toBeCloseTo(-9, 1);
  });
  it('can be deaf to the lows', () => {
    const low = (t: number) => Math.sin(2 * Math.PI * 50 * t);
    expect(run(1, {}, low).cut(0.9)).toBeGreaterThan(12);
    expect(run(1, { keycut: 500 }, low).cut(0.9)).toBe(0);
  });
  it('mixed in by halves, the sound itself stays', () => {
    const { out } = run(1, { mix: 0.5 }, square(-8));
    expect(Math.abs(out[Math.floor(0.9 * SR)])).toBeCloseTo((10 ** (-8 / 20) + 10 ** (-17 / 20)) / 2, 2);
  });
});

describe('the compressor in a project', () => {
  it('a saved one stays the classic, a new one is clean', () => {
    expect(fillParams('comp', { threshold: -10 }).type).toBe(0);
    expect(defaultDevice('comp').params.type).toBe(1);
  });
  it('goes on listening to its track when tracks move, and to itself when that one is gone', () => {
    const p = defaultProject();
    const d = defaultDevice('comp', 'c');
    d.params.key = 1;
    p.tracks[5].devices = [d];
    const kick = p.tracks[0].name, bass = p.tracks[5].name;
    const heard = () => { const i = p.tracks.findIndex((t) => t.name === bass); const k = keyTrack(p.tracks[i].devices[0], i, p.tracks.length); return k === null ? null : p.tracks[k].name; };
    expect(heard()).toBe(kick);
    moveTrack(p, 0, 3);
    expect(heard()).toBe(kick);
    removeTrack(p, 0);
    expect(heard()).toBe(kick);
    removeTrack(p, p.tracks.findIndex((t) => t.name === kick));
    expect(heard()).toBeNull();
    expect(d.params.key).toBe(1);
  });
  it('only an audible one that is on needs its source, and the classic has none', () => {
    const p = defaultProject();
    const d = defaultDevice('comp', 'c');
    d.params.key = 1;
    p.tracks[5].devices = [d];
    const all = p.tracks.map(() => true);
    expect(keySources(p.tracks, all).indexOf(true)).toBe(0);
    expect(keySources(p.tracks, all.map((_, i) => i !== 5))).not.toContain(true);
    d.on = false;
    expect(keySources(p.tracks, all)).not.toContain(true);
    expect(keyTrack({ ...d, params: { ...d.params, type: 0 } }, 5, 8)).toBeNull();
    expect(keyTrack(d, 0, 8)).toBeNull();
  });
  it('no curve can drive whom it listens to', () => {
    const p = defaultProject();
    p.tracks[5].devices = [defaultDevice('comp', 'c')];
    const ids = paramList(p.tracks[5]).map((x) => x.id);
    expect(ids).toContain('d:c.threshold');
    expect(ids).not.toContain('d:c.key');
    const key = defOf('comp').params.find((x) => x.key === 'key')!;
    expect(key.max).toBe(MAX_TRACKS);
    expect(formatParam(key, 3)).toMatch(/3$/);
  });
  it('the ready settings are within the ranges and leave the source alone', () => {
    for (const x of SQUEEZE_PRESETS) {
      expect(x.set, x.id).not.toHaveProperty('key');
      const all = { ...defaultDevice('comp').params, ...x.set };
      expect(clampParams('comp', all), x.id).toEqual(all);
    }
  });
});
