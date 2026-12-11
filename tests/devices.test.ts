import { describe, expect, it } from 'vitest';
import { chainSignature, clampParams, DEVICE_DEFS, defaultDevice, formatParam, fromSlider, moveDevice, toSlider, defOf } from '../src/devices';
import { defaultProject, MAX_DEVICES, migrate } from '../src/model';
import { Store } from '../src/store/store';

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
