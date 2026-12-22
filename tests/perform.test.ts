import { describe, expect, it, vi } from 'vitest';
import type { Engine } from '../src/engine/engine';
import { heldSteps } from '../src/engine/sequencer';
import { Performer } from '../src/live/perform';
import { Store } from '../src/store/store';

const STEP = 60 / 120 / 4; // 0.125 s

/** The parts of the engine a performer talks to, with a clock the test moves. */
function setup(nudge = 0) {
  const store = new Store();
  store.setBpm(120);
  const engine = {
    clock: 0,
    pos: 0,
    noteOn: vi.fn((_t: number, notes: number[]) => ({ notes, voice: null, up: false })),
    noteOff: vi.fn(),
    audition: vi.fn(),
    skipNext: vi.fn(),
    joinClip: vi.fn(),
    placeHit() { return { pattern: 0, pos: this.pos, nudge, ahead: false }; },
  };
  const performer = new Performer(engine as unknown as Engine, store);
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
