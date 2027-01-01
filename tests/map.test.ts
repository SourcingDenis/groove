import { describe, expect, it } from 'vitest';
import { BEATS } from '../src/beats/catalogue';
import { beatProject } from '../src/beats/project';
import { envelopesOf, storedValue, valueAt } from '../src/automation';
import { trackLength } from '../src/engine/sequencer';
import { agrees, between, blend, GAP, mixOf, type Mixed, placeSize, placesOf, QUIET, rideAt, sceneState, sharesAt, tuneOf } from '../src/map';
import { emptyPattern, hit, isMelodic, type Pattern, type Project, RIDE_SHAPES, type Step } from '../src/model';
import { neighbours, withNeighbours } from '../src/neighbours';
import { oneBarProject, plainProject } from './fixtures';

const NAMES = { bare: 'Bare', denser: 'Denser', darker: 'Darker', contrast: 'Contrast' };
const [KICK, SNARE, HAT, BASS, LEAD, CHORD] = [0, 1, 2, 3, 4, 5];
const ons = (row: Step[]) => row.flatMap((s, i) => (s.on ? [i] : []));

/** A project with places all over its scenes: a beat and its four neighbours. */
function around(p: Project, seed = 7): Project {
  const made = neighbours(p, 0, seed, NAMES);
  if (typeof made === 'number') throw new Error(`${made} scenes short`);
  p.patterns = p.patterns.map((pt, s) => made.find((m) => m.scene === s)?.pattern ?? pt);
  return p;
}
/** two places of the plain tracks: 0 is quiet with a harmony of its own, 1 is full */
function two(): Project {
  const p = plainProject();
  const quiet = emptyPattern('Quiet', p.tracks.length);
  const put = (t: number, steps: number[], notes: number[] = [], vel = 0.6) => { for (const s of steps) quiet.steps[t][s] = hit([...notes], vel); quiet.has[t] = true; };
  put(KICK, [0, 8]);
  put(HAT, [2, 10]);
  put(BASS, [0, 8], [41]);
  put(CHORD, [0], [53, 56, 60]);
  put(LEAD, [0, 4, 10, 14], [72]);
  p.patterns[1] = p.patterns[0];
  p.patterns[0] = quiet;
  return p;
}
const at = (p: Project, a: number, b: number, s: number): Mixed[] => [{ state: sceneState(p, a), w: 1 - s }, { state: sceneState(p, b), w: s }].sort((x, y) => y.w - x.w);
const mid = (p: Project, a: number, b: number, s: number) => { const m = at(p, a, b, s); return blend(p, m, tuneOf(p, m), 'mid'); };

describe('the places', () => {
  it('lie to the right when more plays and to the top when it is brighter, and none covers another', () => {
    const p = oneBarProject();
    const drums = emptyPattern('Drums', p.tracks.length);
    drums.steps[0] = structuredClone(p.patterns[0].steps[0]);
    drums.has[0] = true;
    p.patterns[1] = drums;
    const [full, bare] = placesOf(p);
    expect(bare.x).toBeLessThan(full.x);
    expect(bare.y).toBeLessThan(full.y);
    p.patterns[2] = { ...structuredClone(p.patterns[0]), name: 'Twin' };
    const all = placesOf(p);
    for (const a of all) for (const b of all) if (a !== b) expect(Math.abs(a.x - b.x) > 0.149 || Math.abs(a.y - b.y) > 0.169).toBe(true);
  });
  it('stay where they were put by hand', () => {
    const p = oneBarProject();
    p.patterns[0].at = [0.2, 0.9];
    expect(placesOf(p)[0]).toMatchObject({ x: 0.2, y: 0.9, scene: 0 });
  });
  it('a ride and an empty scene are no places; a choice of clips in the song is one', () => {
    const p = two();
    expect(placesOf(p).map((q) => q.scene)).toEqual([0, 1]);
    p.patterns[2] = between(p, 0, 1, 2, 'even', 'x');
    expect(placesOf(p).map((q) => q.scene)).toEqual([0, 1]);
    p.arr = [{ track: KICK, scene: 0, start: 0, bars: 4 }, { track: HAT, scene: 1, start: 0, bars: 4 }];
    p.marks = [{ bar: 0, label: 'Mine' }];
    expect(placesOf(p)[2]).toMatchObject({ scene: -1, name: 'Mine' });
  });
});

