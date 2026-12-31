import { describe, expect, it } from 'vitest';
import { defaultProject, migrate } from '../src/model';
import { cleanPump, DEFAULT_PUMP, drawPump, plainPump, PUMP_EDGE, PUMP_POINTS, PUMP_SHAPES, pumpOf, pumpPoints, shapeId, type Pump } from '../src/pump';
import { Store } from '../src/store/store';

const pump = (over: Partial<Pump> = {}): Pump => ({ ...DEFAULT_PUMP, ...over });
/** the gain at `t` on the lines between the points, from 1 before the first */
function at(points: { time: number; gain: number }[], t: number, start = 0) {
  let a = { time: start, gain: 1 };
  for (const b of points) { if (t <= b.time) return a.gain + ((b.gain - a.gain) * (t - a.time)) / (b.time - a.time || 1); a = b; }
  return a.gain;
}

describe('pump: points', () => {
  it('goes as deep as the amount and is open again at the end', () => {
    for (const s of PUMP_SHAPES) for (const amount of [0.3, 1]) {
      const pts = pumpPoints(2, amount, pump({ shape: s.shape }), 0.125);
      expect(Math.min(...pts.map((q) => q.gain)), s.id).toBeCloseTo(1 - amount, 1);
      expect(pts[pts.length - 1].gain, s.id).toBeCloseTo(1, 6);
      expect(pts[0].time).toBeCloseTo(2 + PUMP_EDGE, 9);
      pts.forEach((q, i) => i && expect(q.time).toBeGreaterThanOrEqual(pts[i - 1].time));
    }
  });
  it('lasts as many steps as it says, at any tempo', () => {
    for (const len of [2, 4, 8, 16]) for (const step of [0.08, 0.125, 0.3]) {
      const pts = pumpPoints(0, 1, pump({ len }), step);
      expect(pts[pts.length - 1].time).toBeCloseTo(len * step, 6);
    }
  });
  it('leaves out only points that lie on a line', () => {
    const p = pump();
    const pts = pumpPoints(0, 1, p, 0.125);
    expect(pts.length).toBeLessThan(PUMP_POINTS);
    p.shape.forEach((v, i) => i && expect(at(pts, (i / (PUMP_POINTS - 1)) * 0.5)).toBeCloseTo(v, 2));
  });
  it('a curve that ends shut opens after a kick, and runs into the next one on every beat', () => {
    const shape = PUMP_SHAPES[0].shape.map(() => 0.2);
    const kick = pumpPoints(0, 1, pump({ shape }), 0.125);
    expect(kick[kick.length - 1].gain).toBe(1);
    const beat = pumpPoints(0, 1, pump({ shape, by: 'beat' }), 0.125);
    expect(beat[beat.length - 1].gain).toBeCloseTo(0.2, 6);
  });
  it('amount 0 does nothing', () => expect(pumpPoints(0, 0, pump(), 0.1).every((q) => q.gain === 1)).toBe(true));
});

describe('pump: drawing', () => {
  it('follows the finger between two places and leaves the rest', () => {
    const flat = Array(PUMP_POINTS).fill(1);
    const d = drawPump(flat, { x: 0.25, y: 0 }, { x: 0.75, y: 0.5 });
    expect(d[0]).toBe(1);
    expect(d[32]).toBe(1);
    expect(d[8]).toBeCloseTo(0, 6);
    expect(d[16]).toBeCloseTo(0.25, 6);
    expect(d[24]).toBeCloseTo(0.5, 6);
    expect(drawPump(flat, { x: 0.75, y: 0.5 }, { x: 0.25, y: 0 })).toEqual(d);
    expect(drawPump(flat, { x: 0.5, y: 0.3 }, { x: 0.5, y: 0.3 })[16]).toBeCloseTo(0.3, 6);
  });
});

describe('pump: in a project', () => {
  it('a project without one stays without one', () => {
    expect(defaultProject().pump).toBeUndefined();
    expect('pump' in migrate(JSON.parse(JSON.stringify(defaultProject())))!).toBe(false);
  });
  it('is saved, and nonsense from a link is dropped or put in range', () => {
    const p = defaultProject();
    p.pump = pump({ by: 'beat', len: 8 });
    expect(migrate(JSON.parse(JSON.stringify(p)))!.pump).toEqual(p.pump);
    expect(cleanPump({ shape: [1, 2], len: 4, by: 'kick' })).toBeUndefined();
    expect(cleanPump('x')).toBeUndefined();
    expect(cleanPump({ shape: Array(PUMP_POINTS).fill(9), len: 5, by: 'moon' })).toEqual({ shape: Array(PUMP_POINTS).fill(1), len: 4, by: 'kick' });
  });
  it('one stroke is one undo', () => {
    const s = new Store();
    s.setPump(pump());
    for (let i = 0; i < 5; i++) s.setPump(pump({ shape: drawPump(DEFAULT_PUMP.shape, { x: 0, y: 0 }, { x: i / 5, y: 1 }) }), 'pump:1');
    expect(shapeId(s.get().pump)).toBeNull();
    s.undo();
    expect(shapeId(s.get().pump)).toBe('pump');
    s.undo();
    expect(s.get().pump).toBeUndefined();
  });
  it('the ready curves differ and are known by name', () => {
    for (const x of PUMP_SHAPES) expect(shapeId(pump({ shape: x.shape }))).toBe(x.id);
  });
});

describe('pump: a track with its own curve', () => {
  it('goes its own way, the others follow the project', () => {
    const s = new Store();
    s.setPump(pump({ len: 8 }));
    s.setPump(pump({ len: 2, by: 'beat' }), undefined, 5);
    expect(pumpOf(s.get(), 5)).toMatchObject({ len: 2, by: 'beat' });
    expect(pumpOf(s.get(), 4)).toMatchObject({ len: 8, by: 'kick' });
    s.setPump(undefined, undefined, 5);
    expect('pump' in s.get().tracks[5]).toBe(false);
    expect(pumpOf(s.get(), 5)).toMatchObject({ len: 8 });
    s.undo();
    expect(pumpOf(s.get(), 5)).toMatchObject({ len: 2 });
  });
  it('is saved with the track and cleaned', () => {
    const p = defaultProject();
    p.tracks[5].pump = pump({ len: 16 });
    (p.tracks[4] as { pump?: unknown }).pump = 'x';
    const q = migrate(JSON.parse(JSON.stringify(p)))!;
    expect(q.tracks[5].pump).toEqual(p.tracks[5].pump);
    expect('pump' in q.tracks[4]).toBe(false);
  });
  it('starts as the plain duck sounds', () => {
    const own = plainPump(0.18, 0.125);
    expect(own.shape[0]).toBe(0);
    expect(at(pumpPoints(0, 1, own, 0.125), 0.09)).toBeCloseTo(0.5, 1);
    expect(own.shape[32]).toBe(1);
  });
});
