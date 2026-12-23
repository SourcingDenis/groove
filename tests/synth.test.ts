import { describe, expect, it } from 'vitest';
import { cutoffs, envAt, harmonics, synthSpec, unisonVoices, type SynthCfg } from '../src/engine/synth';
import { clampPatch, mulberry32, randomPatch } from '../src/lab/genome';
import { DEFAULT_PRESET } from '../src/model';
import { getPreset, PRESETS } from '../src/presets';

const KINDS = ['bass', 'lead', 'chord'] as const;

describe('modelled synths', () => {
  it('new tracks use them', () => {
    for (const k of KINDS) expect((getPreset(k, DEFAULT_PRESET[k]).config as SynthCfg).model).toBe(1);
  });

  it('unison copies are balanced: in tune, centred and as loud as one oscillator', () => {
    for (let n = 1; n <= 7; n++) {
      const v = unisonVoices(n, 20, 1);
      expect(v).toHaveLength(n);
      const sum = (f: (x: (typeof v)[number]) => number) => v.reduce((a, x) => a + f(x), 0);
      expect(sum((x) => x.cents)).toBeCloseTo(0);
      expect(sum((x) => x.pan)).toBeCloseTo(0);
      expect(sum((x) => x.gain ** 2)).toBeCloseTo(1);
      expect(v.every((x) => Math.abs(x.pan) <= 1)).toBe(true);
    }
    expect(unisonVoices(5, 20, 0).every((x) => x.pan === 0)).toBe(true);
  });

  it('three copies never cancel the note', () => {
    const [a, mid, b] = unisonVoices(3, 8, 0.6);
    expect(mid.gain).toBeGreaterThan(a.gain + b.gain);
  });

  it('the envelope goes from start to peak to sustain without a jump', () => {
    const e = { from: 100, peak: 1000, sustain: 300, attack: 0.01, tau: 0.1 };
    expect(envAt(e, 0)).toBe(100);
    expect(envAt(e, 0.005)).toBeCloseTo(550);
    expect(envAt(e, 0.01)).toBeCloseTo(1000);
    expect(envAt(e, 0.01 - 1e-9)).toBeCloseTo(1000, 1);
    expect(envAt(e, 5)).toBeCloseTo(300);
  });

  it('a harder hit opens the filter further, and higher notes sit higher', () => {
    const s = synthSpec(getPreset('bass', 'sawx').config as SynthCfg);
    expect(cutoffs(s, 36, 1, 36).high).toBeGreaterThan(cutoffs(s, 36, 0.3, 36).high * 1.5);
    expect(cutoffs(s, 48, 1, 36).low).toBeGreaterThan(cutoffs(s, 36, 1, 36).low);
  });

  it('moving the start of a wave keeps its spectrum', () => {
    const a = harmonics('sawtooth', 0, 32), b = harmonics('sawtooth', 0.3, 32);
    for (let n = 1; n < 32; n++) expect(Math.hypot(b.real[n], b.imag[n])).toBeCloseTo(Math.hypot(a.real[n], a.imag[n]), 5);
  });

  it('any evolved patch gives a usable spec', () => {
    const rng = mulberry32(4);
    for (const k of KINDS) for (let i = 0; i < 50; i++) {
      const s = synthSpec(randomPatch(k, rng) as SynthCfg);
      for (const v of Object.values(s)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
      expect(s.unison).toBeGreaterThanOrEqual(1);
      expect(s.unison).toBeLessThanOrEqual(7);
    }
  });

  it('a patch from before these synths stays on the plain one', () => {
    for (const k of KINDS) expect((clampPatch(PRESETS[k][0].config, k) as SynthCfg).model).toBeUndefined();
  });
});
