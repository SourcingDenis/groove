import { describe, expect, it } from 'vitest';
import { activeValues, denorm, findParam, movePoint, norm, nearestPoint, paramList, removePoint, setPoint, snapT, valueAt, withAutomation } from '../src/automation';
import { defaultDevice } from '../src/devices';
import { defaultProject } from '../src/model';
import { Store } from '../src/store/store';

const pts = [{ t: 0, v: 0 }, { t: 4, v: 1 }];

describe('curve maths', () => {
  it('interpolates, holds at the ends, empty is null', () => {
    expect(valueAt(pts, 2)).toBeCloseTo(0.5);
    expect(valueAt(pts, -1)).toBe(0);
    expect(valueAt(pts, 9)).toBe(1);
    expect(valueAt([], 1)).toBeNull();
  });
  it('setPoint keeps order and replaces on the same t', () => {
    const a = setPoint(pts, 2, 0.3);
    expect(a.map((p) => p.t)).toEqual([0, 2, 4]);
    expect(setPoint(a, 2, 0.9).find((p) => p.t === 2)!.v).toBe(0.9);
    expect(setPoint(a, 2, 0.9)).toHaveLength(3);
  });
  it('movePoint and removePoint', () => {
    expect(movePoint(pts, 0, 5, 2).map((p) => p.t)).toEqual([4, 5]);
    expect(removePoint(pts, 0)).toEqual([{ t: 4, v: 1 }]);
    expect(nearestPoint(pts, 3.6, 0.5)).toBe(1);
    expect(nearestPoint(pts, 2, 0.5)).toBe(-1);
  });
  it('snaps to half steps inside the clip', () => {
    expect(snapT(1.3, 16)).toBe(1.5);
    expect(snapT(-2, 16)).toBe(0);
    expect(snapT(40, 16)).toBe(16);
  });
  it('norm and denorm round trip, log for frequencies', () => {
    const p = { id: 'x', label: 'x', group: 'g', min: 40, max: 18000, step: 1, log: true };
    expect(norm(p, 40)).toBe(0);
    expect(norm(p, 18000)).toBeCloseTo(1);
    expect(denorm(p, norm(p, 1000))).toBeCloseTo(1000, -1);
    const q = { id: 'y', label: 'y', group: 'g', min: -60, max: 6, step: 0.5 };
    expect(denorm(q, 0.5)).toBe(-27);
  });
});

describe('active values', () => {
  it('wraps the target to the clip start on the last step', () => {
    const p = defaultProject();
    p.patterns[0].auto = [{ track: 3, param: 'vol', points: [{ t: 0, v: -40 }, { t: 15, v: 0 }] }];
    const [mid] = activeValues(p.patterns[0], 3, 7, 16);
    expect(mid.v1).toBeGreaterThan(mid.v0);
    const [last] = activeValues(p.patterns[0], 3, 15, 16);
    expect(last.v0).toBe(0);
    expect(last.v1).toBe(-40);
    expect(activeValues(p.patterns[0], 2, 0, 16)).toEqual([]);
  });
  it('leads on into what the song plays next, and comes to its end when that is nothing', () => {
    const p = defaultProject();
    p.patterns[0].auto = [{ track: 3, param: 'vol', points: [{ t: 0, v: -40 }, { t: 16, v: 0 }] }];
    expect(activeValues(p.patterns[0], 3, 15, 16, () => -6)[0].v1).toBe(-6);
    expect(activeValues(p.patterns[0], 3, 15, 16, () => undefined)[0].v1).toBe(0);
  });
});

describe('param list', () => {
  it('lists mixer, macros and each device', () => {
    const p = defaultProject();
    const t = p.tracks[3];
    const d = defaultDevice('filter', 'fx1');
    t.devices.push(d);
    const ids = paramList(t).map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['vol', 'pan', 'sendA', 'sendB', 'tone', 'd:fx1.cutoff', 'd:fx1.q']));
    expect(findParam(t, 'd:fx1.cutoff')!.log).toBe(true);
    expect(findParam(t, 'nope')).toBeUndefined();
  });
  it('withAutomation lays values over a copy', () => {
    const t = defaultProject().tracks[3];
    t.devices.push(defaultDevice('filter', 'fx1'));
    const e = withAutomation(t, [{ param: 'vol', v: -9 }, { param: 'tone', v: 0.2 }, { param: 'd:fx1.cutoff', v: 500 }]);
    expect(e.vol).toBe(-9);
    expect(e.params.tone).toBe(0.2);
    expect(e.devices[0].params.cutoff).toBe(500);
    expect(t.params.tone).not.toBe(0.2);
  });
});

describe('store curves', () => {
  it('creates, edits, undoes and clears a curve', () => {
    const s = new Store();
    s.setEnvPoint(0, 3, 'vol', 0, -30);
    s.setEnvPoint(0, 3, 'vol', 8, 0, 'x');
    expect(s.get().patterns[0].auto![0].points).toHaveLength(2);
    s.moveEnvPoint(0, 3, 'vol', 1, 10, -6);
    expect(s.get().patterns[0].auto![0].points[1]).toEqual({ t: 10, v: -6 });
    s.undo();
    s.undo();
    expect(s.get().patterns[0].auto![0].points.length).toBeLessThan(2);
    s.clearEnv(0, 3, 'vol');
    s.setEnvPoint(0, 3, 'vol', 4, -20);
    s.removeEnvPoint(0, 3, 'vol', 0);
    expect(s.get().patterns[0].auto).toEqual([]);
    s.setEnvPoint(0, 3, 'pan', 2, 0.5);
    s.clearEnv(0, 3, 'pan');
    expect(s.get().patterns[0].auto).toEqual([]);
  });
  it('clamps values and ignores unknown parameters', () => {
    const s = new Store();
    s.setEnvPoint(0, 3, 'pan', 1, 9);
    expect(s.get().patterns[0].auto![0].points[0].v).toBe(1);
    s.setEnvPoint(0, 3, 'bogus', 1, 1);
    expect(s.get().patterns[0].auto).toHaveLength(1);
  });
  it('duplicating a clip copies its curves, deleting removes them', () => {
    const s = new Store();
    s.setEnvPoint(0, 3, 'vol', 0, -20);
    const to = s.duplicateClip(3, 0);
    expect(to).toBeGreaterThan(0);
    expect(s.get().patterns[to].auto).toHaveLength(1);
    s.deleteClip(3, 0);
    expect(s.get().patterns[0].auto).toEqual([]);
    expect(s.get().patterns[to].auto).toHaveLength(1);
  });
  it('REC movement: hook, one undo for a pass, same step keeps the last value', () => {
    const s = new Store();
    let pass = 7;
    s.takeKey = () => `autorec:${pass}`;
    s.paramHook = (track, param, v) => s.recordMove(0, track, param, 2, v, pass);
    s.setMix(3, 'pan', 0.2);
    s.setMix(3, 'pan', 0.4);
    s.paramHook = (track, param, v) => s.recordMove(0, track, param, 6, v, pass);
    s.setMix(3, 'pan', 0.8);
    const pts2 = s.get().patterns[0].auto![0].points;
    expect(pts2).toEqual([{ t: 2, v: 0.4 }, { t: 6, v: 0.8 }]);
    s.undo();
    expect(s.get().patterns[0].auto?.length ?? 0).toBe(0);
    pass = 8;
  });
});
