import { describe, expect, it } from 'vitest';
import { features, story } from '../src/ui/site/content';
import { BLOCKS, MELODY, plays, SCENES, SECTIONS, SONG_BARS, TRACKS } from '../src/ui/site/story/beat';
import { CHAPTERS, H, placeAt, W } from '../src/ui/site/story/place';
import { anchorOf, keyStep, nearest, WheelGesture } from '../src/ui/site/story/gesture';
import { advance, chapterAt, REST, rushTo, sceneOpacity, sceneTime } from '../src/ui/site/story/progress';

const N = CHAPTERS.length;

describe('story progress', () => {
  it('the ends belong to the first and the last chapter', () => {
    expect([0, 0.99, 1, 7.5, 8].map((p) => chapterAt(p, N))).toEqual([0, 0, 1, 7, 7]);
  });
  it('a scene has played out before the blocks leave it', () => {
    expect(sceneTime(3, 3)).toBe(0);
    expect(sceneTime(3.8, 3)).toBe(1);
  });
  it('a chapter being read shows its scene alone', () => {
    for (let c = 0; c < N; c++) {
      for (let i = 0; i < N; i++) expect(sceneOpacity(c + 0.5, i, N), `${i} at ${c}`).toBe(i === c ? 1 : 0);
    }
    expect(sceneOpacity(0, 0, N)).toBe(1);
    expect(sceneOpacity(N, N - 1, N)).toBe(1);
  });
});

describe('story time', () => {
  /** seconds until it stands still, and where */
  const run = (p: number, chapter: number) => {
    const rush = rushTo(p, chapter);
    let s = 0;
    for (let next = advance(p, chapter, rush, 1 / 60); next !== p; next = advance(p, chapter, rush, 1 / 60)) { p = next; s += 1 / 60; }
    return { p, s };
  };
  it('comes to rest on a finished scene, whichever way the chapter was reached', () => {
    for (const from of [0, 1.3, 2.9, 3, 3.5, 3.77, 3.95, 6.77, 7.77]) expect(run(from, 3).p, `from ${from}`).toBe(3 + REST);
    for (let c = 0; c < N; c++) {
      expect(sceneTime(c + REST, c)).toBe(1);
      expect(sceneOpacity(c + REST, c, N)).toBe(1);
    }
  });
  it('hurries to the chapter, then lets its scene play', () => {
    expect(run(7 + REST, 0).s).toBeLessThan(1);
    const whole = run(2 + REST, 3).s;
    // two seconds of the scene and the flight to it
    expect(whole).toBeGreaterThan(2);
    expect(whole).toBeLessThan(3);
    expect(advance(0, 5, rushTo(0, 5), 0.81)).toBe(5);
  });
});

