import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Store } from '../src/store/store';

describe('undo of knobs', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('one drag is one step, another knob or a later drag is another', () => {
    const s = new Store();
    const from = s.get().tracks[6].params.tone;
    s.setParam(6, 'tone', 0.8);
    s.setParam(6, 'tone', 0.5);
    s.setParam(6, 'decay', 0.1);
    vi.advanceTimersByTime(2000);
    s.setParam(6, 'decay', 0.9);
    s.undo();
    expect(s.get().tracks[6].params).toMatchObject({ tone: 0.5, decay: 0.1 });
    s.undo();
    expect(s.get().tracks[6].params).toMatchObject({ tone: 0.5, decay: 0.5 });
    s.undo();
    expect(s.get().tracks[6].params.tone).toBe(from);
    expect(s.canUndo).toBe(false);
    s.redo();
    expect(s.get().tracks[6].params.tone).toBe(0.5);
  });

  it('faders, tempo and the master too; choosing a scene and a tempo that follows are not edits', () => {
    const s = new Store();
    s.selectPattern(2);
    s.setBpm(99, false);
    expect(s.canUndo).toBe(false);
    s.setMix(0, 'vol', -20);
    s.setBpm(140);
    s.setMaster(-6);
    s.undo(); s.undo(); s.undo();
    expect(s.canUndo).toBe(false);
    expect(s.get().bpm).toBe(99);
    expect(s.get().tracks[0].vol).toBe(-4);
  });

  it('one fader over all the drums is one step', () => {
    const s = new Store();
    for (const vol of [-10, -12, -14]) s.setVols([{ track: 0, vol }, { track: 1, vol: vol - 6 }]);
    expect(s.get().tracks.slice(0, 2).map((t) => t.vol)).toEqual([-14, -20]);
    s.undo();
    expect(s.get().tracks.slice(0, 2).map((t) => t.vol)).toEqual([-4, -18]);
    expect(s.canUndo).toBe(false);
  });

  it('knobs moved during a take are one step with their curves, however long the take', () => {
    const s = new Store();
    s.takeKey = () => 'autorec:1';
    s.paramHook = (t, p, v) => s.recordMove(0, t, p, 2, v, 1);
    s.setMix(3, 'pan', 0.2);
    vi.advanceTimersByTime(5000);
    s.setMix(3, 'pan', 0.4);
    s.undo();
    expect(s.canUndo).toBe(false);
    expect(s.get().tracks[3].pan).toBe(0);
    expect(s.get().patterns[0].auto?.length ?? 0).toBe(0);
  });
});
