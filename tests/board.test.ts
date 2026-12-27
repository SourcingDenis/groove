import { describe, expect, it } from 'vitest';
import { arrBars, BAR_STEPS } from '../src/arrangement';
import { NO_POSITION, type PlayPosition } from '../src/engine/engine';
import { Stage } from '../src/live/stage';
import { emptyPattern, hit, type Project } from '../src/model';
import { placeIn, rangesOf, ringsOf, ringTracks, sectionsOf, TRAIL } from '../src/visual/board/data';
import { look, near } from '../src/visual/board/camera';
import { between, cells, layout, MIN_CELL, planOf, SHAPES, type Rect } from '../src/visual/board/layout';
import { COLUMNS, knot, landscape, steady, wall } from '../src/visual/board/shapes';
import { oneBarProject } from './fixtures';

const KICK = 0;
const trackOf = (p: Project, name: string) => p.tracks.findIndex((t) => t.name === name);

/** Intro 2 bars (kick only), Drop 4 bars (all), then the scene B for 2 bars */
function song(): Project {
  const p = oneBarProject();
  p.patterns[1] = emptyPattern('B', p.tracks.length);
  p.patterns[1].steps[KICK][0] = hit();
  p.patterns[1].has[KICK] = true;
  const all = p.tracks.flatMap((_, t) => (p.patterns[0].has[t] ? [t] : []));
  p.arr = [
    { track: KICK, scene: 0, start: 0, bars: 2 },
    ...all.map((track) => ({ track, scene: 0, start: 2, bars: 4 })),
    { track: KICK, scene: 1, start: 6, bars: 2 },
  ];
  p.marks = [{ bar: 0, label: 'Intro' }, { bar: 2, label: 'Drop' }];
  p.mode = 'arrangement';
  return p;
}
const at = (p: Project, g: number, over: Partial<PlayPosition> = {}): PlayPosition => ({
  step: g % 16, g, pos: g, pattern: 0, bar: -1, tracks: p.tracks.map((_, t) => ({ clip: p.patterns[0].has[t] ? 0 : null, queued: null, pos: g })), ...over,
});
const on = (p: Project, track: number, pos: PlayPosition, ahead?: Parameters<typeof ringsOf>[4]) =>
  ringsOf(p, [track], rangesOf(p), pos, ahead)[0].slots.flatMap((s, i) => (s ? [i] : []));

describe('Board: layout', () => {
  const sizes = [[1920, 1080], [2560, 1080], [1100, 520], [844, 390], [390, 844], [370, 470]] as const;
  const hits = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
  const seeds = [0, ...Array.from({ length: 60 }, (_, i) => i * 7919 + 1)];
  it('nothing overlaps or leaves the picture, whichever shape is large, in any layout', () => {
    for (const [w, h] of sizes) for (const seed of seeds) for (let main = 0; main < SHAPES.length; main++) {
      const l = layout(w, h, main, planOf(seed));
      const all: [string, Rect][] = [...Object.entries(l.shapes), ['song', l.song], ['foot', l.foot]];
      const bad = all.flatMap(([name, r], i) => [
        ...(r.w > 40 && r.h > 40 && r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 0.01 && r.y + r.h <= h + 0.01 ? [] : [name]),
        ...all.slice(i + 1).flatMap(([other, q]) => (hits(r, q) ? [`${name} on ${other}`] : [])),
      ]);
      expect(bad, `seed ${seed} at ${w}×${h}`).toEqual([]);
      const area = (r: Rect) => r.w * r.h;
      expect(Object.values(l.shapes).every((r) => area(r) <= area(l.shapes[l.big]!)), `seed ${seed} at ${w}×${h}`).toBe(true);
    }
  });
  it('the song stays where it is, and every shape has its turn in the large place', () => {
    for (const seed of seeds) {
      const all = SHAPES.map((_, main) => layout(1920, 1080, main, planOf(seed)));
      expect(new Set(all.map((l) => l.big)).size).toBe(SHAPES.length);
      for (const l of all) expect(l.song).toEqual(layout(1920, 1080, 0).song);
    }
    const [a, b] = [layout(1920, 1080, 0), layout(1920, 1080, 1)];
    // the first of the small ones is the next large one
    expect(b.shapes.relief).toEqual(a.shapes.rings);
    expect(between(a.shapes.rings!, b.shapes.relief!, 1)).toEqual(b.shapes.relief);
  });
  it('a number is always the same layout, and another number another one', () => {
    expect(planOf(4821)).toEqual(planOf(4821));
    expect(new Set(seeds.map((s) => JSON.stringify(planOf(s)))).size).toBe(seeds.length);
    expect(Object.keys(layout(1920, 1080, 3, planOf(0), 'tunnel').shapes)).not.toContain('tunnel');
  });
  it('parts fill the strip and stay wide enough for a finger; a long song shows the ones around the playhead', () => {
    const few = cells([2, 4, 2], 600, 0);
    expect(few.map((c) => c.i)).toEqual([0, 1, 2]);
    expect(few[1].w).toBeGreaterThan(few[0].w);
    expect(few[2].x + few[2].w).toBeCloseTo(600);
    const many = cells(new Array(40).fill(1), 370, 20);
    expect(many.some((c) => c.i === 20)).toBe(true);
    expect(many.every((c) => c.w >= MIN_CELL - 0.01)).toBe(true);
    expect(cells(new Array(40).fill(1), 370, 39).at(-1)!.i).toBe(39);
    expect(cells([], 370, -1)).toEqual([]);
  });
});

