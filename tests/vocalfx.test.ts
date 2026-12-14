import { describe, expect, it } from 'vitest';
import { applyPreset, defaultChain, FX, peak, pitchShift, renderVocal, rms, sanitize, tailSeconds, VOCAL_PRESETS, vocode, Biquad } from '../src/lab/vocalfx';
import { mulberry32 } from '../src/lab/genome';

const SR = 22050;
/** a stand-in for a voice: a few harmonics of a falling pitch, with a syllable-like amplitude wobble */
const voice = (sec: number) => Float32Array.from({ length: Math.round(sec * SR) }, (_, i) => {
  const t = i / SR;
  const f = 180 - 30 * t;
  let s = 0;
  for (let h = 1; h <= 8; h++) s += Math.sin(2 * Math.PI * f * h * t) / h;
  return s * 0.25 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 3 * t)) ** 0.5;
});
const sine = (hz: number, sec: number) => Float32Array.from({ length: Math.round(sec * SR) }, (_, i) => Math.sin((2 * Math.PI * hz * i) / SR));
/** energy of x near `hz` via a narrow band-pass */
function energyAt(x: Float32Array, hz: number) {
  const b = new Biquad('bp', hz, 20, SR);
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = b.process(x[i]);
  return rms(y);
}
const finite = (x: Float32Array) => x.every(Number.isFinite);

describe('chain settings', () => {
  it('sanitize clamps, fills gaps and ignores junk', () => {
    const c = sanitize({ delay: { on: true, params: { time: 99999, feedback: -3, mix: NaN } }, bogus: { on: true } } as never);
    expect(c.delay.on).toBe(true);
    expect(c.delay.params.time).toBe(900);
    expect(c.delay.params.feedback).toBe(0);
    expect(c.delay.params.mix).toBe(defaultChain().delay.params.mix);
    expect(c.vocoder.on).toBe(false);
  });
  it('every preset yields in-range parameters', () => {
    for (const p of VOCAL_PRESETS) {
      const c = applyPreset(p);
      for (const s of FX) for (const k of s.params) {
        const v = c[s.id].params[k.key];
        expect(v).toBeGreaterThanOrEqual(k.min);
        expect(v).toBeLessThanOrEqual(k.max);
      }
    }
  });
});

