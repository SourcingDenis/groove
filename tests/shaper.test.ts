import { describe, expect, it } from 'vitest';
import { groupOf, chainTailSeconds, clampParams, defaultDevice, defOf } from '../src/devices';
import { ShaperBox } from '../src/engine/shaperbox';
import { defaultProject, migrate } from '../src/model';
import { CELLS, cleanCurves, curveOf, drawCurve, flip, jumpOf, type LaneId, laneNo, LANES, mirror, presetOf, SHAPER_PRESETS, shapeOf, shapesOf, twice, valueAt } from '../src/shaper';
import { Store } from '../src/store/store';

const SR = 44100, STEP = 0.125;
const flat = (v: number) => Array(CELLS + 1).fill(v) as number[];
/** the lanes given, each over a round of 16 steps (2 s) unless `len` says otherwise */
function run(seconds: number, lanes: Partial<Record<LaneId, number[]>>, sound: (t: number) => number, set: Record<string, number> = {}, right = sound) {
  const p: Record<string, number> = { ...defaultDevice('shaper').params, on7: 0, step: STEP, run: 1, ...Object.fromEntries(LANES.map((_, i) => [`len${i + 1}`, 4])) };
  for (const k in lanes) p[`on${laneNo(k as LaneId)}`] = 1;
  Object.assign(p, set);
  const box = new ShaperBox(SR, LANES.map((l) => lanes[l.id] ?? flat(l.rest)));
  const n = Math.ceil((seconds * SR) / 128) * 128;
  const L = new Float32Array(n), R = new Float32Array(n), a = new Float32Array(128), b = new Float32Array(128), at = new Float32Array(128);
  for (let o = 0; o < n; o += 128) {
    for (let i = 0; i < 128; i++) { const t = (o + i) / SR; a[i] = sound(t); b[i] = right(t); at[i] = t / STEP; }
    box.process(a, b, L.subarray(o, o + 128), R.subarray(o, o + 128), at, p);
  }
  return { L, R };
}
const tone = (hz: number, g = 0.3) => (t: number) => g * Math.sin(2 * Math.PI * hz * t);
const rms = (x: Float32Array, a: number, b: number) => { let s = 0; const i = Math.floor(a * SR), j = Math.floor(b * SR); for (let k = i; k < j; k++) s += x[k] * x[k]; return Math.sqrt(s / (j - i)); };
const crossings = (x: Float32Array, a: number, b: number) => { let c = 0; for (let k = Math.floor(a * SR); k < b * SR; k++) if (x[k - 1] < 0 && x[k] >= 0) c++; return c / (b - a); };
const jolt = (x: Float32Array, a = 0.1) => { let m = 0; for (let k = Math.floor(a * SR); k < x.length; k++) m = Math.max(m, Math.abs(x[k] - 2 * x[k - 1] + x[k - 2])); return m; };

describe('the curves of Shaper', () => {
  it('all ready ones are whole and within the picture, and names are told apart', () => {
    for (const l of LANES) for (const s of shapesOf(l.id)) {
      expect(s.curve, s.id).toHaveLength(CELLS + 1);
      expect(s.curve.every((v) => v >= 0 && v <= 1), s.id).toBe(true);
    }
  });
  it('a step stands until its edge, a slope slides', () => {
    const gate = shapeOf('volume', 'gate'), up = shapeOf('volume', 'up');
    expect(valueAt(gate, 0.499, jumpOf('volume'))).toBe(1);
    expect(valueAt(gate, 0.501, jumpOf('volume'))).toBe(0);
    expect(valueAt(up, 0.3, jumpOf('volume'))).toBeCloseTo(0.3, 2);
  });
  it('small steps drawn on the grid are level too', () => {
    const c = drawCurve(flat(0.5), { x: 0.25, y: 0.55 }, { x: 0.3, y: 0.55 }, true);
    expect(valueAt(c, 0.249, jumpOf('volume'))).toBe(0.5);
    expect(valueAt(c, 0.251, jumpOf('volume'))).toBe(0.55);
  });
  it('the grid fills whole steps, and only those under the finger', () => {
    const c = drawCurve(flat(1), { x: 0.13, y: 0.2 }, { x: 0.14, y: 0.2 }, true);
    expect(c.slice(8, 12)).toEqual([0.2, 0.2, 0.2, 0.2]);
    expect(c[7]).toBe(1);
    expect(c[12]).toBe(1);
  });
  it('turned over twice, or backwards twice, it is itself; steps stay on the grid', () => {
    const c = shapeOf('volume', 'trance');
    expect(flip(flip(c))).toEqual(c);
    expect(mirror(mirror(c)).slice(0, CELLS)).toEqual(c.slice(0, CELLS));
    expect(mirror(c)[3]).toBe(mirror(c)[0]);
    expect(valueAt(twice(shapeOf('volume', 'up')), 0.75, 1)).toBeCloseTo(0.5, 1);
  });
});

