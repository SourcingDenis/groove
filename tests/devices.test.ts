import { describe, expect, it } from 'vitest';
import { chainSignature, chainTailSeconds, clampParams, MAX_CHAIN_TAIL, DEVICE_DEFS, defaultDevice, formatParam, fromSlider, moveDevice, toSlider, defOf } from '../src/devices';
import { defaultProject, MAX_DEVICES, migrate } from '../src/model';
import { Store } from '../src/store/store';

describe('dub delay', () => {
  it('has a filtered feedback loop that is transparent by default, and the new long times', () => {
    const p = defaultDevice('delay', 'x').params;
    expect(p.damp).toBe(18000);
    expect(p.thin).toBe(20);
    expect(clampParams('delay', { time: 5 }).time).toBe(5);
    expect(clampParams('delay', { time: 9 }).time).toBe(5);
    // an old project's delay has no damp / thin: it gets the transparent defaults
    expect(clampParams('delay', { time: 1, feedback: 0.5, mix: 0.3 })).toMatchObject({ damp: 18000, thin: 20, time: 1 });
  });

  it('the longest repeat lasts longer than the shortest', () => {
    const d = (time: number) => ({ ...defaultDevice('delay', 'x'), params: { ...defaultDevice('delay', 'x').params, time, feedback: 0.6 } });
    const a = chainTailSeconds([d(0)], 120);
    const b = chainTailSeconds([d(5)], 120);
    expect(b).toBeGreaterThan(a);
  });
});

describe('device definitions', () => {
  it('every default sits inside its range', () => {
    for (const d of DEVICE_DEFS) for (const p of d.params) {
      expect(p.def).toBeGreaterThanOrEqual(p.min);
      expect(p.def).toBeLessThanOrEqual(p.max);
    }
  });
  it('defaultDevice fills every parameter and starts on', () => {
    const d = defaultDevice('comp');
    expect(Object.keys(d.params).sort()).toEqual(defOf('comp').params.map((p) => p.key).sort());
    expect(d.on).toBe(true);
  });
  it('clamps, snaps, fills and drops', () => {
    const c = clampParams('filter', { cutoff: 99999, q: 0.04, bogus: 1, type: 1.4 });
    expect(c).toEqual({ type: 1, cutoff: 18000, q: 0.5 });
    expect(clampParams('delay', {}).time).toBe(2);
  });
});

describe('chain order', () => {
  const a = defaultDevice('eq', 'a');
  const b = defaultDevice('sat', 'b');
  const c = defaultDevice('delay', 'c');
  it('moves one place and stops at the edges', () => {
    expect(moveDevice([a, b, c], 'a', 1).map((d) => d.id)).toEqual(['b', 'a', 'c']);
    expect(moveDevice([a, b, c], 'a', -1)).toEqual([a, b, c]);
    expect(moveDevice([a, b, c], 'c', 1)).toEqual([a, b, c]);
  });
  it('the signature follows membership and order, not settings', () => {
    expect(chainSignature([a, b])).not.toBe(chainSignature([b, a]));
    expect(chainSignature([a, b])).toBe(chainSignature([{ ...a, on: false, params: { low: 3 } }, b]));
  });
});

describe('sliders', () => {
  it('log sliders round-trip', () => {
    const p = defOf('filter').params[1];
    expect(fromSlider(p, 0)).toBe(40);
    expect(fromSlider(p, 1)).toBe(18000);
    expect(fromSlider(p, toSlider(p, 1000))).toBeCloseTo(1000, -1);
  });
  it('formats', () => {
    expect(formatParam(defOf('filter').params[1], 2500)).toBe('2.5 kHz');
    expect(formatParam(defOf('filter').params[0], 1)).toBe('HP');
    expect(formatParam(defOf('eq').params[0], 3)).toBe('+3 dB');
  });
});

