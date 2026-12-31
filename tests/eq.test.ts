import { describe, expect, it } from 'vitest';
import { paramList } from '../src/automation';
import { clampParams, defaultDevice } from '../src/devices';
import { bandsOf, dbY, EQ_TYPES, eqDb, freqX, handleDb, handleSets, stagesOf, xFreq, yDb, type EqBand, type EqType } from '../src/eq';
import { migrate } from '../src/model';
import { Store } from '../src/store/store';

const one = (type: EqType, set: Partial<EqBand> = {}): EqBand[] => [{ n: 1, on: true, type, freq: 1000, gain: 0, q: 0.71, ...set }];
const db = (b: EqBand[], f: number) => eqDb(b, f);

describe('the curve of EQ Eight', () => {
  it('a new one changes nothing', () => {
    const bands = bandsOf(defaultDevice('eq8').params);
    expect(bands).toHaveLength(8);
    for (const f of [20, 100, 1000, 5000, 19000]) expect(db(bands, f)).toBeCloseTo(0, 6);
  });
  it('cuts fall by their slope and are 3 dB down at the point', () => {
    for (const steep of [12, 48] as const) {
      const low = one(`lowcut${steep}`), high = one(`highcut${steep}`);
      expect(db(low, 1000)).toBeCloseTo(-3, 0);
      expect(db(high, 1000)).toBeCloseTo(-3, 0);
      expect(db(low, 250) - db(low, 125)).toBeCloseTo(steep, 0);
      expect(db(low, 10000)).toBeCloseTo(0, 1);
      expect(db(high, 100)).toBeCloseTo(0, 1);
      expect(db(high, 4000)).toBeLessThan(-1.9 * steep);
    }
  });
  it('a peak has its gain at the point, a shelf on its side, a notch nothing left', () => {
    expect(db(one('peak', { gain: 6 }), 1000)).toBeCloseTo(6, 5);
    expect(db(one('peak', { gain: 6, q: 8 }), 2000)).toBeLessThan(0.2);
    expect(db(one('lowshelf', { gain: -9 }), 30)).toBeCloseTo(-9, 1);
    expect(db(one('lowshelf', { gain: -9 }), 15000)).toBeCloseTo(0, 1);
    expect(db(one('highshelf', { gain: 9 }), 18000)).toBeCloseTo(9, 1);
    expect(db(one('notch'), 1000)).toBeLessThan(-80);
  });
  it('leaves out bands that are off', () => {
    expect(db(one('peak', { gain: 12, on: false }), 1000)).toBe(0);
  });
  it('only the steep cuts take four filters', () => {
    expect(EQ_TYPES.map((t) => stagesOf(one(t)[0]).length)).toEqual([4, 1, 1, 1, 1, 1, 1, 4]);
  });
});

describe('the handles', () => {
  it('places and values go back and forth', () => {
    for (const f of [20, 440, 20000]) expect(xFreq(freqX(f))).toBeCloseTo(f, 6);
    expect(yDb(dbY(-7))).toBeCloseTo(-7, 9);
    for (const t of EQ_TYPES) expect(handleDb({ ...one(t)[0], ...handleSets(t, 5) })).toBeCloseTo(5, 9);
  });
  it('the handle of a cut lies on its curve', () => {
    for (const t of ['lowcut12', 'lowcut48', 'highcut12', 'highcut48'] as const) {
      const b = one(t, { q: 3 });
      expect(db(b, 1000)).toBeCloseTo(handleDb(b[0]), 1);
    }
  });
});

describe('EQ Eight in a project', () => {
  it('a handle that moves two knobs is one undo step', () => {
    const s = new Store();
    const id = s.addDevice(0, 'eq8')!;
    for (const x of [1, 2, 3]) s.setDeviceParams(0, id, { freq3: 300 + x, gain3: x });
    expect(s.get().tracks[0].devices[0].params).toMatchObject({ freq3: 303, gain3: 3 });
    s.undo();
    expect(s.get().tracks[0].devices[0].params).toMatchObject({ freq3: 350, gain3: 0 });
  });
  it('keeps its settings when saved and fills in what is missing', () => {
    const s = new Store();
    const id = s.addDevice(0, 'eq8')!;
    s.setDeviceParam(0, id, 'freq1', 150);
    const p = JSON.parse(JSON.stringify(s.get()));
    delete p.tracks[0].devices[0].params.q8;
    expect(migrate(p)!.tracks[0].devices[0].params).toMatchObject({ freq1: 150, q8: 0.71 });
    expect(clampParams('eq8', { freq1: 5, type1: 99 })).toMatchObject({ freq1: 20, type1: 7 });
  });
  it('a curve can drive every band, listed under its number', () => {
    const s = new Store();
    const id = s.addDevice(0, 'eq8')!;
    expect(paramList(s.get().tracks[0]).find((p) => p.id === `d:${id}.freq2`)).toMatchObject({ group: 'EQ Eight · 2', label: 'Frequency' });
  });
});