describe('the sound of Shaper', () => {
  it('leaves the sound alone while the song stands, and when every curve rests', () => {
    const s = tone(220);
    const still = run(0.5, { volume: flat(0), pan: flat(1), time: flat(0) }, s, { run: 0 }).L;
    for (let i = 0; i < still.length; i++) expect(still[i]).toBe(Math.fround(s(i / SR)));
    const rest = run(1, Object.fromEntries(LANES.map((l) => [l.id, flat(l.rest)])), s).L;
    for (let i = 0; i < rest.length; i++) expect(Math.abs(rest[i] - s(i / SR))).toBeLessThan(1e-5);
  });
  it('volume follows its curve and does not click on a gate', () => {
    const { L } = run(2, { volume: shapeOf('volume', 'gate') }, tone(100));
    expect(rms(L, 0.5, 0.9)).toBeCloseTo(0.3 / Math.SQRT2, 2);
    expect(rms(L, 1.1, 1.9)).toBeLessThan(1e-4);
    expect(jolt(L)).toBeLessThan(0.02);
  });
  it('pan and width move the sides', () => {
    const p = run(1, { pan: flat(1) }, tone(200));
    expect(rms(p.L, 0.5, 0.9)).toBeLessThan(1e-4);
    expect(rms(p.R, 0.5, 0.9)).toBeGreaterThan(0.2);
    const w = run(1, { width: flat(0) }, tone(200), {}, tone(330));
    for (let i = SR / 2; i < SR; i++) expect(Math.abs(w.L[i] - w.R[i])).toBeLessThan(1e-4);
  });
  it('the filter closes from above or from below', () => {
    const hi = tone(3000), lo = tone(60);
    expect(rms(run(1, { filter: flat(0.35) }, hi).L, 0.5, 0.9)).toBeLessThan(0.01);
    expect(rms(run(1, { filter: flat(0.35) }, lo).L, 0.5, 0.9)).toBeGreaterThan(0.15);
    expect(rms(run(1, { filter: flat(0.35) }, lo, { cut: 1 }).L, 0.5, 0.9)).toBeLessThan(0.01);
    expect(rms(run(1, { filter: flat(0.35) }, hi, { cut: 1 }).L, 0.5, 0.9)).toBeGreaterThan(0.15);
  });
  it('drive adds overtones and stays within reach, crush loses highs of time', () => {
    const d = run(1, { drive: flat(1) }, tone(200)).L;
    expect(rms(d, 0.5, 0.9)).toBeGreaterThan(0.15);
    expect(Math.max(...d.subarray(SR / 2, SR))).toBeLessThan(1);
    const c = run(1, { crush: flat(1) }, tone(200)).L;
    expect(new Set(c.subarray(SR / 2, SR / 2 + 2000)).size).toBeLessThan(120);
  });
  it('time at half speed is an octave down, a full slope stands still, stairs repeat', () => {
    expect(crossings(run(2, { time: shapeOf('time', 'half') }, tone(400)).L, 0.3, 1.8)).toBeCloseTo(200, -1);
    const still = run(2, { time: shapeOf('volume', 'down') }, tone(400)).L;
    expect(crossings(still, 0.5, 1.8)).toBeLessThan(5);
    // a click at 0.1 s comes back at every quarter of the round
    const s = run(2, { time: shapeOf('time', 'st4') }, (t) => (t > 0.1 && t < 0.11 ? 0.5 : 0)).L;
    for (const at of [0.1, 0.6, 1.1, 1.6]) expect(rms(s, at, at + 0.01), String(at)).toBeGreaterThan(0.3);
    expect(rms(s, 0.7, 1.05)).toBeLessThan(0.01);
  });
  it('time does not click where it jumps', () => {
    expect(jolt(run(4, { time: shapeOf('time', 'st8') }, tone(100)).L)).toBeLessThan(0.02);
  });
  it('keeps the lows out of it when asked', () => {
    const { L, R } = run(1, { pan: flat(1) }, tone(40), { keep: 400 });
    expect(rms(L, 0.5, 0.9) / rms(R, 0.5, 0.9)).toBeGreaterThan(0.8);
  });
  it('half the mix is half the change', () => {
    expect(rms(run(1, { volume: flat(0) }, tone(200), { mix: 0.5 }).L, 0.5, 0.9)).toBeCloseTo(0.15 / Math.SQRT2, 2);
  });
  it('stays finite with everything at the extreme', () => {
    const all = Object.fromEntries(LANES.map((l) => [l.id, shapesOf(l.id)[4].curve]));
    const { L, R } = run(3, all, (t) => 2 * Math.sin(2 * Math.PI * 90 * t) + Math.sin(9000 * t), { res: 1, keep: 100 });
    for (const x of [L, R]) for (let i = 0; i < x.length; i++) if (!(Math.abs(x[i]) < 20)) throw new Error(`${i}: ${x[i]}`);
  });
});