describe('effects', () => {
  it('pitch shift changes length and frequency by the interval', () => {
    const x = sine(440, 1);
    const up = pitchShift(x, 12);
    expect(up.length).toBeCloseTo(x.length / 2, -1);
    expect(energyAt(up, 880)).toBeGreaterThan(energyAt(up, 440) * 5);
    expect(pitchShift(x, 0)).toBe(x);
  });

  it('vocoder imposes the carrier note on the voice and keeps its loudness', () => {
    const x = voice(1.5);
    const y = vocode(x, SR, { note: 57, chord: 0, bands: 20, hiss: 0, mix: 1 }); // A3 = 220 Hz
    expect(finite(y)).toBe(true);
    expect(rms(y) / rms(x)).toBeGreaterThan(0.5);
    expect(rms(y) / rms(x)).toBeLessThan(2);
    // energy sits on the carrier's harmonics (220, 440), not between them (330)
    const on = energyAt(y, 440);
    const between = energyAt(y, 330);
    expect(on).toBeGreaterThan(between * 1.5);
  });

  it('vocoder follows the voice: silence in, silence out', () => {
    const x = voice(1);
    const gap = new Float32Array(SR * 2);
    gap.set(x, 0);
    const y = vocode(gap, SR, { note: 48, chord: 2, bands: 16, hiss: 0.5, mix: 1 });
    expect(rms(y.subarray(SR * 1.5))).toBeLessThan(rms(y.subarray(0, SR)) * 0.05);
  });

  it('low-pass removes highs, high-pass removes lows', () => {
    const x = Float32Array.from(sine(200, 1), (v, i) => v + Math.sin((2 * Math.PI * 5000 * i) / SR));
    const lp = renderVocal(x, SR, { filter: { on: true, params: { kind: 0, cutoff: 800, q: 0.7, wobble: 0 } } })[0];
    expect(energyAt(lp, 200)).toBeGreaterThan(energyAt(lp, 5000) * 20);
    const hp = renderVocal(x, SR, { filter: { on: true, params: { kind: 1, cutoff: 2000, q: 0.7, wobble: 0 } } })[0];
    expect(energyAt(hp, 5000)).toBeGreaterThan(energyAt(hp, 200) * 20);
  });

  it('echo repeats the signal after the delay time', () => {
    const x = new Float32Array(SR);
    x[0] = 1;
    const out = renderVocal(x, SR, { delay: { on: true, params: { time: 100, feedback: 0.5, mix: 1 } } })[0];
    const at = Math.round(0.1 * SR);
    expect(Math.abs(out[at])).toBeGreaterThan(Math.abs(out[at - 50]) * 0.3 + 0.1);
    expect(Math.abs(out[at])).toBeGreaterThan(Math.abs(out[2 * at]) * 1.5);
  });

  it('reverb gives a decaying tail, wider than the input, stable at the largest size', () => {
    const x = new Float32Array(SR);
    const r = mulberry32(2);
    for (let i = 0; i < 2000; i++) x[i] = (r() * 2 - 1) * 0.5;
    const out = renderVocal(x, SR, { reverb: { on: true, params: { size: 1, damp: 0.2, mix: 1 } } });
    expect(finite(out[0]) && finite(out[1])).toBe(true);
    expect(out[0].length).toBeGreaterThan(x.length + SR); // tail added
    const early = rms(out[0].subarray(SR * 0.5, SR));
    const late = rms(out[0].subarray(SR * 2.5, SR * 3));
    expect(early).toBeGreaterThan(0.001);
    expect(late).toBeLessThan(early);
    // left and right are not identical
    let diff = 0;
    for (let i = 0; i < out[0].length; i++) diff += Math.abs(out[0][i] - out[1][i]);
    expect(diff).toBeGreaterThan(0.1);
  });

  it('robot (ring mod) puts energy at the sidebands', () => {
    const out = renderVocal(sine(440, 1), SR, { robot: { on: true, params: { freq: 100, mix: 1 } } })[0];
    expect(energyAt(out, 340) + energyAt(out, 540)).toBeGreaterThan(energyAt(out, 440) * 5);
  });
});

describe('renderVocal', () => {
  it('with nothing on, returns the take at -1 dBFS in two equal channels', () => {
    const x = voice(1);
    const [l, r] = renderVocal(x, SR, {});
    expect(l.length).toBe(x.length);
    expect(r.length).toBe(x.length);
    expect(peak(l)).toBeCloseTo(0.89, 2);
  });
  it('every preset renders finite, non-silent, never clipping audio', () => {
    const x = voice(1);
    for (const p of VOCAL_PRESETS) {
      const [l, r] = renderVocal(x, SR, applyPreset(p));
      expect(finite(l) && finite(r), p.id).toBe(true);
      expect(peak(l), p.id).toBeGreaterThan(0.5);
      expect(peak(l), p.id).toBeLessThanOrEqual(0.9);
      expect(l.length, p.id).toBeGreaterThan(0);
    }
  });
  it('is deterministic and does not modify its input', () => {
    const x = voice(0.5);
    const copy = Float32Array.from(x);
    const chain = applyPreset(VOCAL_PRESETS[1]);
    const a = renderVocal(x, SR, chain)[0];
    const b = renderVocal(x, SR, chain)[0];
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(x)).toEqual(Array.from(copy));
  });
  it('silence stays silent and finite', () => {
    const [l] = renderVocal(new Float32Array(SR), SR, applyPreset(VOCAL_PRESETS[2]));
    expect(finite(l)).toBe(true);
    expect(peak(l)).toBeLessThan(1e-3);
  });
  it('tail length follows echo and reverb settings', () => {
    expect(tailSeconds(defaultChain())).toBe(0);
    const c = defaultChain();
    c.reverb.on = true;
    expect(tailSeconds(c)).toBeGreaterThan(1);
    c.delay.on = true;
    expect(tailSeconds(c)).toBeLessThanOrEqual(6);
  });
});
