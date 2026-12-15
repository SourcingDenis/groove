import { describe, expect, it } from 'vitest';
import { defaultProject, type Key } from '../src/model';
import { MOODS } from '../src/lab/generate';
import { anySpark, filterIdeas, fmtSeconds, freeScene, makeSpark, missingKinds, SPARK_WHATS, sparkProject, sparkTargets } from '../src/ideas';

const key: Key = { root: 9, scale: 'minor' };

describe('sparks', () => {
  it('are deterministic for a seed and differ between seeds', () => {
    expect(makeSpark('melody', key, 42)).toEqual(makeSpark('melody', key, 42));
    expect(makeSpark('melody', key, 42)).not.toEqual(makeSpark('melody', key, 43));
  });

  it('every kind makes notes, with a sound for each part, in a playable range', () => {
    for (const { id } of SPARK_WHATS) {
      for (const seed of [1, 7, 99, 1234]) {
        const s = makeSpark(id, key, seed);
        expect(s.parts.length, id).toBeGreaterThan(0);
        expect(s.parts.some((p) => p.hits.length > 0), id).toBe(true);
        for (const p of s.parts) {
          expect(p.patch.kind).toBe(p.kind);
          for (const h of p.hits) {
            expect(h.step).toBeGreaterThanOrEqual(0);
            expect(h.step).toBeLessThan(s.bars * 16);
            if (!['kick', 'snare', 'hat'].includes(p.kind)) for (const n of h.notes) { expect(n, `${id} ${n}`).toBeGreaterThanOrEqual(24); expect(n, `${id} ${n}`).toBeLessThanOrEqual(96); }
          }
        }
      }
    }
  });

  it('a beat is three drum parts, a groove adds chords and bass', () => {
    expect(makeSpark('beat', key, 5).parts.map((p) => p.kind)).toEqual(['kick', 'snare', 'hat']);
    expect(makeSpark('groove', key, 5).parts.map((p) => p.kind)).toEqual(['kick', 'snare', 'hat', 'chord', 'bass']);
    const moods = new Set(Array.from({ length: 40 }, (_, i) => makeSpark('melody', key, i).mood));
    expect([...moods].every((m) => MOODS.some((x) => x.id === m))).toBe(true);
    expect(moods.size).toBeGreaterThan(1);
    const kinds = new Set(Array.from({ length: 12 }, (_, i) => anySpark(key, i).what));
    expect(kinds.size).toBe(SPARK_WHATS.length);
  });

  it('a spark project plays the spark in scene 1 with its sounds, at the given tempo', () => {
    const s = makeSpark('groove', key, 11);
    const p = sparkProject(s, 97);
    expect(p.bpm).toBe(97);
    expect(p.key).toEqual(key);
    expect(p.current).toBe(0);
    for (const part of s.parts) {
      const t = p.tracks.findIndex((x) => x.kind === part.kind);
      expect(p.tracks[t].patch?.kind).toBe(part.kind);
      expect(p.patterns[0].steps[t].filter((x) => x.on).length).toBe(new Set(part.hits.map((h) => h.step)).size);
    }
    // every other scene is empty
    expect(p.patterns.slice(1).every((pt) => pt.steps.every((row) => row.every((x) => !x.on)))).toBe(true);
  });
});

describe('putting a spark into a project', () => {
  it('finds a scene whose clips on the target tracks are empty', () => {
    const p = defaultProject();
    const s = makeSpark('bass', key, 3);
    const tracks = sparkTargets(p, s);
    expect(tracks).toEqual([p.tracks.findIndex((t) => t.kind === 'bass')]);
    p.patterns.forEach((pt) => pt.steps[tracks[0]].forEach((x) => (x.on = false)));
    expect(freeScene(p, tracks)).toBe(0);
    p.patterns[0].steps[tracks[0]][0].on = true;
    expect(freeScene(p, tracks)).toBe(1);
    p.patterns.forEach((pt) => (pt.steps[tracks[0]][0].on = true));
    expect(freeScene(p, tracks)).toBe(-1);
  });

  it('names the track kinds a project lacks', () => {
    const p = defaultProject();
    p.tracks = p.tracks.filter((t) => t.kind !== 'bell');
    expect(missingKinds(p, makeSpark('bell', key, 1))).toEqual(['bell']);
    expect(missingKinds(p, makeSpark('bass', key, 1))).toEqual([]);
  });
});

describe('the list', () => {
  const ideas = [
    { kind: 'voice' as const, fav: false, name: 'Chorus hum', note: 'verse?', created: 1 },
    { kind: 'spark' as const, fav: true, name: 'Spark · Bass', note: '', created: 3 },
    { kind: 'loop' as const, fav: false, name: 'Loop A', note: 'dark CHORDS', created: 2 },
  ];
  it('is newest first and filters by kind, favourite and text', () => {
    expect(filterIdeas(ideas, 'all').map((i) => i.created)).toEqual([3, 2, 1]);
    expect(filterIdeas(ideas, 'fav').map((i) => i.name)).toEqual(['Spark · Bass']);
    expect(filterIdeas(ideas, 'voice').map((i) => i.name)).toEqual(['Chorus hum']);
    expect(filterIdeas(ideas, 'all', 'chords').map((i) => i.name)).toEqual(['Loop A']);
    expect(filterIdeas(ideas, 'all', '  HUM ').map((i) => i.name)).toEqual(['Chorus hum']);
  });
  it('formats lengths', () => {
    expect(fmtSeconds(7.4)).toBe('0:07');
    expect(fmtSeconds(83)).toBe('1:23');
  });
});
