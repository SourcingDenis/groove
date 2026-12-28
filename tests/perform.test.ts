import { describe, expect, it, vi } from 'vitest';
import type { Engine } from '../src/engine/engine';
import { heldSteps } from '../src/engine/sequencer';
import { Performer } from '../src/live/perform';
import { Store } from '../src/store/store';
import { plainProject } from './fixtures';

const STEP = 60 / 120 / 4; // 0.125 s

/** The parts of the engine a performer talks to, with a clock the test moves. */
function setup(nudge = 0) {
  const store = new Store(plainProject());
  store.setBpm(120);
  const engine = {
    clock: 0,
    pos: 0,
    noteOn: vi.fn((_t: number, notes: number[]) => ({ notes, voice: null, up: false })),
    noteOff: vi.fn(),
    audition: vi.fn(),
    skipNext: vi.fn(),
    joinClip: vi.fn(),
    place: { run: 0, step: null as number | null, nudge: 0 },
    livePlace() { return { ...this.place }; },
    placeHit() { return { pattern: 0, pos: this.pos, nudge, ahead: false }; },
  };
  const performer = new Performer(engine as unknown as Engine, store, () => engine.clock);
  const step = (t: number, i: number) => store.get().patterns[0].steps[t][i];
  return { store, engine, performer, step };
}

describe('heldSteps', () => {
  it('rounds to whole steps, never less than one', () => {
    expect(heldSteps(0.02, STEP, 0, false)).toBe(1);
    expect(heldSteps(4 * STEP, STEP, 0, false)).toBe(4);
  });
  it('on the grid the end is snapped, not the duration', () => {
    // down 0.4 step early, held 2.6 steps: it ends at 2.2, so on step 2
    expect(heldSteps(2.6 * STEP, STEP, -0.4, false)).toBe(2);
    expect(heldSteps(2.6 * STEP, STEP, -0.4, true)).toBe(3);
  });
});

describe('Performer: what goes on to Live', () => {
  it('is what is played here, not what came from a controller', () => {
    const { engine, performer } = setup();
    performer.down('midi:1:40', 3, [40]);
    performer.down('pointer:1', 3, [40]);
    expect(engine.noteOn.mock.calls.map((c: unknown[]) => c[3])).toEqual([false, true]);
  });
});

describe('Performer: held notes', () => {
  it('records a note for as long as its key is held', () => {
    const { engine, performer, step } = setup();
    performer.setRec(true);
    performer.down('k', 3, [40]);
    expect(step(3, 0)).toMatchObject({ on: true, notes: [40] });
    engine.clock = 6 * STEP;
    performer.up('k');
    expect(step(3, 0).len).toBe(6);
    expect(engine.noteOff).toHaveBeenCalledTimes(1);
  });

  it('a chord lasts as long as its longest key', () => {
    const { engine, performer, step } = setup();
    performer.setRec(true);
    performer.down('a', 5, [60]);
    performer.down('b', 5, [64]);
    engine.clock = 2 * STEP;
    performer.up('a');
    engine.clock = 5 * STEP;
    performer.up('b');
    expect(step(5, 0)).toMatchObject({ notes: [60, 64], len: 5 });
  });

  it('a long note stops at the end of the loop, a short one drops the length of the note it replaces', () => {
    const { engine, performer, step } = setup();
    performer.setRec(true);
    engine.pos = 12;
    performer.down('k', 3, [40]);
    engine.clock = 30 * STEP;
    performer.up('k');
    expect(step(3, 12).len).toBe(4);
    performer.down('k', 3, [43]);
    performer.up('k');
    expect(step(3, 12).len ?? 1).toBe(1);
  });

  it('ending the take ends the note, though the key is still down', () => {
    const { engine, performer, step } = setup();
    performer.setRec(true);
    performer.down('k', 3, [40]);
    engine.clock = 3 * STEP;
    performer.setRec(false);
    engine.clock = 9 * STEP;
    performer.up('k');
    expect(step(3, 0).len).toBe(3);
  });

  it('leaves drums and an undone note alone, and the whole take is one undo step', () => {
    const { store, engine, performer, step } = setup();
    const before = JSON.stringify(store.get().patterns[0].steps[3]);
    performer.setRec(true);
    performer.down('d', 0, []);
    engine.clock = 4 * STEP;
    performer.up('d');
    expect(step(0, 0).len).toBeUndefined();
    engine.pos = 1;
    performer.down('k', 3, [40]);
    engine.clock = 8 * STEP;
    performer.up('k');
    store.undo();
    expect(JSON.stringify(store.get().patterns[0].steps[3])).toBe(before);
    performer.down('k', 3, [41]);
    store.undo();
    engine.clock = 12 * STEP;
    performer.up('k');
    expect(JSON.stringify(store.get().patterns[0].steps[3])).toBe(before);
  });

  it('a key pressed twice without coming up is lifted first; upAll lifts by holder', () => {
    const { engine, performer } = setup();
    performer.down('key:A', 3, [40]);
    performer.down('key:A', 3, [40]);
    expect(engine.noteOff).toHaveBeenCalledTimes(1);
    performer.down('ptr:1', 3, [45]);
    performer.upAll('ptr:');
    expect(engine.noteOff).toHaveBeenCalledTimes(2);
    performer.upAll();
    expect(engine.noteOff).toHaveBeenCalledTimes(3);
  });
});

