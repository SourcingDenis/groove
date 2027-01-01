import { describe, expect, it } from 'vitest';
import { clampParams, chainTailSeconds, defaultDevice, MAX_CHAIN_TAIL } from '../src/devices';
import { SpaceTank, type SpaceParams } from '../src/engine/spacetank';
import { defaultProject } from '../src/model';
import { SPACE_KEYS, SPACE_PRESETS, SPACE_START, spaceTail } from '../src/space';

const SR = 44100;
/** Runs `seconds` of the tank; `input` gives a sample, `set` may change the settings on the way. */
function run(seconds: number, p: Partial<SpaceParams>, input: (i: number) => number, set?: (t: number, p: SpaceParams) => void) {
  const tank = new SpaceTank(SR);
  const all = { ...SPACE_START, predelay: 0, lowcut: 20, ...p } as SpaceParams;
  const n = Math.ceil((seconds * SR) / 128) * 128;
  const out: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  const x = new Float32Array(128);
  for (let at = 0; at < n; at += 128) {
    for (let i = 0; i < 128; i++) x[i] = input(at + i);
    set?.(at / SR, all);
    tank.process(x, x, out[0].subarray(at, at + 128), out[1].subarray(at, at + 128), all);
  }
  return out;
}
let seed = 1;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
/** a burst of noise at the start */
const burst = (i: number) => (i < SR * 0.1 ? noise() * 0.5 : 0);
const rms = (x: Float32Array, from: number, to: number) => {
  let s = 0;
  for (let i = Math.floor(from * SR); i < to * SR; i++) s += x[i] * x[i];
  return Math.sqrt(s / ((to - from) * SR));
};
const db = (a: number, b: number) => 20 * Math.log10(a / b);
/** strength of one tone */
const tone = (x: Float32Array, hz: number, from: number, to: number) => {
  let re = 0, im = 0;
  for (let i = Math.floor(from * SR); i < to * SR; i++) { re += x[i] * Math.cos((2 * Math.PI * hz * i) / SR); im += x[i] * Math.sin((2 * Math.PI * hz * i) / SR); }
  return Math.hypot(re, im) / ((to - from) * SR);
};

describe('the tail of Space', () => {
  it('falls by 60 dB in the time it is set to', () => {
    for (const decay of [1.5, 4]) {
      const [l] = run(decay * 0.8, { decay, bass: 1, damp: 18000 }, burst);
      const a = decay * 0.2, b = decay * 0.7;
      const fall = (db(rms(l, a, a + 0.1), rms(l, b, b + 0.1)) / (b - a)) * decay;
      expect(fall, `${decay} s`).toBeGreaterThan(48);
      expect(fall, `${decay} s`).toBeLessThan(75);
    }
  });
  it('is about as loud whatever its length', () => {
    const level = (decay: number) => rms(run(2, { decay }, () => noise() * 0.3)[0], 1, 2);
    expect(Math.abs(db(level(8), level(1.5)))).toBeLessThan(5);
  });
  it('is wide: the two sides differ, and neither is louder', () => {
    const [l, r] = run(2, {}, burst);
    let c = 0;
    for (let i = SR / 2; i < l.length; i++) c += l[i] * r[i];
    expect(Math.abs(c / (rms(l, 0.5, 2) * rms(r, 0.5, 2) * SR * 1.5))).toBeLessThan(0.3);
    expect(Math.abs(db(rms(l, 0.3, 2), rms(r, 0.3, 2)))).toBeLessThan(2);
  });
  it('stays in bounds at every extreme, in every mode', () => {
    for (let mode = 0; mode < 4; mode++) {
      const [l, r] = run(6, { mode, decay: 60, bass: 2.5, damp: 18000, shimmer: 1, mod: 1, size: 1.5, era: 0 }, (i) => Math.sin(i * 0.05) * 0.9);
      let top = 0;
      for (const x of [l, r]) for (const v of x) top = Math.max(top, Number.isFinite(v) ? Math.abs(v) : Infinity);
      expect(top, String(mode)).toBeLessThan(4);
    }
  });
  it('held, it does not fade, and takes nothing in', () => {
    const [l] = run(9, { decay: 2 }, (i) => (i < SR * 0.5 ? noise() * 0.5 : i > SR * 4 ? noise() * 0.5 : 0), (t, p) => { p.freeze = t > 0.5 ? 1 : 0; });
    expect(Math.abs(db(rms(l, 8, 9), rms(l, 1, 2)))).toBeLessThan(3);
  });
  it('the octave climbs: an A gives an A above', () => {
    const a = (i: number) => (i < SR ? Math.sin((2 * Math.PI * 440 * i) / SR) * 0.5 : 0);
    const up = (shimmer: number) => { const [l] = run(3, { decay: 8, mod: 0, shimmer }, a); return tone(l, 880, 1.5, 3) / tone(l, 440, 1.5, 3); };
    expect(up(0.5)).toBeGreaterThan(20 * up(0));
  });
  it('makes way while the sound lasts', () => {
    const level = (duck: number) => rms(run(1.5, { duck }, () => noise() * 0.5)[0], 0.8, 1.5);
    expect(db(level(0), level(1))).toBeGreaterThan(12);
  });
  it('a change of type or size never leaps', () => {
    const jump = (x: Float32Array, from = 1) => { let j = 0; for (let i = Math.floor(from * SR); i < x.length; i++) j = Math.max(j, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2])); return j; };
    const low = (i: number) => Math.sin((2 * Math.PI * 110 * i) / SR) * 0.5;
    const still = jump(run(3, {}, low)[0]);
    const moved = jump(run(3, {}, low, (t, p) => { p.mode = t > 1.5 ? 1 : 0; p.size = t > 2.2 ? 0.5 : 1; })[0]);
    expect(moved).toBeLessThan(still * 4 + 0.003);
  });
});

describe('Space as a device', () => {
  it('sends every setting but the Mix to the audio thread', () => {
    expect([...SPACE_KEYS, 'mix'].sort()).toEqual(Object.keys(defaultDevice('space').params).sort());
  });
  it('its ready settings are within the ranges', () => {
    for (const x of SPACE_PRESETS) {
      const all = { ...SPACE_START, ...x.set };
      expect(clampParams('space', all), x.id).toEqual(all);
    }
  });
  it('an old chain and an export wait for its tail', () => {
    const d = defaultDevice('space', 's');
    const p = defaultProject();
    expect(spaceTail(p)).toBe(0);
    p.tracks[0].devices = [d];
    expect(spaceTail(p)).toBeCloseTo(2.8 * 1.2 + 0.02);
    d.params.decay = 60;
    expect(spaceTail(p)).toBe(20);
    expect(chainTailSeconds([d], 120)).toBe(MAX_CHAIN_TAIL);
    d.on = false;
    expect(spaceTail(p)).toBe(0);
  });
});