describe('story gestures', () => {
  /** a trackpad swipe: a push that grows, then a tail that fades for more than a second */
  const swipe = (dir: number, at = 0) => [2, 9, 30, 60, ...Array.from({ length: 80 }, (_, i) => 60 * 0.95 ** i)].map((d, i) => [d * dir, at + i * 16] as const);
  const steps = (events: (readonly [number, number])[], busy: (t: number) => boolean = () => false) => {
    const g = new WheelGesture();
    return events.map(([d, t]) => g.push(d, t, busy(t))).filter((d) => d !== 0);
  };
  it('one swipe is one step, tail and all', () => {
    expect(steps(swipe(1))).toEqual([1]);
    expect(steps(swipe(-1))).toEqual([-1]);
  });
  it('a second swipe counts even while the first one is fading', () => {
    expect(steps([...swipe(1).slice(0, 60), ...swipe(1, 60 * 16)])).toEqual([1, 1]);
    expect(steps([...swipe(1).slice(0, 20), ...swipe(-1, 20 * 16)])).toEqual([1, -1]);
  });
  it('wheel notches in one go are one step, after a pause another', () => {
    expect(steps([[100, 0], [100, 60], [100, 120], [100, 500]])).toEqual([1, 1]);
  });
  it('swipes in quick succession all count', () => {
    expect(steps([0, 1, 2, 3].flatMap((k) => swipe(1, k * 320).slice(0, 20)))).toEqual([1, 1, 1, 1]);
  });
  it('a wheel kept turning goes on step by step', () => {
    expect(steps(Array.from({ length: 24 }, (_, i) => [100, i * 60] as const))).toEqual([1, 1, 1]);
  });
  it('a gesture begun while the page scrolls freely is spent, its tail turns nothing later', () => {
    expect(steps(swipe(1), (t) => t < 300)).toEqual([]);
  });
  it('a touch too light to mean anything does nothing', () => {
    expect(steps([[1, 0], [2, 16], [1, 32]])).toEqual([]);
  });
  it('every chapter has its own anchor inside the track', () => {
    for (let c = 0; c < N; c++) {
      const y = anchorOf(c, N, 4000);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(4000);
      expect(nearest(y, N, 4000)).toBe(c);
    }
    expect(nearest(0, N, 4000)).toBe(0);
    expect(nearest(4000, N, 4000)).toBe(N - 1);
    expect(nearest(0, N, 0)).toBe(0);
  });
  it('knows the keys that scroll a page', () => {
    expect([keyStep('ArrowDown', false), keyStep(' ', false), keyStep(' ', true), keyStep('PageUp', false), keyStep('Tab', false)]).toEqual([1, 1, -1, -1, 0]);
  });
});

describe('story blocks', () => {
  const each = (f: (t: number, j: number) => void) => TRACKS.forEach((_, t) => { for (let j = 0; j < BLOCKS; j++) f(t, j); });

  it('stay on the stage with a real size all the way through', () => {
    for (let p = 0; p <= N; p += 0.05) {
      each((t, j) => {
        const b = placeAt(p, t, j, p * 37);
        const at = `track ${t} block ${j} at ${p.toFixed(2)}`;
        for (const v of Object.values(b)) expect(Number.isFinite(v), at).toBe(true);
        expect(b.w, at).toBeGreaterThan(0);
        expect(b.h, at).toBeGreaterThan(0);
        expect(b.x, at).toBeGreaterThanOrEqual(-1);
        expect(b.y, at).toBeGreaterThanOrEqual(-1);
        expect(b.x + b.w, at).toBeLessThanOrEqual(W + 1);
        expect(b.y + b.h, at).toBeLessThanOrEqual(H + 1);
      });
    }
  });
  it('do not jump where one chapter hands over to the next', () => {
    for (let c = 1; c < N; c++) {
      each((t, j) => {
        const a = placeAt(c - 1e-9, t, j, 5);
        const b = placeAt(c, t, j, 5);
        for (const k of Object.keys(a) as (keyof typeof a)[]) expect(a[k], `${k} of ${t}/${j} into ${CHAPTERS[c]}`).toBeCloseTo(b[k], 3);
      });
    }
  });
});

describe('story content', () => {
  it('has a text for every chapter, linked to pages that exist', () => {
    const ids = features().map((f) => f.id);
    expect(story()).toHaveLength(N);
    for (const c of story()) for (const l of c.links) expect(ids).toContain(l);
    // every feature page is reachable from the story
    expect(new Set(story().flatMap((c) => c.links))).toEqual(new Set(ids));
  });
  it('its song is made of the scenes, end to end, and its melody has one note at a time', () => {
    let bar = 0;
    SECTIONS.forEach(([a, n]) => { expect(a).toBe(bar); bar += n; });
    expect(bar).toBe(SONG_BARS);
    SCENES.forEach((_, s) => expect(TRACKS.some((_, t) => plays(s, t))).toBe(true));
    MELODY.forEach(([s, len], i) => expect(s + len).toBeLessThanOrEqual(MELODY[i + 1]?.[0] ?? 16));
  });
});