describe('Performer: capture', () => {
  const play = (s: ReturnType<typeof setup>, at: number, notes: number[], held = 1, track = 3) => {
    s.engine.clock = at * STEP;
    s.performer.down('k', track, notes);
    s.engine.clock = (at + held) * STEP;
    s.performer.up('k');
  };

  it('writes the last phrase into an empty slot without touching the clip that is there', () => {
    const s = setup();
    play(s, 100, [40], 3);
    play(s, 108, [43], 2);
    const before = JSON.stringify(s.store.get().patterns[0]);
    const scene = s.store.addCapture(s.performer.capture()!, 1);
    expect(scene).toBe(1); // the bass has a clip in the first scene
    expect(JSON.stringify(s.store.get().patterns[0])).toBe(before);
    const pt = s.store.get().patterns[1];
    expect(pt.has[3]).toBe(true);
    expect(pt.steps[3][0]).toMatchObject({ on: true, notes: [40], len: 3 });
    expect(pt.steps[3][8]).toMatchObject({ on: true, notes: [43], len: 2 });
    s.store.undo();
    expect(s.store.get().patterns[1].has[3]).toBe(false);
  });

  it('grows the scene for a longer phrase and reports when there is no room', () => {
    const s = setup();
    for (const at of [0, 12, 24]) play(s, at, [40]);
    const c = s.performer.capture()!;
    expect(s.store.addCapture(c, 1)).toBe(1);
    expect(s.store.get().patterns[1]).toMatchObject({ length: 32 });
    expect(s.store.get().patterns[1].trackLen[3]).toBe(32);
    for (let i = 2; i < 16; i++) expect(s.store.addCapture(c, 1)).toBe(i);
    expect(s.store.addCapture(c, 1)).toBe(-1);
  });

  it('a key still down lasts until now; what REC wrote is not captured again; another track list is not mixed in', () => {
    const s = setup();
    const any = vi.fn();
    s.performer.onPlayed = any;
    s.performer.setRec(true);
    play(s, 0, [40]);
    expect(s.performer.capture()).toBeNull();
    s.performer.setRec(false);
    s.performer.down('k', 3, [41]);
    s.engine.clock += 4 * STEP;
    expect(any).toHaveBeenCalledWith(true);
    expect(s.performer.capture()!.parts[0].notes).toEqual([{ step: 0, notes: [41], vel: 0.9, nudge: 0, len: 4 }]);
    s.store.addTrack('lead');
    expect(s.performer.capture()).toBeNull();
  });
});

describe('Performer: quantize', () => {
  const at = (s: ReturnType<typeof setup>) => s.store.get().patterns[0].steps[3][s.engine.pos];

  it('records on the grid but keeps the timing, which comes back when the strength is turned down', () => {
    const s = setup(0.3);
    s.performer.setRec(true);
    s.performer.down('k', 3, [40]);
    s.performer.up('k');
    expect(at(s)).toMatchObject({ nudge: 0, played: 0.3 });
    s.performer.setRec(false);
    s.performer.quantize(0.5);
    expect(at(s).nudge).toBeCloseTo(0.15);
    s.performer.quantize(0);
    expect(at(s).nudge).toBeCloseTo(0.3);
    s.store.undo(); // the whole drag
    expect(at(s)).toMatchObject({ on: true, nudge: 0, played: 0.3 });
  });

  it('shapes the last take only', () => {
    const s = setup(0.3);
    s.performer.setRec(true);
    s.performer.down('k', 3, [40]);
    s.performer.up('k');
    s.performer.setRec(false);
    s.performer.setRec(true);
    s.performer.quantize(0);
    expect(at(s).nudge).toBe(0);
  });

  it('a captured phrase can be loosened too', () => {
    const s = setup();
    s.performer.down('k', 3, [40]);
    s.engine.clock += 4.2 * STEP;
    s.performer.down('k2', 3, [41]);
    const c = s.performer.capture()!;
    const pattern = s.store.addCapture(c, 1);
    s.performer.forget();
    s.performer.took([{ pattern, track: 3 }]);
    const note = () => s.store.get().patterns[pattern].steps[3][4];
    expect(note()).toMatchObject({ on: true, nudge: 0, played: 0.2 });
    s.performer.quantize(0);
    expect(note().nudge).toBeCloseTo(0.2);
  });

  it('the moment is when the key went down, however long the instrument takes to start', () => {
    const s = setup();
    const { noteOn } = s.engine;
    s.engine.noteOn = ((...a: Parameters<typeof noteOn>) => { s.engine.pos += 2; s.engine.clock += 2 * STEP; return noteOn.apply(s.engine, a); }) as typeof noteOn;
    const pos = s.engine.pos;
    s.performer.setRec(true);
    s.performer.down('k', 3, [40]);
    expect(s.store.get().patterns[0].steps[3][pos]).toMatchObject({ on: true, notes: [40] });
  });
});
