import { describe, expect, it } from 'vitest';
import { bend, decodeWave, drawnHarmonics, encodeWave, fitted, isDrawn, partials, plainWave, smooth, steadyStart, strength, stroke, withPartial } from '../src/engine/drawn';
import { harmonics, synthSpec, type SynthCfg } from '../src/engine/synth';
import { clampPatch, crossover, mulberry32, mutate } from '../src/lab/genome';
import { getPreset } from '../src/presets';
import { bag, wavePoints, withValue, withWave } from '../src/synthpanel';

const OSC = ['sine', 'triangle', 'sawtooth', 'square'] as const;
const bass = getPreset('bass', 'sawx').config;

describe('a drawn wave', () => {
  it('is 64 characters and comes back as it was, to a level', () => {
    for (const o of OSC) {
      const s = encodeWave(plainWave(o));
      expect(isDrawn(s)).toBe(true);
      decodeWave(s).forEach((v, i) => expect(Math.abs(v - plainWave(o)[i])).toBeLessThan(0.017));
    }
    expect([isDrawn('abc'), isDrawn('<'.repeat(64)), isDrawn(5)]).toEqual([false, false, false]);
  });

  it('starts from the oscillator: the same harmonics in the same places, about as loud', () => {
    for (const o of OSC) {
      const own = harmonics(o, 0.3, 12);
      const drawn = harmonics(`~${encodeWave(plainWave(o))}`, 0.3, 12);
      const power = (h: typeof own) => h.real.reduce((a, v, i) => a + v * v + h.imag[i] ** 2, 0);
      const dot = own.real.reduce((a, v, i) => a + v * drawn.real[i] + own.imag[i] * drawn.imag[i], 0);
      expect(dot / Math.sqrt(power(own) * power(drawn)), o).toBeGreaterThan(0.99);
      expect(Math.abs(10 * Math.log10(power(drawn) / power(own))), o).toBeLessThan(2.5);
    }
  });

  it('a flat line is silent, a faint one stays quiet, and nothing is ever infinite', () => {
    const sum = (p: number[]) => drawnHarmonics(encodeWave(p), 512).sin.reduce((a, v) => a + v * v, 0);
    expect(sum(plainWave('sine').map(() => 0))).toBeLessThan(1e-9);
    expect(sum(plainWave('sine').map((v) => v * 0.04))).toBeLessThan(0.3);
    expect(fitted(new Array(64).fill(0.4)).every((v) => v === 0)).toBe(true);
  });

  it('a stroke covers every point it passed, either way, and leaves the rest', () => {
    const flat = new Array(64).fill(0);
    const right = stroke(flat, { x: 0.25, y: -1 }, { x: 0.5, y: 1 });
    expect(right.slice(16, 33).every((v, i, a) => !i || v > a[i - 1])).toBe(true);
    expect([...right.slice(0, 16), ...right.slice(33)].every((v) => v === 0)).toBe(true);
    stroke(flat, { x: 0.5, y: 1 }, { x: 0.25, y: -1 }).forEach((v, i) => expect(v).toBeCloseTo(right[i]));
    expect(stroke(flat, { x: 1, y: 3 }, { x: 1, y: 3 })[63]).toBe(1);
  });

  it('bending moves the place most, its neighbours less, and goes round the ends', () => {
    const b = bend(new Array(64).fill(0), 0.5 / 64, 0.5);
    expect(b[0]).toBeCloseTo(0.5);
    expect(b[63]).toBeCloseTo(b[1]);
    expect(b[1]).toBeLessThan(b[0]);
    expect(b[32]).toBeCloseTo(0);
  });

  it('one harmonic is set and the others stay', () => {
    const was = strength(partials(plainWave('sawtooth')));
    const now = strength(partials(withPartial(plainWave('sawtooth'), 5, 0.6)));
    now.forEach((v, n) => expect(v).toBeCloseTo(n === 5 ? 0.6 : was[n]));
    expect(strength(partials(withPartial(plainWave('sine'), 7, 0.3)))[7]).toBeCloseTo(0.3);
  });

  it('smoothing takes the top harmonics first', () => {
    const [a, b] = [plainWave('sawtooth'), smooth(plainWave('sawtooth'))].map((p) => strength(partials(p)));
    expect(b[1] / a[1]).toBeGreaterThan(0.99);
    expect(b[25] / a[25]).toBeLessThan(0.4);
  });

  it('the live picture starts on a rise', () => {
    const w = Array.from({ length: 1024 }, (_, i) => Math.sin(i / 20 + 2));
    const s = steadyStart(w);
    expect(Math.abs(w[s])).toBeLessThan(0.06);
    expect(w[s + 5]).toBeGreaterThan(w[s]);
    expect(steadyStart(new Float32Array(64))).toBe(0);
  });
});

describe('a drawn wave in a patch', () => {
  const mine = withWave(bass, bend(wavePoints(bass), 0.3, 0.5));
  it('is played instead of the oscillator, until another one is chosen', () => {
    expect(synthSpec(mine as SynthCfg).wave).toBe(`~${bag(mine).drawn}`);
    expect(wavePoints(mine)).toEqual(decodeWave(String(bag(mine).drawn)));
    const back = withValue(mine, 'osc', 'square');
    expect('drawn' in back).toBe(false);
    expect(synthSpec(back as SynthCfg).wave).toBe('square');
    expect(bag(withWave(getPreset('bass', 'reese').config, wavePoints(bass)))).toMatchObject({ model: 1, osc: 'sawtooth' });
  });
  it('is saved, dropped when it is broken, and survives breeding', () => {
    expect(clampPatch(JSON.parse(JSON.stringify(mine)), 'bass')).toEqual(mine);
    expect('drawn' in clampPatch({ ...mine, drawn: 'x' }, 'bass')!).toBe(false);
    expect(bag(mutate(mine, 1, mulberry32(3))).drawn).toBe(bag(mine).drawn);
    const kids = Array.from({ length: 20 }, (_, i) => 'drawn' in crossover(mine, bass, mulberry32(i)));
    expect(new Set(kids).size).toBe(2);
  });
});