describe('a map on a phone', () => {
  const apart = (places: { x: number; y: number }[], w: number, h: number) => {
    const [pw, ph] = placeSize(places, w, h);
    return places.every((a, i) => places.every((b, j) => j <= i || Math.abs(a.x - b.x) * w >= pw || Math.abs(a.y - b.y) * h >= ph + 14));
  };

  it('draws places as large as the closest two let it, and none on another or on its name', () => {
    const few = placesOf(around(oneBarProject()));
    expect(few.length).toBe(5);
    for (const [w, h] of [[306, 322], [276, 240], [236, 250], [362, 168]]) expect(apart(few, w, h), `${w}x${h}`).toBe(true);
    const wide = placeSize([{ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 }], 306, 322);
    expect(placeSize(few, 306, 322)[0]).toBeLessThanOrEqual(wide[0]);
    const [w, h] = placeSize([{ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.5 }], 306, 322);
    expect([w, h]).toEqual([40, 24]);
  });

  it('a new project starts with somewhere to walk, and one that has places is left alone', () => {
    const one = { ...oneBarProject() };
    one.patterns = one.patterns.map((pt, i) => (i ? emptyPattern(pt.name, one.tracks.length) : pt));
    const p = withNeighbours(one, 7, NAMES);
    expect(placesOf(p).map((q) => q.name).slice(1).sort()).toEqual(['Bare', 'Contrast', 'Darker', 'Denser']);
    expect(p.patterns[0]).toBe(one.patterns[0]);
    expect(p.current).toBe(one.current);
    expect(placesOf(one).length).toBe(1);
    expect(withNeighbours(p, 7, NAMES)).toBe(p);
    const none = { ...one, patterns: one.patterns.map((pt) => emptyPattern(pt.name, one.tracks.length)) };
    expect(withNeighbours(none, 7, NAMES)).toBe(none);
  });
});

