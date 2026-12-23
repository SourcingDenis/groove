import { describe, expect, it } from 'vitest';
import { acidState, renderAcid, SNAP, type AcidSpec } from '../src/engine/acid';
import { isTone, MAX_TONE, renderTone, rootOf, TONE_LAYERS, toneLayer, type ToneCfg } from '../src/engine/tones';
import { harmonics } from '../src/engine/synth';
import { MAX_DECAY_STRETCH, PRESETS, ringSeconds } from '../src/presets';

const SR = 44100;
const TONES = (['bell', 'chord', 'lead', 'bass'] as const).flatMap((k) => PRESETS[k].filter((p) => isTone(p.config)).map((p) => ({ name: `${k}/${p.id}`, cfg: p.config as ToneCfg })));
const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const level = (x: Float32Array, f: number, a = 0, b = x.length) => {
  let re = 0, im = 0;
  for (let n = a; n < b; n++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (n - a)) / (b - a));
    re += w * x[n] * Math.cos((2 * Math.PI * f * n) / SR);
    im += w * x[n] * Math.sin((2 * Math.PI * f * n) / SR);
  }
  return Math.hypot(re, im) / (b - a);
};
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

describe('struck and plucked tones', () => {
  it('there are bells and strings, and the old bells stay on the plain synth', () => {
    expect(TONES.length).toBeGreaterThanOrEqual(8);
    for (const id of ['bell', 'marimba', 'glass']) expect(isTone(PRESETS.bell.find((p) => p.id === id)!.config)).toBe(false);
  });

  it.each(TONES)('$name: finite, full level, silent at the end, no longer than the voice is kept', ({ cfg }) => {
    for (const midi of [12, 24, 60, 105, 114]) for (const stretch of [0.25, MAX_DECAY_STRETCH]) {
      for (const x of renderTone(cfg, midi, TONE_LAYERS - 1, stretch, SR)) {
        expect(x.every(Number.isFinite)).toBe(true);
        expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-6);
        expect(x.length / SR).toBeLessThanOrEqual(Math.min(MAX_TONE + 0.01, ringSeconds(cfg) + 0.01));
      }
      expect(Math.max(...renderTone(cfg, midi, TONE_LAYERS - 1, stretch, SR).map(peak))).toBeCloseTo(1, 3);
    }
  });

  it.each(TONES)('$name: in tune within a few cents over the keyboard', ({ cfg }) => {
    const [lo, hi] = cfg.kind === 'bass' ? [28, 52] : [48, 84];
    for (let m = lo; m <= hi; m += 6) {
      const [x] = renderTone(cfg, m, TONE_LAYERS - 1, 1, SR);
      const n = Math.min(x.length, 16000);
      let best = 0, at = 0;
      for (let c = -40; c <= 40; c += 2) {
        const v = level(x, hz(m) * 2 ** (c / 1200), 400, n);
        if (v > best) { best = v; at = c; }
      }
      expect(Math.abs(at), `note ${m}`).toBeLessThanOrEqual(6);
    }
  });

  it('notes in between are played from the nearest computed one', () => {
    for (let m = 21; m <= 108; m++) expect(Math.abs(rootOf(m) - m)).toBeLessThanOrEqual(1);
    expect([0, 0.3, 0.7, 1].map(toneLayer)).toEqual([0, 0, 1, 1]);
  });
});

describe('the acid machine', () => {
  const spec: AcidSpec = { square: false, cutoff: 700, octaves: 0, resonance: 0, decay: 0.3, drive: 0 };
  const run = (s: AcidSpec, midi = 33) => renderAcid(s, acidState(midi), midi, 0.4, 20000, 22050, SR);

  it('is finite and never louder than full scale, whatever the knobs', () => {
    for (const resonance of [0, 0.5, 1, 1.1]) for (const drive of [0, 1]) for (const midi of [16, 40, 84]) for (const cutoff of [60, 1000, 6000]) {
      const { out } = run({ ...spec, resonance, drive, cutoff, octaves: 5 }, midi);
      expect(out.every(Number.isFinite)).toBe(true);
      expect(peak(out)).toBeLessThanOrEqual(1.2);
    }
  });

  it('resonance lifts the partials at the cutoff over the note itself', () => {
    const at = (r: number) => { const { out } = run({ ...spec, resonance: r }); return level(out, 55 * 13, 4000, 19000) / level(out, 55, 4000, 19000); };
    expect(at(1)).toBeGreaterThan(at(0) * 5);
  });

  it('goes on from a saved state without a step: cut anywhere, the sound is the same', () => {
    const s = { ...spec, resonance: 1, drive: 0.5, octaves: 3 };
    const whole = run(s);
    const k = 100;
    const rest = renderAcid(s, whole.states[k], 33, 0.4, 20000 - k * SNAP, 2000, SR);
    // only the slow sag of the level starts anew
    for (let i = 0; i < 200; i++) expect(Math.abs(rest.out[i] - whole.out[k * SNAP + i])).toBeLessThan(0.08);
  });

  it('a slide reaches the new note', () => {
    const a = renderAcid(spec, acidState(33), 33, 0.4, 1e9, 6400, SR);
    const b = renderAcid(spec, a.states[a.states.length - 1], 45, 0.4, 1e9, 22050, SR);
    expect(level(b.out, hz(45), 8000, 22050)).toBeGreaterThan(level(b.out, hz(33), 8000, 22050) * 20);
  });
});

it('the waves a note can start from are a little quieter than a saw: their harmonics sit where the ear is keenest', () => {
  const power = (o: Parameters<typeof harmonics>[0]) => { const { real, imag } = harmonics(o, 0.2); return real.reduce((s, v, i) => s + v * v + imag[i] ** 2, 0); };
  for (const t of ['growl', 'vowel'] as const) expect(power(t) / power('sawtooth')).toBeCloseTo(0.5, 1);
});
