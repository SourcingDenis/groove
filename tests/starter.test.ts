import { describe, expect, it } from 'vitest';
import { GENRES, starterProject } from '../src/lab/starter';
import { migrate } from '../src/model';
import { clampParams, defOf } from '../src/devices';
import { KITS, PRESETS } from '../src/presets';
import { UK } from '../src/lang/uk';
import { tourSeen, tourSeenVersion, tourSteps, tourToOffer, markTourSeen, TOUR, TOUR_VERSION } from '../src/tour';

describe('starter projects', () => {
  it.each(GENRES.map((g) => [g.id, g] as const))('%s: a beat with every part, in the genre tempo and key', (_, g) => {
    const p = starterProject(g, 42);
    expect(p.bpm).toBe(g.bpm);
    expect(p.key).toEqual(g.key);
    const has = (kind: string) => p.patterns[0].has[p.tracks.findIndex((t) => t.kind === kind)];
    for (const k of ['kick', 'snare', 'hat', 'chord', 'bass', 'lead']) expect(has(k), k).toBe(true);
    expect(p.patterns[0].length).toBe(128);
    // eight bars that differ, not one bar eight times over
    const row = (kind: string) => p.patterns[0].steps[p.tracks.findIndex((t) => t.kind === kind)];
    const kinds = (rows: string[]) => new Set(Array.from({ length: 8 }, (_, b) => JSON.stringify(rows.map((k) => row(k).slice(b * 16, b * 16 + 16))))).size;
    expect(kinds(['kick', 'snare', 'hat'])).toBeGreaterThanOrEqual(4);
    expect(kinds(['bass', 'chord', 'lead'])).toBeGreaterThanOrEqual(6);
    expect(p.patterns[1].has.some(Boolean)).toBe(false); // only the first scene is filled
    expect(migrate(JSON.parse(JSON.stringify(p)))).not.toBeNull(); // saves and loads
  });

  it.each(GENRES.map((g) => [g.id, g] as const))('%s: names real sounds and settings, and they reach the project', (_, g) => {
    expect(KITS.some((k) => k.id === g.sound.kit)).toBe(true);
    const p = starterProject(g, 1);
    // a style whose snare is a clap plays it on the clap's channel
    const clapped = g.sound.presets.snare === 'clapx';
    const of = (kind: string) => p.tracks.find((t) => (kind === 'snare' && clapped ? t.name === 'Clap' : t.kind === kind))!;
    if (clapped) expect(p.tracks.find((t) => t.name === 'Snare')!.preset).toBe(g.sound.kit);
    for (const [kind, id] of Object.entries(g.sound.presets)) {
      expect(PRESETS[kind as keyof typeof PRESETS].some((x) => x.id === id), `${kind}/${id}`).toBe(true);
      expect(of(kind).preset).toBe(id);
    }
    for (const [kind, set] of Object.entries(g.sound.mix ?? {})) for (const [key, v] of Object.entries(set)) {
      const t = of(kind);
      expect(key === 'tone' || key === 'decay' ? t.params[key] : t[key as 'vol'], `${kind}.${key}`).toBe(v);
    }
    for (const d of g.sound.fx ?? []) {
      const on = of(d.kind).devices.find((x) => x.kind === d.device)!;
      const known = defOf(d.device).params.map((x) => x.key);
      for (const key of Object.keys(d.params)) expect(known, `${d.device}.${key}`).toContain(key);
      expect(on.params).toMatchObject(clampParams(d.device, { ...on.params, ...d.params }));
    }
  });

  it('no two styles share a sound', () => {
    expect(new Set(GENRES.map((g) => JSON.stringify(g.sound))).size).toBe(GENRES.length);
  });

  it('is reproducible by seed and different between seeds', () => {
    const g = GENRES[0];
    for (const x of GENRES) expect(JSON.stringify(starterProject(x, 7))).toBe(JSON.stringify(starterProject(x, 7)));
    expect(JSON.stringify(starterProject(g, 7))).not.toBe(JSON.stringify(starterProject(g, 8)));
  });

  it('has a Ukrainian name for every genre', () => {
    for (const g of GENRES) expect(UK[g.label], g.label).toBeTruthy();
  });
});

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('what is new in the tour', () => {
  it('offers the full tour to a new visitor and nothing once it is seen', () => {
    const s = mem();
    expect(tourToOffer({ storage: s })).toBe('full');
    markTourSeen(s);
    expect(tourSeenVersion(s)).toBe(TOUR_VERSION);
    expect(tourSeen(s)).toBe(true);
    expect(tourToOffer({ storage: s })).toBeNull();
    expect(tourToOffer({ storage: mem(), webdriver: true })).toBeNull();
  });

  it('offers only the new steps to someone who saw the first tour', () => {
    const old = mem({ 'groove.tour': 'done' }); // written before tour versions existed
    expect(tourSeenVersion(old)).toBe(1);
    expect(tourToOffer({ storage: old })).toBe('new');
    const steps = tourSteps('new', 1);
    expect(steps[0].id).toBe('whatsnew');
    expect(steps.every((s) => (s.since ?? 1) > 1)).toBe(true);
    expect(steps.map((s) => s.id)).toEqual(expect.arrayContaining(['generate', 'projects', 'midi', 'arrangement2']));
    expect(steps.some((s) => s.id === 'welcome')).toBe(false);
  });

  it('the full tour has every step except the what-is-new card', () => {
    const full = tourSteps('full');
    expect(full.some((s) => s.newOnly)).toBe(false);
    expect(full.length).toBe(TOUR.length - 1);
    expect(full[0].id).toBe('welcome');
    expect(full[full.length - 1].id).toBe('done');
  });
});
