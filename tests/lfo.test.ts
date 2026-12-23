import { describe, expect, it } from 'vitest';
import { cleanLfo, defaultLfo, LFO_RATES, LFO_SHAPES, lfoPoints, lfoTargets, wave } from '../src/lfo';
import { defaultDevice, DEVICE_DEFS } from '../src/devices';
import { SPACES, spaceImpulse } from '../src/engine/room';
import { crushCurve, softenCurve } from '../src/mixer';
import { defaultProject, type Lfo, MAX_LFOS, migrate } from '../src/model';
import { Store } from '../src/store/store';

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const lfo = (set: Partial<Lfo> = {}): Lfo => ({ id: 'a', on: true, target: 'pan', shape: 'sine', rate: 16, depth: 1, ...set });

describe('lfo wave', () => {
  it('stays in range and the smooth ones start from the middle', () => {
    for (const { id } of LFO_SHAPES) for (let x = 0; x < 1; x += 0.01) expect(Math.abs(wave(id, x, 'a', 3))).toBeLessThanOrEqual(1);
    expect(wave('sine', 0)).toBeCloseTo(0);
    expect(wave('triangle', 0)).toBeCloseTo(0);
    expect(wave('triangle', 0.25)).toBeCloseTo(1);
    expect(wave('triangle', 0.75)).toBeCloseTo(-1);
  });
  it('the random one differs from cycle to cycle and repeats exactly', () => {
    const run = () => Array.from({ length: 32 }, (_, c) => wave('random', 0, 'a', c));
    expect(run()).toEqual(run());
    expect(new Set(run()).size).toBe(32);
    expect(Math.min(...run())).toBeLessThan(-0.5);
    expect(Math.max(...run())).toBeGreaterThan(0.5);
  });
});

describe('lfo lines', () => {
  /** follows the points the way the audio clock does, two steps at a time */
  const at = (l: Lfo, step: number) => {
    let prev = 0;
    for (let from = 0; ; from += 2) {
      const pts = [{ at: 0, v: prev }, ...lfoPoints(l, from, 2, prev, 0.02)];
      const i = pts.findIndex((p) => from + p.at >= step - 1e-9);
      if (i >= 0) {
        if (i === 0) return pts[0].v;
        const [a, b] = [pts[i - 1], pts[i]];
        return a.v + ((b.v - a.v) * (step - from - a.at)) / (b.at - a.at);
      }
      prev = pts.at(-1)!.v;
    }
  };
  it('draw the wave at every rate and shape', () => {
    for (const { id } of LFO_SHAPES) for (const { steps } of LFO_RATES) {
      const l = lfo({ shape: id, rate: steps });
      for (const phase of [0.13, 0.31, 0.62, 0.87]) {
        const s = steps + phase * steps;
        expect(Math.abs(at(l, s) - wave(id, phase, 'a', 1)), `${id} ${steps} ${phase}`).toBeLessThan(0.08);
      }
    }
  });
  it('move forward in time and never jump at once', () => {
    for (const { id } of LFO_SHAPES) for (const { steps } of LFO_RATES) for (let from = 0; from < 130; from += 2) {
      let t = 0;
      for (const p of lfoPoints(lfo({ shape: id, rate: steps }), from, 2, 0.3, 0.02)) { expect(p.at).toBeGreaterThan(t); t = p.at; }
      expect(t).toBeCloseTo(2);
    }
  });
  it('the volume is only ever pulled down', () => {
    for (let s = 0; s < 64; s += 2) for (const p of lfoPoints(lfo({ target: 'vol', shape: 'triangle' }), s, 2, 0, 0.02)) {
      expect(p.v).toBeLessThanOrEqual(0);
      expect(p.v).toBeGreaterThanOrEqual(-1);
    }
  });
});