describe('store: device chain', () => {
  it('adds, moves, toggles, edits and removes with undo', () => {
    const s = new Store();
    const a = s.addDevice(3, 'filter')!;
    const b = s.addDevice(3, 'sat')!;
    expect(s.get().tracks[3].devices.map((d) => d.kind)).toEqual(['filter', 'sat']);
    s.moveDevice(3, a, 1);
    expect(s.get().tracks[3].devices[1].id).toBe(a);
    s.toggleDevice(3, a);
    expect(s.get().tracks[3].devices[1].on).toBe(false);
    s.setDeviceParam(3, a, 'cutoff', 500);
    s.setDeviceParam(3, a, 'cutoff', 600);
    expect(s.get().tracks[3].devices[1].params.cutoff).toBe(600);
    s.undo(); // both drags were one step
    expect(s.get().tracks[3].devices[1].params.cutoff).toBe(2000);
    s.removeDevice(3, b);
    expect(s.get().tracks[3].devices.length).toBe(1);
  });
  it('is limited in length', () => {
    const s = new Store();
    for (let i = 0; i < MAX_DEVICES; i++) expect(s.addDevice(0, 'eq')).not.toBeNull();
    expect(s.addDevice(0, 'eq')).toBeNull();
  });
  it('projects saved before devices existed get an empty chain', () => {
    const old = JSON.parse(JSON.stringify(defaultProject()));
    for (const t of old.tracks) delete t.devices;
    expect(migrate(old)!.tracks.every((t) => t.devices.length === 0)).toBe(true);
  });
});

describe('chain tail', () => {
  const dev = (kind: Parameters<typeof defaultDevice>[0], params: Record<string, number> = {}) => {
    const d = defaultDevice(kind);
    d.params = { ...d.params, ...params };
    return d;
  };

  it('is nothing for an empty chain and for effects that stop with their input', () => {
    expect(chainTailSeconds([], 120)).toBe(0);
    expect(chainTailSeconds([dev('eq'), dev('sat'), dev('filter')], 120)).toBe(0);
  });

  it('a reverb rings for its tail setting', () => {
    expect(chainTailSeconds([dev('reverb', { decay: 4 })], 120)).toBeCloseTo(4.01);
  });

  it('delay repeats last until they are 60 dB down, longer when slower or with more feedback', () => {
    const fast = chainTailSeconds([dev('delay', { time: 0, feedback: 0.4 })], 120);
    const slow = chainTailSeconds([dev('delay', { time: 3, feedback: 0.4 })], 120);
    const more = chainTailSeconds([dev('delay', { time: 0, feedback: 0.7 })], 120);
    expect(fast).toBeCloseTo(0.125 * (Math.log(0.001) / Math.log(0.4)), 5);
    expect(slow).toBeGreaterThan(fast);
    expect(more).toBeGreaterThan(fast);
    // a slower tempo stretches the repeats
    expect(chainTailSeconds([dev('delay', { time: 0, feedback: 0.4 })], 60)).toBeGreaterThan(fast);
  });

  it('takes the longest effect and is capped', () => {
    expect(chainTailSeconds([dev('reverb', { decay: 2 }), dev('delay', { time: 3, feedback: 0.9 })], 60)).toBe(MAX_CHAIN_TAIL);
  });
});

describe('spectral delay and reverb', () => {
  it('old projects get transparent defaults for the new parameters', () => {
    expect(clampParams('delay', { time: 1, feedback: 0.5, mix: 0.3 })).toMatchObject({ focus: 0, drift: 0 });
    expect(clampParams('reverb', { decay: 3, mix: 0.4 })).toMatchObject({ lowcut: 20, highcut: 18000, bloomAmt: 0, predelay: 0.01, decay: 3 });
  });
  it('clamps the new ranges', () => {
    expect(clampParams('delay', { focus: 99, drift: 9 })).toMatchObject({ focus: 12, drift: 2 });
    expect(clampParams('reverb', { lowcut: 1, highcut: 99999, bloomAmt: -50 })).toMatchObject({ lowcut: 20, highcut: 18000, bloomAmt: -12 });
  });
  it('the reverb tail counts its pre-delay', () => {
    expect(chainTailSeconds([{ ...defaultDevice('reverb', 'r'), params: { ...defaultDevice('reverb', 'r').params, decay: 4, predelay: 0.2 } }], 120)).toBeCloseTo(4.2);
  });
});
