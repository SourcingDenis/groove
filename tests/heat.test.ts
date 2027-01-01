import { describe, expect, it } from 'vitest';
import { clampParams, defaultDevice, fillParams } from '../src/devices';
import { HEAT_PRESETS, HEAT_RANGE, HEATS, heatGain, heatMakeup, heatPicture, heatTable, thumpHz, WARMTHS } from '../src/heat';

const all = [...HEATS, WARMTHS[2]];
/** share of harmonic `k` in a sine of level `a` after the curve */
function harmonic(f: (x: number) => number, a: number, k: number) {
  const N = 512;
  const bin = (h: number) => {
    let re = 0, im = 0;
    for (let i = 0; i < N; i++) { const w = (2 * Math.PI * i) / N, y = f(a * Math.sin(w)); re += y * Math.cos(h * w); im += y * Math.sin(h * w); }
    return Math.hypot(re, im);
  };
  return bin(k) / bin(1);
}

describe('heat: curves', () => {
  it('pass quiet sound as it is, keep silence silent and level off', () => {
    for (const h of all) {
      expect(h.curve(0)).toBeCloseTo(0, 12);
      expect(h.curve(0.001) / 0.001, h.id).toBeCloseTo(1, 1);
      expect(h.curve(-0.001) / -0.001, h.id).toBeCloseTo(1, 1);
      for (let x = -HEAT_RANGE; x <= HEAT_RANGE; x += 0.05) expect(Math.abs(h.curve(x)), h.id).toBeLessThanOrEqual(1.51);
      expect(Math.abs(h.curve(HEAT_RANGE) - h.curve(HEAT_RANGE * 0.9)), h.id).toBeLessThan(0.01);
    }
  });
  it('have no jumps', () => {
    for (const h of all) for (let x = -4; x < 4; x += 0.01) expect(Math.abs(h.curve(x + 0.01) - h.curve(x)), h.id).toBeLessThan(0.02);
  });
  it('differ in character: tubes and transistors are uneven, the console and the pentode are not', () => {
    const second = Object.fromEntries(all.map((h) => [h.id, harmonic(h.curve, 1.5, 2)]));
    expect(second.triode).toBeGreaterThan(second.tape);
    expect(second.transistor).toBeGreaterThan(0.05);
    expect(second.tape).toBeGreaterThan(0.01);
    for (const id of ['console', 'pentode', 'clip']) expect(second[id]).toBeLessThan(1e-9);
    expect(harmonic(HEATS[4].curve, 2, 3)).toBeGreaterThan(harmonic(HEATS[0].curve, 2, 3));
  });
  it('the table is the curve, with silence exactly zero', () => {
    for (const h of all) {
      const t = heatTable(h);
      expect(t[(t.length - 1) / 2]).toBeCloseTo(0, 9);
      expect(t[t.length - 1]).toBeCloseTo(h.curve(HEAT_RANGE), 5);
      expect(heatTable(h)).toBe(t);
    }
  });
});

describe('heat: loudness', () => {
  it('turns down more the harder it is driven, and leaves an undriven sound alone', () => {
    for (const h of all) {
      expect(heatMakeup(h, 0), h.id).toBeCloseTo(1, 0);
      let last = 2;
      for (const d of [0, 6, 12, 20, 30]) { const m = heatMakeup(h, d); expect(m, h.id).toBeLessThan(last); last = m; }
    }
  });
  it('Push adds 20 dB', () => expect(heatGain(0.5, true) - heatGain(0.5)).toBe(20));
  it('the picture fills its height', () => {
    for (const h of all) expect(Math.max(...heatPicture(h, 18).map(Math.abs))).toBeCloseTo(1, 9);
  });
});

describe('saturator', () => {
  it('a saved one keeps its old curve, a new one is warm', () => {
    expect(fillParams('sat', { drive: 0.4, out: 0, mix: 1 }).type).toBe(0);
    expect(defaultDevice('sat').params.type).toBe(1);
  });
});

describe('heat: thump, steep cut and ready settings', () => {
  it('a saved drive from before gets both switched off', () => {
    const { thump: _t, steep: _s, ...old } = defaultDevice('heat').params;
    expect(fillParams('heat', old)).toMatchObject({ thump: 0, steep: 0 });
  });
  it('Thump follows the low cut but stays where it is heard', () => {
    expect(thumpHz(20)).toBe(50);
    expect(thumpHz(200)).toBe(250);
  });
  it('the ready settings are within the ranges and leave the Level alone', () => {
    for (const x of HEAT_PRESETS) {
      expect(x.set, x.id).not.toHaveProperty('out');
      const all = { ...defaultDevice('heat').params, ...x.set };
      expect(clampParams('heat', all), x.id).toEqual(all);
    }
  });
});
