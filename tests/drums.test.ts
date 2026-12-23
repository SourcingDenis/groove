import { describe, expect, it } from 'vitest';
import { renderDrum, VARIANTS, VEL_LAYERS, velLayer, type DrumCfg } from '../src/engine/drums';
import { LAB_KINDS, mulberry32, randomPatch } from '../src/lab/genome';
import { DEFAULT_PRESET } from '../src/model';
import { getPreset, MAX_DECAY_STRETCH, PRESETS, ringSeconds } from '../src/presets';

const SR = 44100;
const HARD = VEL_LAYERS - 1;
const drumKinds = ['kick', 'snare', 'hat'] as const;
const MODELLED = drumKinds.flatMap((k) => PRESETS[k].filter((p) => (p.config as { model?: number }).model).map((p) => ({ name: `${k}/${p.id}`, cfg: p.config as DrumCfg })));
const cfgOf = (kind: (typeof drumKinds)[number], id: string) => getPreset(kind, id).config as DrumCfg;

/** energy of the sample-to-sample difference over the energy itself: grows with brightness */
const brightness = (x: Float32Array) => {
  let d = 0, e = 0;
  for (let i = 1; i < x.length; i++) { d += (x[i] - x[i - 1]) ** 2; e += x[i] ** 2; }
  return d / e;
};
const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('modelled drums', () => {
  it('new tracks use them', () => {
    for (const k of drumKinds) expect(MODELLED.map((m) => m.name)).toContain(`${k}/${DEFAULT_PRESET[k]}`);
  });

  it.each(MODELLED)('$name: finite, at the patch’s level, silent at the end, never longer than the voice is kept', ({ cfg }) => {
    for (const layer of [0, HARD]) for (const stretch of [0.25, 1, MAX_DECAY_STRETCH]) {
      const x = renderDrum(cfg, stretch, layer, 0, SR);
      expect(x.every(Number.isFinite)).toBe(true);
      expect(peak(x)).toBeCloseTo(cfg.gain ?? 1, 3);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-6);
      expect(x.length / SR).toBeLessThanOrEqual(ringSeconds(cfg));
    }
  });

  it.each(MODELLED)('$name: a harder hit is brighter', ({ cfg }) => {
    expect(brightness(renderDrum(cfg, 1, HARD, 0, SR))).toBeGreaterThan(brightness(renderDrum(cfg, 1, 0, 0, SR)));
  });

  it.each(MODELLED)('$name: the takes differ, and the same take is always the same', ({ cfg }) => {
    const takes = Array.from({ length: VARIANTS }, (_, v) => renderDrum(cfg, 1, HARD, v, SR));
    for (let i = 1; i < VARIANTS; i++) expect(takes[i]).not.toEqual(takes[0]);
    expect(renderDrum(cfg, 1, HARD, 0, SR)).toEqual(takes[0]);
  });

  it('the kick settles on its note', () => {
    const c = cfgOf('kick', '808x') as { base: number } & DrumCfg;
    const x = renderDrum(c, 1, HARD, 0, SR);
    // rising zero crossings between 0.3 and 0.8 s
    let first = -1, last = -1, n = 0;
    for (let i = Math.round(0.3 * SR); i < 0.8 * SR; i++) if (x[i - 1] < 0 && x[i] >= 0) { if (first < 0) first = i; else n++; last = i; }
    const f0 = 440 * 2 ** ((c.base - 69) / 12);
    expect(Math.abs((n * SR) / (last - first) / f0 - 1)).toBeLessThan(0.02);
  });

  it('velocity picks the nearest layer', () => {
    expect(velLayer(0)).toBe(0);
    expect(velLayer(0.5)).toBe(2);
    expect(velLayer(1)).toBe(HARD);
    expect(velLayer(1.4)).toBe(HARD);
  });

  it('no evolved patch is silent or broken', () => {
    const rng = mulberry32(11);
    for (const k of LAB_KINDS.filter((x) => (drumKinds as readonly string[]).includes(x))) for (let i = 0; i < 25; i++) {
      const cfg = { ...randomPatch(k, rng), model: 1 } as DrumCfg;
      const x = renderDrum(cfg, 1, i % VEL_LAYERS, 0, SR);
      expect(x.every(Number.isFinite)).toBe(true);
      expect(peak(x)).toBeCloseTo(cfg.gain ?? 1, 3);
    }
  });
});