describe('Shaper in a project', () => {
  it('a drawn curve is kept, undone in one step, and a broken one is dropped', () => {
    const s = new Store();
    const id = s.addDevice(3, 'shaper')!;
    const at = () => s.get().tracks[3].devices.find((d) => d.id === id)!;
    s.setDeviceCurves(3, id, { pan: flat(0.2) }, { on6: 1 }, 'shaper:1');
    s.setDeviceCurves(3, id, { pan: flat(0.3) }, {}, 'shaper:1');
    expect(curveOf(at(), 'pan')[5]).toBe(0.3);
    expect(at().params.on6).toBe(1);
    expect(migrate(JSON.parse(JSON.stringify(s.get())))!.tracks[3].devices[0].curves!.pan[5]).toBe(0.3);
    s.undo();
    expect(at().curves).toBeUndefined();
    expect(cleanCurves({ pan: [1, 2], volume: flat(7), foo: flat(0) })).toEqual({ volume: flat(1) });
    expect(cleanCurves({ pan: [NaN] })).toBeUndefined();
  });
  it('the ready settings are within the ranges and switch off what they do not use', () => {
    for (const p of SHAPER_PRESETS) {
      const { params, curves } = presetOf(p);
      const all = { ...defaultDevice('shaper').params, ...params };
      expect(clampParams('shaper', all), p.id).toEqual(all);
      LANES.forEach((l, i) => expect(!!params[`on${i + 1}`], `${p.id} ${l.id}`).toBe(l.id in curves));
    }
  });
  it('a curve in time says which lane it is about, and Time leaves a tail', () => {
    const def = defOf('shaper');
    expect(groupOf(def, def.params.find((p) => p.key === 'amt4')!)).toMatch(/Filter|Фільтр/);
    const d = defaultDevice('shaper');
    expect(chainTailSeconds([d], 120)).toBe(0);
    Object.assign(d.params, { on1: 1, len1: 4 });
    expect(chainTailSeconds([d], 120)).toBeCloseTo(2);
    expect(defaultProject().tracks.every((t) => t.devices.every((x) => !x.curves))).toBe(true);
  });
});
