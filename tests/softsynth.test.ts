import { describe, expect, it } from 'vitest';
import { canRender, renderSynth } from '../src/engine/softsynth';
import type { SynthCfg } from '../src/engine/synth';
import { PAGE_STYLES } from '../src/lab/pagestyles';
import { getPreset } from '../src/presets';

const SR = 32000;
const KINDS = ['bass', 'chord', 'lead'] as const;
const used = [...new Set(PAGE_STYLES.flatMap((s) => s.sounds.flatMap((x) => KINDS.map((k) => `${k} ${x[k]}`))))]
  .map((n) => ({ n, cfg: getPreset(...(n.split(' ') as ['bass', string])).config }))
  .flatMap(({ n, cfg }) => (canRender(cfg) ? [{ n, cfg: cfg as SynthCfg }] : []));
const level = (x: Float32Array, f: number, from: number, to: number) => {
  let re = 0, im = 0;
  for (let i = from; i < to; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i - from)) / (to - from));
    re += w * x[i] * Math.cos((2 * Math.PI * f * i) / SR);
    im += w * x[i] * Math.sin((2 * Math.PI * f * i) / SR);
  }
  return Math.hypot(re, im) / (to - from);
};

describe('the synths as buffers', () => {
  it('the page has a good number of them, and leaves alone what it cannot play', () => {
    expect(used.length).toBeGreaterThanOrEqual(12);
    expect(canRender(getPreset('chord', 'harpx').config)).toBe(false);
    expect(canRender(getPreset('chord', 'choirx').config)).toBe(false);
    expect(canRender(getPreset('kick', '909x').config)).toBe(false);
  });

  it.each(used)('$n: finite, heard, not overdriven, silent at its end', ({ cfg }) => {
    for (const midi of cfg.kind === 'bass' ? [24, 40, 55] : [48, 66, 90]) {
      for (const x of renderSynth(cfg, midi, 0.9, 0.75, SR)) {
        expect(x.length).toBe(24000);
        expect(x.every(Number.isFinite)).toBe(true);
        const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        expect(peak).toBeGreaterThan(0.05);
        expect(peak).toBeLessThan(1.4);
        expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-3);
      }
    }
  });

  it.each(used)('$n: in tune', ({ cfg }) => {
    const midi = cfg.kind === 'bass' ? 40 : 66;
    const [x] = renderSynth(cfg, midi, 0.9, 0.75, SR);
    const f = 440 * 2 ** ((midi - 69) / 12);
    let best = 0, at = 0;
    for (let c = -100; c <= 100; c += 5) {
      const v = level(x, f * 2 ** (c / 1200), 0, 16000);
      if (v > best) { best = v; at = c; }
    }
    // copies are detuned to both sides and beat with each other
    expect(Math.abs(at)).toBeLessThanOrEqual(30);
  });

  it('a harder hit is brighter', () => {
    const cfg = getPreset('bass', 'sawx').config as SynthCfg;
    const bright = (vel: number) => { const [x] = renderSynth(cfg, 40, vel, 0.3, SR); const f = 440 * 2 ** (-29 / 12); return level(x, f * 9, 0, 4000) / level(x, f, 0, 4000); };
    expect(bright(0.9)).toBeGreaterThan(bright(0.5) * 1.2);
  });
});
