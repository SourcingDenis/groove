import { describe, expect, it } from 'vitest';
import { inverseFft, makeTexture, isLoop, textureRoot, TEXTURES } from '../src/engine/textures';
import { lfoReach, synthSpec, type SynthCfg } from '../src/engine/synth';
import { mulberry32, mutate, randomPatch } from '../src/lab/genome';
import { getPreset } from '../src/presets';
import { bag, reading, turned } from '../src/synthpanel';

const SR = 44100;
/** power near a frequency */
const at = (s: Float32Array, f: number) => { let [a, b] = [0, 0]; for (let i = 0; i < s.length; i++) { const w = (2 * Math.PI * f * i) / SR; a += s[i] * Math.cos(w); b += s[i] * Math.sin(w); } return a * a + b * b; };

describe('computed samples', () => {
  it('the transform turns one bin into one cycle', () => {
    const [re, im] = [new Float64Array(16), new Float64Array(16)];
    re[1] = 1;
    inverseFft(re, im);
    re.forEach((v, i) => { expect(v).toBeCloseTo(Math.cos((2 * Math.PI * i) / 16)); expect(im[i]).toBeCloseTo(Math.sin((2 * Math.PI * i) / 16)); });
  });
  it.each(TEXTURES)('%s is finite, neither silent nor too loud, in stereo and the same every time', (id) => {
    const t = makeTexture(id, 60, SR);
    let [peak, power] = [0, 0];
    for (const s of t) for (const v of s) { peak = Math.max(peak, Math.abs(v)); power += v * v; }
    expect(Number.isFinite(power)).toBe(true);
    expect(peak).toBeLessThanOrEqual(1.61);
    expect(Math.sqrt(power / (2 * t[0].length))).toBeGreaterThan(0.03);
    expect(t[0].some((v, i) => Math.abs(v - t[1][i]) > 1e-3)).toBe(true);
    expect(makeTexture(id, 60, SR)[0].slice(0, 500)).toEqual(t[0].slice(0, 500));
    const [s, n] = [t[0], t[0].length];
    if (isLoop(id)) {
      // the seam is a step like any other
      let step = 0;
      for (let i = 1; i < n; i++) step = Math.max(step, Math.abs(s[i] - s[i - 1]));
      expect(Math.abs(s[0] - s[n - 1])).toBeLessThanOrEqual(step);
    } else expect(Math.abs(s[n - 1])).toBeLessThan(0.02);
  });
  it('is in tune with its root', () => {
    for (const id of ['breath', 'swell', 'knock'] as const) {
      const s = makeTexture(id, 60, SR)[0];
      const near = (f: number) => [-3, -1.5, 0, 1.5, 3].reduce((a, d) => a + at(s, f + d), 0);
      expect(near(261.6), id).toBeGreaterThan(near(330) * 3);
    }
    expect([20, 41, 43, 60, 99].map(textureRoot)).toEqual([36, 36, 48, 60, 72]);
  });
});

describe('layers of a note', () => {
  const c = getPreset('bass', 'sawx').config;
  it('are off in a patch that does not name them, and the filter closes with the note', () => {
    const s = synthSpec(c as SynthCfg);
    expect(s).toMatchObject({ osc2: 0, ring: 0, lmix: 0, lpitch: 0, lcut: 0, lamp: 0, fdecay: s.decay });
    expect(lfoReach(s)).toEqual({ pitch: 0, cutoff: 0 });
    expect(reading(c, 'fdecay').value).toBe(s.decay);
  });
  it('a hand sets any interval, breeding stays on octaves and fifths', () => {
    expect(bag(turned(c, 'semi', 0.5 + 6 / 48)).semi).toBe(6);
    expect(reading(c, 'semi').at).toBe(0.5);
    const good = [undefined, -24, -12, -5, 0, 7, 12, 19, 24];
    for (let i = 0; i < 60; i++) {
      expect(good).toContain(bag(randomPatch('lead', mulberry32(i))).semi);
      expect(good).toContain(bag(mutate(turned(c, 'semi', 0.9), 1, mulberry32(i))).semi);
    }
  });
});
