import { describe, expect, it } from 'vitest';
import { cellOf, flown, GLIDE, INTRO, laid, REST, tour, wall, word } from '../src/ui/site/hero';
import { BASS_LINE, decodeGrid, encodeGrid, GRID_KEY, ROWS, startGrid, type Grid } from '../src/lab/firstgrid';
import { firstBeatProject } from '../src/lab/firstbeat';
import { migrate } from '../src/model';
import { getPreset } from '../src/presets';
import { isTone } from '../src/engine/tones';
import { decodeSound, encodeSound, PHRASE, soundPatch, startSound } from '../src/lab/firstsound';
import { clampPatch } from '../src/lab/genome';
import { BEAT_HASH, parseRoute, SOUND_HASH, WALK_HASH } from '../src/ui/site/route';
import { firstMapProject } from '../src/lab/firstmap';
import { placesOf } from '../src/map';

const half = (g: Grid) => g.map((r) => r.slice(0, 8));

describe('hero picture', () => {
  it('the dot of the demonstration rests on a place, glides to the next and goes round', () => {
    const places = [{ x: 0.5, y: 0.5 }, { x: 0.9, y: 0.5 }];
    expect(tour(places, 0)).toEqual([0.5, 0.5]);
    expect(tour(places, REST + GLIDE / 2)[0]).toBeCloseTo(0.7, 6);
    expect(tour(places, REST + GLIDE)).toEqual([0.9, 0.5]);
    expect(tour(places, 2 * (REST + GLIDE))).toEqual([0.5, 0.5]);
  });
  it('the word stays inside its box, whatever its shape', () => {
    for (const [w, h] of [[270, 150], [900, 230], [700, 140], [400, 900]]) {
      const box = { x: 20, y: 300, w, h };
      const pads = word(box);
      expect(new Set(pads.map((p) => p.letter)).size).toBe(6);
      for (const p of pads) {
        expect(p.x).toBeGreaterThanOrEqual(20);
        expect(p.y).toBeGreaterThanOrEqual(300);
        expect(p.x + p.w).toBeLessThanOrEqual(20 + w);
        expect(p.y + p.h).toBeLessThanOrEqual(300 + h);
      }
    }
  });
  it('every cell of the grid gets a pad, and all have landed at the end', () => {
    const n = word({ x: 0, y: 0, w: 100, h: 100 }).length;
    for (const cells of [32, 64]) expect(new Set(Array.from({ length: n }, (_, i) => cellOf(i, n, cells))).size).toBe(cells);
    for (const i of [0, n - 1]) {
      expect(laid(i, n, 0)).toBe(0);
      expect(flown(i, n, 1)).toBe(0);
      expect(laid(i, n, 1)).toBe(1);
      expect(flown(i, n, INTRO)).toBeCloseTo(1, 6);
    }
  });
  it('the wall covers the screen', () => {
    for (const [w, h] of [[320, 568], [844, 390], [1440, 900], [2560, 1080]]) {
      const a = wall(w, h);
      expect(a.left).toBeLessThanOrEqual(0);
      expect(a.top).toBeLessThanOrEqual(0);
      expect(a.left + a.cols * a.cell).toBeGreaterThanOrEqual(w);
      expect(a.top + a.rows * a.cell).toBeGreaterThanOrEqual(h);
    }
  });
});

