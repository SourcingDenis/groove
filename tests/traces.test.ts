import { describe, expect, it } from 'vitest';
import { placesOf, sceneState } from '../src/map';
import { emptyPattern, type Project } from '../src/model';
import { placeOfMix } from '../src/place';
import { alive, Dwell, LONG, markAt, MOST, type Trace, traceOf, withTrace } from '../src/traces';
import { oneBarProject } from './fixtures';

/** scene 0 bare, scene 1 full */
function beat(): Project {
  const p = oneBarProject();
  p.patterns[1] = { ...p.patterns[0], name: 'Full' };
  const bare = emptyPattern('Bare', p.tracks.length);
  bare.steps[0] = [...p.patterns[1].steps[0]];
  bare.has[0] = true;
  p.patterns[0] = bare;
  return p;
}
const at = (x: number, y: number): Trace => ({ mix: [{ state: sceneState(beat(), 0), w: x }, { state: sceneState(beat(), 1), w: 1 - x }], at: [x, y] });
/** the kick of scene 0 with the rest of scene 1 */
const clips = (p: Project) => p.tracks.map((_, t) => (t === 0 ? 0 : p.patterns[1].has[t] ? 1 : null));

describe('a trace', () => {
  const p = beat();
  const places = placesOf(p);
  const [a, b] = places;

  it('is a point between places, not one on them', () => {
    const mid: [number, number] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    expect(traceOf(p, places, [], [a.x, a.y])).toBeNull();
    const t = traceOf(p, places, [], mid)!;
    expect(t.mix).toHaveLength(2);
    expect(t.at![0]).toBeCloseTo(mid[0], 3);
  });
  it('is a mix of clips from several scenes, not a scene or a part of one', () => {
    expect(traceOf(p, places, clips(p))).toEqual({ mix: [{ state: clips(p), w: 1 }] });
    expect(traceOf(p, places, sceneState(p, 1))).toBeNull();
    expect(traceOf(p, places, sceneState(p, 1).map((s, t) => (t === 1 ? null : s)))).toBeNull();
  });
  it('is earned by sounding untouched long enough, once', () => {
    const d = new Dwell();
    const t = at(0.5, 0.5);
    const of = {};
    const heard = Array.from({ length: LONG * 2 }, (_, bar) => d.hear(t, bar, of));
    expect(heard.findIndex(Boolean)).toBe(LONG);
    expect(heard.filter(Boolean)).toHaveLength(1);
  });
  it('starts over when the sound changes, the beat is edited or the song starts again', () => {
    const d = new Dwell();
    const of = {};
    for (let bar = 0; bar < LONG; bar++) d.hear(at(0.5, 0.5), bar, of);
    expect(d.hear(at(0.4, 0.5), LONG, of)).toBeNull();
    for (let bar = LONG + 1; bar < LONG * 2; bar++) d.hear(at(0.4, 0.5), bar, of);
    expect(d.hear(at(0.4, 0.5), LONG * 2, {})).toBeNull();
    expect(d.hear(at(0.4, 0.5), 0, of)).toBeNull();
    expect(d.hear(null, 40, of)).toBeNull();
  });
  it('of the same sound takes the place of the old one, and there are only so many', () => {
    let list = withTrace([], at(0.5, 0.5));
    list = withTrace(list, at(0.55, 0.5));
    expect(list).toEqual([at(0.55, 0.5)]);
    for (let i = 0; i < MOST + 3; i++) list = withTrace(list, { mix: [{ state: [i, null], w: 1 }] });
    expect(list).toHaveLength(MOST);
    expect(list.at(-1)!.mix[0].state[0]).toBe(MOST + 2);
  });
  it('lies where the dot stood, or by its sound, and is gone with its clips', () => {
    expect(markAt(p, places, at(0.5, 0.25))).toEqual([0.5, 0.25]);
    const t: Trace = { mix: [{ state: clips(p), w: 1 }] };
    const [x, y] = markAt(p, places, t);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    expect(alive(p, t)).toBe(true);
    const q = { ...p, patterns: p.patterns.map((pt, s) => (s === 0 ? emptyPattern('x', p.tracks.length) : pt)) };
    expect(alive(q, t)).toBe(false);
    expect(alive({ ...p, tracks: p.tracks.slice(1) }, t)).toBe(false);
  });
  it('can be made a place', () => {
    const made = placeOfMix(p, places, [{ state: clips(p), w: 1 }], [0.4, 0.6])!;
    expect(made.scene).toBeGreaterThan(1);
    expect(made.pattern.at).toEqual([0.4, 0.6]);
    expect(made.pattern.steps[0].filter((s) => s.on)).toHaveLength(p.patterns[0].steps[0].slice(0, 16).filter((s) => s.on).length);
  });
});