describe('how much of each place is heard', () => {
  const some = [{ x: 0.2, y: 0.3 }, { x: 0.8, y: 0.7 }, { x: 0.5, y: 0.9 }, { x: 0.6, y: 0.2 }, { x: 0.15, y: 0.75 }];
  it('is one in all, and at a place it is that place alone', () => {
    for (let x = 0; x <= 1; x += 0.05) for (let y = 0; y <= 1; y += 0.05) expect(sharesAt(some, x, y).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    some.forEach((q, i) => expect(sharesAt(some, q.x, q.y)[i]).toBe(1));
    expect(sharesAt([some[0]], 0.9, 0.9)).toEqual([1]);
  });
  it('never jumps under the finger', () => {
    let far = 0;
    for (let y = 0; y <= 1; y += 0.02) for (let x = 0; x < 1; x += 0.002) {
      const a = sharesAt(some, x, y), b = sharesAt(some, x + 0.002, y);
      far = Math.max(far, ...a.map((w, i) => Math.abs(w - b[i])));
    }
    expect(far).toBeLessThan(0.03);
  });
});

describe('the middle of two places', () => {
  it('at a place is the scene itself', () => {
    const p = two();
    const pt = mid(p, 0, 1, 1);
    const { name: _a, ...is } = pt;
    const { name: _b, ...was } = p.patterns[1];
    expect(is).toEqual(was);
  });
  it('keeps every hit both have, and the rest comes and goes one by one', () => {
    const p = two();
    let before: Pattern | null = null;
    for (let s = 0.02; s < 1; s += 0.02) {
      const pt = mid(p, 0, 1, s);
      expect(ons(pt.steps[KICK])).toEqual(expect.arrayContaining([0, 8]));
      for (const t of [HAT, BASS, CHORD]) {
        const n = ons(pt.steps[t]).length;
        const ends = [0, 1].map((sc) => ons(p.patterns[sc].steps[t]).length);
        expect(n).toBeGreaterThanOrEqual(Math.min(...ends));
        expect(n).toBeLessThanOrEqual(Math.max(...ends));
        if (before) expect(Math.abs(n - ons(before.steps[t]).length)).toBeLessThanOrEqual(1);
      }
      before = pt;
    }
  });
  it('takes every pitch from one place at a time', () => {
    const p = two();
    const pcs = (pt: Pattern, t: number) => new Set(pt.steps[t].flatMap((s) => (s.on ? s.notes : [])));
    for (let s = 0.05; s < 1; s += 0.05) {
      const pt = mid(p, 0, 1, s);
      const from = p.patterns[s <= 0.5 ? 0 : 1];
      for (const t of [BASS, CHORD]) for (const n of pcs(pt, t)) expect(pcs(from, t).has(n)).toBe(true);
      expect(pt.steps[BASS].every((x) => !x.on || x.notes.length === 1)).toBe(true);
    }
  });
  it('a melody of the other place is not heard over a harmony it does not fit', () => {
    const p = two();
    expect(agrees(p, sceneState(p, 0), sceneState(p, 1))).toBe(false);
    expect(mid(p, 0, 1, 0.8).has[LEAD]).toBe(false);
    expect(mid(p, 0, 1, 0.3).has[LEAD]).toBe(true);
    p.patterns[1].steps[BASS].forEach((s) => { if (s.on) s.notes = [41]; });
    p.patterns[1].steps[CHORD].forEach((s) => { if (s.on) s.notes = [53, 56, 60]; });
    const q = { ...p, patterns: [...p.patterns] };
    expect(agrees(q, sceneState(q, 0), sceneState(q, 1))).toBe(true);
    expect(mid(q, 0, 1, 0.6).has[LEAD]).toBe(true);
  });
  it('a kick only one place has is whole or not there', () => {
    const p = two();
    p.patterns[0].has[KICK] = false;
    p.patterns[0].steps[KICK] = p.patterns[0].steps[KICK].map((s) => ({ ...s, on: false }));
    expect(mid(p, 0, 1, 0.4).has[KICK]).toBe(false);
    expect(ons(mid(p, 0, 1, 0.55).steps[KICK])).toEqual([0, 4, 8, 12]);
  });
  it('a track that was not there comes in quietly and grows', () => {
    const p = two();
    const vol = (s: number) => envelopesOf(mid(p, 0, 1, s), SNARE).find((e) => e.param === 'vol')!.points[0].v;
    expect(vol(0.6)).toBeLessThan(vol(0.9));
    expect(vol(0.6)).toBeCloseTo(p.tracks[SNARE].vol + QUIET * 0.4, 0);
  });
  it('a knob glides between what the two places say', () => {
    const p = two();
    p.patterns[1].auto = [{ track: CHORD, param: 'tone', points: [{ t: 0, v: 0.1 }] }];
    const own = storedValue(p.tracks[CHORD], 'tone')!;
    const tone = (s: number) => valueAt(envelopesOf(mid(p, 0, 1, s), CHORD).find((e) => e.param === 'tone')?.points ?? [], 0) ?? own;
    let last = own;
    for (const s of [0.2, 0.4, 0.6, 0.8]) { const v = tone(s); expect(v).toBeLessThan(last); last = v; }
    expect(last).toBeGreaterThan(0.1);
  });
  it('a pinned track is the same everywhere', () => {
    const p = two();
    p.tracks[HAT].pin = 1;
    for (const s of [0.1, 0.5, 0.9]) expect(mid(p, 0, 1, s).steps[HAT]).toEqual(p.patterns[1].steps[HAT]);
  });
  it('clips of different lengths go round together', () => {
    const p = two();
    p.patterns[0].trackLen[HAT] = 12;
    const pt = mid(p, 0, 1, 0.4);
    expect(pt.trackLen[HAT]).toBe(48);
    expect(pt.length).toBe(64);
    expect(trackLength(pt, KICK)).toBe(16);
  });
});

describe('a ride', () => {
  it('has the length it was given and says what it joins', () => {
    const p = two();
    for (const bars of [1, 2, 4, 8]) for (const shape of RIDE_SHAPES) {
      const pt = between(p, 0, 1, bars, shape, 'x');
      expect(pt.length).toBe(bars * 16);
      expect(pt.between).toEqual({ a: 0, b: 1, shape });
      for (const e of pt.auto ?? []) expect(e.points.every((q, i) => q.t <= bars * 16 && (!i || q.t > e.points[i - 1].t))).toBe(true);
    }
  });
  it('goes the whole way: more of the second place in every bar', () => {
    const p = two();
    const pt = between(p, 0, 1, 4, 'even', 'x');
    const bar = (t: number, k: number) => ons(pt.steps[t].slice(k * 16, k * 16 + 16)).length;
    for (const t of [KICK, HAT]) for (let k = 1; k < 4; k++) expect(bar(t, k)).toBeGreaterThanOrEqual(bar(t, k - 1));
    expect(bar(HAT, 3)).toBeGreaterThan(bar(HAT, 0));
  });
  it('changes the harmony on a bar line, once', () => {
    const p = two();
    const pt = between(p, 0, 1, 4, 'even', 'x');
    const of = [0, 1, 2, 3].map((k) => [...new Set(pt.steps[BASS].slice(k * 16, k * 16 + 16).flatMap((s) => (s.on ? s.notes : [])))]);
    expect(of).toEqual([[41], [41], [36], [36]]);
  });
  it('a held note does not ring on into the new harmony', () => {
    const p = two();
    p.patterns[0].steps[CHORD][0].len = 16;
    p.patterns[0].steps[CHORD][8] = { ...hit([53, 56, 60], 0.5), len: 24 };
    const pt = between(p, 0, 1, 4, 'even', 'x');
    for (let i = 0; i < 32; i++) if (pt.steps[CHORD][i].on) expect(i + (pt.steps[CHORD][i].len ?? 1)).toBeLessThanOrEqual(32);
  });
  it('its curves begin and end where the two places have their knobs', () => {
    const p = two();
    p.patterns[0].auto = [{ track: CHORD, param: 'tone', points: [{ t: 0, v: 0.2 }] }, { track: BASS, param: 'vol', points: [{ t: 0, v: -20 }] }];
    p.patterns[1].auto = [{ track: CHORD, param: 'tone', points: [{ t: 0, v: 0.9 }] }];
    for (const shape of RIDE_SHAPES) {
      const pt = between(p, 0, 1, 4, shape, 'x');
      const c = (t: number, param: string) => envelopesOf(pt, t).find((e) => e.param === param)!.points;
      expect(valueAt(c(CHORD, 'tone'), 0)).toBeCloseTo(0.2, 2);
      expect(valueAt(c(CHORD, 'tone'), 64)).toBeCloseTo(0.9, 2);
      expect(valueAt(c(BASS, 'vol'), 0)).toBeCloseTo(-20, 1);
      expect(valueAt(c(BASS, 'vol'), 64)).toBeCloseTo(p.tracks[BASS].vol, 0);
    }
  });
  it('a drop takes kick and bass away in the last bar, in the last half when it has only one', () => {
    const p = two();
    for (const [bars, from] of [[4, 48], [1, 8]]) {
      const pt = between(p, 0, 1, bars, 'drop', 'x');
      for (const t of [KICK, BASS]) {
        expect(ons(pt.steps[t]).every((i) => i < from)).toBe(true);
        expect(ons(pt.steps[t]).length).toBeGreaterThan(0);
        for (const i of ons(pt.steps[t])) expect(i + (pt.steps[t][i].len ?? 1)).toBeLessThanOrEqual(from);
      }
    }
  });
  it('leaves out a track both places play alike', () => {
    const p = two();
    p.tracks[HAT].pin = 1;
    expect(between(p, 0, 1, 4, 'even', 'x').has[HAT]).toBe(false);
  });
  it('can have a track make its way first, or last', () => {
    const p = two();
    const plain = between(p, 0, 1, 8, 'even', 'x');
    const pt = between(p, 0, 1, 8, 'even', 'x', { first: [HAT], last: [KICK, HAT] });
    expect(pt.between).toEqual({ a: 0, b: 1, shape: 'even', first: [HAT], last: [KICK] });
    const bar = (of: Pattern, t: number, k: number) => ons(of.steps[t].slice(k * 16, k * 16 + 16));
    const count = (of: Pattern, t: number) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => bar(of, t, k).length);
    const all = (of: Pattern, t: number) => count(of, t).reduce((a, b) => a + b, 0);
    // the hat is there sooner and full by the end of its part, the kick waits
    expect(all(pt, HAT)).toBeGreaterThan(all(plain, HAT));
    expect(count(pt, HAT)[4]).toBe(ons(p.patterns[1].steps[HAT].slice(0, 16)).length);
    expect(all(pt, KICK)).toBeLessThan(all(plain, KICK));
    for (let k = 0; k < 3; k++) expect(bar(pt, KICK, k)).toEqual(ons(p.patterns[0].steps[KICK].slice(0, 16)));
    // a kick is whole or not there, and the harmony changes for all on the same bar line as before
    for (let k = 0; k < 8; k++) expect(bar(pt, KICK, k).length).toBeGreaterThanOrEqual(2);
    const notes = (of: Pattern, t: number) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [...new Set(of.steps[t].slice(k * 16, k * 16 + 16).flatMap((s) => (s.on ? s.notes : [])))]);
    expect(notes(pt, BASS)).toEqual(notes(plain, BASS));
  });
  it('comes as far as its shape says', () => {
    for (const shape of RIDE_SHAPES) { expect(rideAt(shape, 0)).toBe(0); expect(rideAt(shape, 1)).toBe(1); }
    expect(rideAt('late', 0.5)).toBeLessThan(rideAt('even', 0.5));
  });
  it('holds with every beat of the shelf: notes in range, no empty middle, one harmony per bar', () => {
    for (const b of BEATS) {
      const p = around(beatProject(b));
      const places = placesOf(p);
      expect(places.length).toBeGreaterThanOrEqual(4);
      for (const q of places.slice(1)) {
        const pt = between(p, 0, q.scene, 4, 'even', 'x');
        const count = (x: Pattern, len: number) => p.tracks.reduce((n, _, t) => n + ons(x.steps[t].slice(0, len)).length / (len / 16), 0);
        const ends = [0, q.scene].map((s) => p.tracks.reduce((n, _, t) => n + (p.patterns[s].has[t] ? ons(p.patterns[s].steps[t].slice(0, trackLength(p.patterns[s], t))).length / (trackLength(p.patterns[s], t) / 16) : 0), 0));
        const beside = p.tracks.reduce((n, _, t) => (sceneState(p, 0)[t] === sceneState(p, q.scene)[t] ? n + 1 : n), 0);
        if (beside === 0) expect(count(pt, 64)).toBeGreaterThan(Math.min(...ends) * 0.55);
        for (const [t, track] of p.tracks.entries()) for (const s of pt.steps[t]) if (s.on) {
          expect(s.vel).toBeGreaterThan(0);
          expect(s.vel).toBeLessThanOrEqual(1);
          if (isMelodic(track.kind)) expect(s.notes.length).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe('the neighbours', () => {
  it('are four, all different, each in an empty scene, none on top of another', () => {
    const p = around(oneBarProject());
    const all = placesOf(p);
    expect(all.map((q) => q.name)).toEqual(['Intro', 'Bare', 'Denser', 'Darker', 'Contrast']);
    const [me, bare, denser, darker, contrast] = all;
    expect(bare.x).toBeLessThan(me.x);
    expect(denser.x).toBeGreaterThan(me.x);
    expect(darker.y).toBeLessThan(me.y);
    expect(contrast.y).toBeGreaterThan(me.y);
    const count = (s: number) => p.patterns[s].steps.reduce((n, row) => n + ons(row).length, 0);
    expect(count(1)).toBeLessThan(count(0));
    expect(count(2)).toBeGreaterThan(count(0));
    expect(p.patterns[3].steps).toEqual(p.patterns[0].steps);
    expect(p.patterns[3].auto!.length).toBeGreaterThan(2);
  });
  it('say how many scenes are missing and write none', () => {
    const p = oneBarProject();
    for (let s = 1; s < 14; s++) p.patterns[s] = structuredClone(p.patterns[0]);
    expect(neighbours(p, 0, 1, NAMES)).toBe(2);
  });
  it('find a free spot however many there are', () => {
    const p = oneBarProject();
    for (const from of [0, 4, 2]) for (const m of neighbours(p, from, 7 + from, NAMES) as { scene: number; pattern: Pattern }[]) p.patterns[m.scene] = m.pattern;
    const all = placesOf(p);
    expect(all.length).toBeGreaterThan(11);
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
      expect(Math.abs(a.x - b.x) >= GAP[0] - 1e-3 || Math.abs(a.y - b.y) >= GAP[1] - 1e-3, `${a.name} on ${b.name}`).toBe(true);
    }
  });
  it('have names of their own the second time', () => {
    const p = around(around(oneBarProject()));
    expect(new Set(placesOf(p).map((q) => q.name)).size).toBe(9);
  });
});

it('the mix of a point is sorted by share and leaves out what is not heard', () => {
  const p = two();
  const mix = mixOf(placesOf(p), [0.3, 0.7]);
  expect(mix.map((m) => m.w)).toEqual([0.7, 0.3]);
  expect(mixOf(placesOf(p), [1, 0]).length).toBe(1);
});