describe('lfos in a project', () => {
  it('are added on free targets, limited, edited in one undo step and removed', () => {
    const s = new Store();
    const a = s.addLfo(3)!;
    const b = s.addLfo(3)!;
    expect(s.addLfo(3)).toBeNull();
    expect(new Set(s.get().tracks[3].lfos!.map((l) => l.target)).size).toBe(MAX_LFOS);
    s.setLfo(3, a, { depth: 0.6 });
    s.setLfo(3, a, { depth: 0.9 });
    s.undo();
    expect(s.get().tracks[3].lfos![0].depth).toBe(0.4);
    s.removeLfo(3, a);
    s.removeLfo(3, b);
    expect('lfos' in s.get().tracks[3]).toBe(false);
  });
  it('a filter takes the LFO on its cutoff along when it goes', () => {
    const s = new Store();
    const f = s.addDevice(3, 'filter')!;
    s.addLfo(3, { target: `d:${f}.cutoff` });
    s.addLfo(3, { target: 'pan' });
    s.removeDevice(3, f);
    expect(s.get().tracks[3].lfos!.map((l) => l.target)).toEqual(['pan']);
  });
  it('survive saving; nonsense does not', () => {
    const p = copy(defaultProject());
    expect(migrate(copy(p))!.tracks.some((t) => 'lfos' in t)).toBe(false);
    const good = defaultLfo(p.tracks[3], 'x');
    p.tracks[3].lfos = [good, { ...good, target: 'd:gone.cutoff' }, { ...good, rate: 7 }];
    p.tracks[4].lfos = 'no' as never;
    const m = migrate(copy(p))!;
    expect(m.tracks[3].lfos).toEqual([good]);
    expect('lfos' in m.tracks[4]).toBe(false);
    expect(cleanLfo(p.tracks[3], { ...good, depth: 9 })!.depth).toBe(1);
  });
  it('every track has something to move', () => {
    for (const t of defaultProject().tracks) expect(lfoTargets(t).length).toBeGreaterThanOrEqual(2);
  });
});

describe('new effects', () => {
  it('a device saved before a setting existed gets the value that sounds as it did', () => {
    const p = copy(defaultProject());
    p.tracks[3].devices = [
      { id: 'r', kind: 'reverb', on: true, params: { decay: 2.53, mix: 0.3 } },
      { id: 'd', kind: 'delay', on: true, params: { time: 2, feedback: 0.4, mix: 0.3 } },
      { id: 'u', kind: 'later' as never, on: true, params: {} },
    ];
    const [r, d, ...rest] = migrate(p)!.tracks[3].devices;
    expect(rest).toEqual([]);
    expect(r.params).toMatchObject({ type: 0, decay: 2.53, mix: 0.3 });
    expect(d.params).toMatchObject({ mode: 0, tape: 0, damp: 18000, focus: 0 });
    expect(defaultDevice('reverb').params.type).toBe(1);
    for (const x of DEVICE_DEFS) for (const q of x.params) if (q.fresh !== undefined) {
      expect(q.fresh).toBeGreaterThanOrEqual(q.min);
      expect(q.fresh).toBeLessThanOrEqual(q.max);
    }
  });
  it('the spaces differ, end in silence, lose their top first and have two sides', () => {
    const sr = 16000;
    const energy = (x: Float32Array, a: number, b: number) => x.slice(a * sr, b * sr).reduce((s, v) => s + v * v, 0);
    for (const s of SPACES) {
      const [l, r] = spaceImpulse(sr, 2, s);
      expect(l.every(Number.isFinite)).toBe(true);
      expect(Math.abs(l.at(-1)!)).toBeLessThan(1e-4);
      expect(energy(l, 0.1, 0.4)).toBeGreaterThan(100 * energy(l, 1.4, 1.7));
      let same = 0;
      for (let i = 0; i < l.length; i++) same += l[i] * r[i];
      expect(Math.abs(same) / Math.sqrt(energy(l, 0, 2) * energy(r, 0, 2))).toBeLessThan(0.2);
    }
    // a plate is there at once, a hall takes its time
    const early = SPACES.map((s) => { const [l] = spaceImpulse(sr, 2, s); return energy(l, 0, 0.03) / energy(l, 0, 2); });
    expect(early[2]).toBeGreaterThan(early[1] * 3);
  });
  it('the curves are silent at silence, never louder than what comes in, and the crusher steps', () => {
    for (const c of [softenCurve(0, 4), softenCurve(1, 4)]) {
      expect(c[(c.length - 1) / 2]).toBe(0);
      c.forEach((v, i) => expect(Math.abs(v)).toBeLessThanOrEqual(Math.abs((2 * i) / (c.length - 1) - 1) + 1e-6));
    }
    expect(new Set(crushCurve(3, 4)).size).toBeLessThanOrEqual(33);
    expect(crushCurve(3, 4)[16384]).toBe(0);
  });
});
