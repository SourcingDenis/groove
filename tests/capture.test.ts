import { describe, expect, it } from 'vitest';
import { capturePhrase, type Played } from '../src/live/capture';

const S = 0.125;
/** a note on step `step` of the running music */
const on = (step: number, note = 40, o: Partial<Played> = {}): Played => ({ track: 3, notes: [note], vel: 0.8, t: step * S, held: S, run: 1, step, nudge: 0, stepSec: S, ...o });
/** a note `at` steps into silence */
const free = (at: number, note = 40, o: Partial<Played> = {}): Played => on(0, note, { t: at * S, step: null, ...o });
const mono = () => false;
const poly = () => true;
const steps = (list: Played[], p = mono, keep = false) => capturePhrase(list, p, keep)!.parts[0].notes.map((n) => n.step);

describe('capturePhrase', () => {
  it('nothing played, nothing captured', () => expect(capturePhrase([], mono, false)).toBeNull());

  it('against the beat: notes stay in their bar and the loop starts where the phrase did', () => {
    const c = capturePhrase([on(50), on(56), on(66), on(78)], mono, false)!;
    expect(c).toMatchObject({ bars: 2, start: 48 });
    expect(c.parts[0].notes.map((n) => n.step)).toEqual([2, 8, 18, 30]);
  });

  it('three bars make a loop of four; more than four keep the last four', () => {
    expect(capturePhrase([on(0), on(18), on(40)], mono, false)).toMatchObject({ bars: 4, start: 0 });
    const long = Array.from({ length: 24 }, (_, i) => on(i * 4 + 1));
    const c = capturePhrase(long, mono, false)!;
    expect(c).toMatchObject({ bars: 4, start: 32 });
    expect(c.parts[0].notes).toHaveLength(16);
  });

  it('an upbeat goes to the end of the loop', () => {
    const c = capturePhrase([on(14, 38), on(16), on(24)], mono, false)!;
    expect(c).toMatchObject({ bars: 1, start: 16 });
    expect(c.parts[0].notes.map((n) => [n.step, n.notes[0]])).toEqual([[0, 40], [8, 40], [14, 38]]);
  });

  it('a closing note on the next downbeat does not double the loop, nor replace the first note', () => {
    const c = capturePhrase([on(0, 40), on(20, 41), on(32, 47)], mono, false)!;
    expect(c.bars).toBe(2);
    expect(c.parts[0].notes[0]).toMatchObject({ step: 0, notes: [40] });
  });

  it('a long pause starts a new phrase, as do Play and Stop', () => {
    expect(steps([on(0), on(64), on(68)])).toEqual([0, 4]);
    expect(steps([free(0), free(20), free(24)])).toEqual([0, 4]);
    expect(steps([on(0, 40, { run: 1 }), on(4, 40, { run: 2 })])).toEqual([4]);
  });

  it('a held note is not a pause', () => {
    expect(steps([on(0, 40, { held: 40 * S }), on(44)])).toEqual([0, 44]);
  });

  it('without a beat the first note is beat one', () => {
    const c = capturePhrase([free(103.2), free(107.3), free(111.1)], mono, false)!;
    expect(c).toMatchObject({ bars: 1, start: 0 });
    expect(c.parts[0].notes.map((n) => n.step)).toEqual([0, 4, 8]);
  });

  it('keeps the played timing when asked, else snaps', () => {
    const list = [free(0), free(4.3)];
    expect(capturePhrase(list, mono, true)!.parts[0].notes[1].nudge).toBeCloseTo(0.3);
    expect(capturePhrase(list, mono, false)!.parts[0].notes[1].nudge).toBe(0);
  });

  it('notes together: a chord on a poly track, the last one on a mono track; the length ends with the loop', () => {
    const list = [on(8, 64, { held: 2 * S }), on(8, 60, { held: 30 * S })];
    expect(capturePhrase(list, poly, false)!.parts[0].notes).toEqual([{ step: 8, notes: [60, 64], vel: 0.8, nudge: 0, len: 8 }]);
    expect(capturePhrase(list, mono, false)!.parts[0].notes[0].notes).toEqual([60]);
  });

  it('every track that was played gets its part, in one loop', () => {
    const c = capturePhrase([on(0, 40), on(4, 0, { track: 0, notes: [], held: null }), on(20, 41)], mono, false)!;
    expect(c.bars).toBe(2);
    expect(c.parts.map((p) => p.track)).toEqual([0, 3]);
    expect(c.parts[0].notes[0]).toMatchObject({ step: 4, notes: [], len: 1 });
  });
});