describe('Board: camera', () => {
  const l = layout(1920, 1080, 0);
  const big = l.shapes.rings!;
  const small = [l.shapes.relief!, l.shapes.knot!];
  const T = 8;
  it('never shows what is outside the stage, and keeps its proportions', () => {
    for (let n = 0; n < 40; n++) for (let bar = 0; bar <= T; bar += 0.25) {
      const v = look({ since: bar, into: bar, left: T - bar }, T, n, 5, l.stage, big, small);
      expect(v.x).toBeGreaterThanOrEqual(l.stage.x - 0.01);
      expect(v.y).toBeGreaterThanOrEqual(l.stage.y - 0.01);
      expect(v.x + v.w).toBeLessThanOrEqual(l.stage.x + l.stage.w + 0.01);
      expect(v.y + v.h).toBeLessThanOrEqual(l.stage.y + l.stage.h + 0.01);
      expect(v.w / v.h).toBeCloseTo(l.stage.w / l.stage.h);
    }
  });
  it('everything is seen when shapes change places and when the part ends; short parts are left alone', () => {
    const at = (since: number, into: number, left: number) => near({ since, into, left }, T);
    expect([at(0, 0, 8), at(1, 1, 7), at(8, 8, 8), at(5, 5, 0)]).toEqual([0, 0, 0, 0]);
    expect(at(4, 4, 4)).toBe(1);
    expect(at(4, Infinity, Infinity)).toBe(1);
    for (let b = 0; b <= 2; b += 0.1) expect(at(b, b, 2 - b)).toBeLessThan(0.05);
  });
  it('moves slowly: no jump inside a turn, nor where a held part begins again', () => {
    for (let n = 0; n < 20; n++) {
      let was = l.stage;
      for (let i = 0; i <= 8 * 60; i++) {
        const bar = i / 60;
        // the part is four bars long and goes round
        const now = look({ since: bar, into: bar % 4, left: 4 - (bar % 4) }, T, n, 5, l.stage, big, small);
        expect(Math.abs(now.x - was.x) + Math.abs(now.w - was.w)).toBeLessThan(l.stage.w * 0.05);
        was = now;
      }
    }
  });
});

describe('Board: what it knows of the track', () => {
  it('names the parts of a song and weighs them', () => {
    const p = song();
    const s = sectionsOf(p);
    expect(s.song).toBe(true);
    expect(s.items.map((x) => [x.name, x.start, x.bars])).toEqual([['Intro', 0, 2], ['Drop', 2, 4], ['B', 6, 2]]);
    expect(Math.max(...s.items[1].energy)).toBe(1);
    expect(s.items[0].energy[0]).toBeLessThan(0.6);
    expect(placeIn(s, { bar: 4, pattern: 0, pos: 0 })).toEqual({ i: 1, bar: 2 });
    p.tracks.forEach((t) => (t.muted = true));
    expect(sectionsOf(p).items.flatMap((x) => x.energy).every((e) => e === 0)).toBe(true);
  });
  it('shows the scenes that hold clips in Session, and copes with an empty project', () => {
    const p = oneBarProject();
    expect(sectionsOf(p).items.map((x) => x.scene)).toEqual([0]);
    p.patterns.forEach((pt) => pt.has.fill(false));
    const s = sectionsOf(p);
    expect(s.items).toEqual([]);
    expect(placeIn(s, NO_POSITION).i).toBe(-1);
    expect(ringTracks(p)).toEqual([]);
  });
  it('a ring holds the bar as it is written; a track with a length of its own moves against it', () => {
    const p = oneBarProject();
    expect(on(p, KICK, NO_POSITION)).toEqual([0, 4, 8, 12]);
    expect(on(p, KICK, at(p, 32))).toEqual([0, 4, 8, 12]);
    p.patterns[0].trackLen[KICK] = 12; // hits on 0, 4, 8 of 12
    p.patterns[0].steps[KICK][4].on = false;
    expect(on(p, KICK, at(p, TRAIL))).toEqual([0, 8, 12]);
    expect(on(p, KICK, at(p, 16 + TRAIL))).toEqual([4, 8]);
  });
  it('ahead of the playhead lies the next bar: the next part, or the one asked for', () => {
    const p = song();
    const snare = trackOf(p, 'Snare');
    const pos = at(p, 16 + 8, { bar: 1 });
    pos.tracks[snare] = { clip: null, queued: null, pos: -1 };
    expect(on(p, snare, pos)).toEqual([]); // 12 is this bar's, still the intro; 4 is behind
    pos.step = 12; pos.g = 28;
    expect(on(p, snare, pos)).toEqual([4]); // the drop
    expect(on(p, snare, pos, { jump: { start: 6, bars: 2 }, hold: null })).toEqual([]);
    expect(on(p, snare, pos, { jump: null, hold: { start: 0, bars: 2 } })).toEqual([]);
  });
  it('a clip that waits for its bar is already seen after it', () => {
    const p = song();
    p.mode = 'session';
    const pos = at(p, 12);
    pos.tracks[KICK].queued = 1;
    expect(on(p, KICK, pos)).toEqual([0, 8, 12]);
  });
});

