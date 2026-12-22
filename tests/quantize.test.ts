import { describe, expect, it } from 'vitest';
import { emptyStep, type Step } from '../src/model';
import { addNote } from '../src/pianoroll';
import { requantize, strengthOf, timing } from '../src/quantize';
import { Store } from '../src/store/store';

const on = (o: Partial<Step>): Step => ({ ...emptyStep(), on: true, ...o });

describe('quantize', () => {
  it('scales the played offset and keeps the original', () => {
    expect(timing(0.3, 1)).toEqual({ nudge: 0, played: 0.3 });
    expect(timing(-0.3, 1)).toEqual({ nudge: 0, played: -0.3 });
    expect(timing(-0.4, 0.25)).toEqual({ nudge: -0.3, played: -0.4 });
    expect(timing(0.9, 0)).toEqual({ nudge: 0.5, played: 0.5 });
    expect(timing(NaN, 0)).toEqual({ nudge: 0, played: 0 });
  });

  it('reads the strength back from the steps, whatever it is', () => {
    expect(strengthOf([on({}), { ...emptyStep(), nudge: 0.3 }])).toBeNull();
    for (let q = 0; q <= 100; q++) {
      const row = [0.01, -0.33, 0.5].map((r) => on(timing(r, q / 100)));
      expect(Math.round(strengthOf(row)! * 100)).toBe(q);
    }
  });

  it('takes a nudge set by a generator as the original, unless only played notes are meant', () => {
    expect(requantize(on({ nudge: 0.2 }), 1)).toEqual({ nudge: 0, played: 0.2 });
    expect(requantize(on({ nudge: 0.2 }), 1, true)).toBeNull();
    expect(requantize(on({ nudge: 0 }), 0.5)).toBeNull();
  });

  it('store: there and back, one undo step a drag, none when nothing is off the grid', () => {
    const s = new Store();
    s.setStep(3, 1, { on: true, notes: [40] });
    s.setStep(3, 1, { nudge: 0.2 });
    const step = () => s.get().patterns[0].steps[3][1];
    const clip = [{ pattern: 0, track: 3 }];
    s.quantize(clip, 0.6);
    s.quantize(clip, 1);
    expect(step().nudge).toBe(0);
    s.quantize(clip, 0);
    expect(step().nudge).toBe(0.2);
    s.quantize(clip, 1);
    s.undo();
    expect(step().nudge).toBe(0.2);
    expect(step().played).toBeUndefined();
  });

  it('a nudge set by hand replaces the played timing; a new note does not inherit it', () => {
    const s = new Store();
    s.setStep(3, 1, on({ notes: [40], ...timing(0.3, 1) }));
    s.setStep(3, 1, { nudge: -0.1 });
    expect(s.get().patterns[0].steps[3][1].played).toBeUndefined();
    const row = [{ ...on({ notes: [40], ...timing(0.3, 0) }), on: false }];
    expect(addNote(row, 0, 50, 1, false)).toMatchObject({ on: true, nudge: 0 });
    expect(addNote(row, 0, 50, 1, false).played).toBeUndefined();
  });
});