describe('the beat of the start page', () => {
  it('goes through its link and back, a bar and half a bar', () => {
    for (const g of [startGrid(), half(startGrid()), startGrid().map((r) => r.map(() => false))]) {
      expect(decodeGrid(encodeGrid(g))).toEqual(g);
      expect(parseRoute(BEAT_HASH + encodeGrid(g))).toEqual({ name: 'app' });
    }
    expect(encodeGrid(startGrid())).toBe('8888080822229220');
    for (const bad of ['', 'zz', '888808082222922', '8888080822229220ff', '8888-808']) expect(decodeGrid(bad)).toBeNull();
  });
  it('becomes a project with the same hits, notes, levels and sounds', () => {
    const g = startGrid();
    const p = firstBeatProject(g);
    const scene = p.patterns[0];
    expect(migrate(JSON.parse(JSON.stringify(p)))).not.toBeNull();
    ROWS.forEach((r, i) => {
      const t = p.tracks.findIndex((x) => x.name === r.track);
      expect(p.tracks[t]).toMatchObject({ kind: r.kind, vol: r.vol, preset: r.preset });
      expect(getPreset(r.kind, r.preset).id).toBe(r.preset);
      expect(scene.steps[t].map((s) => s.on)).toEqual(g[i]);
      if (r.kind === 'bass') scene.steps[t].forEach((s, k) => { if (s.on) expect(s.notes).toEqual([BASS_LINE[k]]); });
    });
    // nothing else plays
    expect(scene.has.filter(Boolean)).toHaveLength(ROWS.length);
  });
  it('half a bar goes round twice; an empty row holds no clip', () => {
    const g = half(startGrid());
    g[1] = g[1].map(() => false);
    const p = firstBeatProject(g);
    expect(p.patterns[0].steps[0].flatMap((s, i) => (s.on ? [i] : []))).toEqual([0, 4, 8, 12]);
    const bass = p.tracks.findIndex((t) => t.kind === 'bass');
    expect(p.patterns[0].steps[bass][11].notes).toEqual([BASS_LINE[3]]);
    expect(p.patterns[0].has[p.tracks.findIndex((t) => t.name === 'Snare')]).toBe(false);
  });
  it('the bass is computed, not synthesized live, and every step of it is in the key', () => {
    expect(isTone(getPreset('bass', ROWS[3].preset).config)).toBe(true);
    for (const n of BASS_LINE) expect([0, 3, 5, 7, 10]).toContain((n - GRID_KEY.root + 120) % 12);
  });
});

describe('the sound of the start page', () => {
  const made = { ...startSound(), table: 4, morph: 0.85, fold: 0.29, fm: 0.57, ratio: 3.5 };
  it('goes through its link and back', () => {
    for (const s of [startSound(), made]) expect(decodeSound(encodeSound(s))).toEqual(s);
    expect(parseRoute(`${SOUND_HASH}${encodeSound(made)}/${encodeGrid(startGrid())}`)).toEqual({ name: 'app' });
    const w = startSound().drawn;
    for (const bad of ['', w, `${w}.9.0.0.0.20`, `${w}.1.101.0.0.20`, `${w}.1.0.0.0.99`, `${w}.1.0.0.0.-9`, `short.1.0.0.0.20`]) expect(decodeSound(bad)).toBeNull();
  });
  it('is the lead of the project as it was, inside the ranges of the app, playing its line', () => {
    const p = firstBeatProject(startGrid(), made);
    const t = p.tracks.findIndex((x) => x.kind === 'lead');
    expect(p.tracks[t].patch).toEqual(soundPatch(made));
    expect(clampPatch(p.tracks[t].patch!, 'lead')).toMatchObject(soundPatch(made));
    expect(p.tracks[t].vol).toBe(-12); // VOLUME in labplayer.ts
    for (const [s, midi, len] of PHRASE) {
      expect(p.patterns[0].steps[t][s]).toMatchObject({ on: true, notes: [midi], len });
      expect([0, 3, 5, 7, 10]).toContain((midi - GRID_KEY.root) % 12);
    }
    expect(p.patterns[0].has[t]).toBe(true);
  });
});

describe('the map of the start page', () => {
  const names = { bare: 'Bare', denser: 'Denser', darker: 'Darker', contrast: 'Contrast' };
  it('stands five places around the beat, the same ones in the page and in the app', () => {
    const p = firstMapProject(startGrid(), names);
    expect(placesOf(p).map((q) => q.name).slice(1).sort()).toEqual(Object.values(names).sort());
    expect(firstMapProject(startGrid(), names)).toEqual(p);
    expect(p.patterns[0]).toEqual(firstBeatProject(startGrid()).patterns[0]);
    expect(parseRoute(WALK_HASH + encodeGrid(startGrid()))).toEqual({ name: 'app' });
  });
});