describe('Board: sound to picture', () => {
  it('puts lows on the left and keeps silence flat', () => {
    const spec = new Float32Array(4096).fill(-120);
    expect(Math.max(...landscape(spec, 48000))).toBe(0);
    spec[Math.round(60 / (24000 / 4096))] = -20;
    const l = landscape(spec, 48000);
    expect(l.length).toBe(COLUMNS);
    expect(l.indexOf(Math.max(...l))).toBeLessThan(COLUMNS / 4);
  });
  it('a pure tone makes an oval, silence a point', () => {
    const tone = Float32Array.from({ length: 8192 }, (_, i) => 0.5 * Math.sin((i / 480) * Math.PI * 2));
    const k = knot(tone, 1);
    const [a, b] = [0, 240 * 3].map((i) => [k[i], k[i + 1], k[i + 2]]);
    // one turn later it is at the same place
    a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 2));
    const soft = Math.max(...knot(tone, 0.2));
    expect(soft).toBeGreaterThan(0.2);
    expect(soft).toBeLessThan(Math.max(...k));
    const loud = knot(tone, 9);
    for (let i = 0; i < loud.length; i += 3) expect(Math.hypot(loud[i], loud[i + 1], loud[i + 2])).toBeLessThanOrEqual(1.0001);
    expect(knot(new Float32Array(8192), 4).every((v) => v === 0)).toBe(true);
  });
  it('the walls of the tunnel go once round without a gap', () => {
    expect([0, 0.25, 0.5, 0.75, 1].map(wall)).toEqual([[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]]);
    for (let u = 0; u < 1; u += 0.01) expect(Math.hypot(wall(u)[0] - wall(u + 0.01)[0], wall(u)[1] - wall(u + 0.01)[1])).toBeLessThan(0.1);
  });
  it('the wave stands still: it starts where it goes up through zero', () => {
    const wave = Float32Array.from({ length: 4096 }, (_, i) => Math.sin((i + 37) / 40));
    const i = steady(wave, 100, 1000);
    expect(wave[i - 1]).toBeLessThanOrEqual(0);
    expect(wave[i]).toBeGreaterThan(0);
  });
});

describe('Stage: what is held over a song', () => {
  const p = song();
  /** plays `n` steps and says which bar every bar line fell on */
  function run(st: Stage, from: number, n: number, loop: Project['arrLoop'] = null, act: (i: number) => void = () => {}) {
    const bars: number[] = [];
    let pos = from;
    for (let i = 0; i < n; i++) {
      act(i);
      pos = st.at(p.arr, pos);
      expect(pos % BAR_STEPS).toBe((from + i) % BAR_STEPS);
      if (pos % BAR_STEPS === 0) bars.push(pos / BAR_STEPS);
      pos = st.next(p.arr, loop, pos);
    }
    return bars;
  }
  it('goes to a part exactly on the bar line', () => {
    const st = new Stage();
    expect(run(st, 0, 64, null, (i) => { if (i === 5) st.jump = { start: 6, bars: 2 }; })).toEqual([0, 6, 7, 0]);
    expect(st.jump).toBeNull();
  });
  it('keeps a part going round, and then the song goes on', () => {
    const st = new Stage();
    const bars = run(st, 0, 16 * 7, null, (i) => { if (i === 3) st.hold = { start: 0, bars: 2 }; if (i === 16 * 5 + 2) st.hold = null; });
    expect(bars).toEqual([0, 1, 0, 1, 0, 1, 2]);
  });
  it('the loop of the project comes back', () => {
    const st = new Stage();
    const loop = { start: 2, bars: 1 };
    st.hold = { start: 0, bars: 2 };
    expect(run(st, 0, 16 * 7, loop, (i) => { if (i === 16 * 3 + 1) st.hold = null; })).toEqual([0, 1, 0, 1, 2, 2, 2]);
  });
  it('a held part gives way to the one jumped to', () => {
    const st = new Stage();
    st.hold = { start: 0, bars: 2 };
    expect(run(st, 0, 64, null, (i) => { if (i === 1) st.jump = { start: 6, bars: 2 }; })).toEqual([0, 6, 7, 6]);
  });
  it('forgets a part that is no longer there, and everything on Stop', () => {
    const st = new Stage();
    st.jump = st.hold = { start: arrBars(p.arr), bars: 2 };
    expect(run(st, 0, 16)).toEqual([0]);
    expect([st.jump, st.hold]).toEqual([null, null]);
    st.hold = { start: 0, bars: 1 };
    st.lowsOut = true;
    st.clear();
    expect([st.jump, st.hold, st.lowsOut]).toEqual([null, null, false]);
  });
});
