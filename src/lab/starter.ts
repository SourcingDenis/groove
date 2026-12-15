import { defaultProject, emptyPattern, LENGTHS, type Key, type Project } from '../model';
import { Store } from '../store/store';
import { generateScene, newSeed, type MoodId, type PartKind } from './generate';
import { RANGE } from './phrase';

/** A style to start a project from: tempo, key, a mood and the shape of each part. */
export interface Genre {
  id: string;
  label: string;
  bpm: number;
  key: Key;
  density: number;
  swing: number;
  /** the mood every part is generated in */
  mood: MoodId;
  styles: Partial<Record<PartKind, string>>;
}

export const GENRES: Genre[] = [
  { id: 'techno', label: 'Techno', bpm: 130, key: { root: 9, scale: 'minor' }, density: 0.7, swing: 0, mood: 'hypnotic', styles: { drums: 'straight', bass: 'pulse', chords: 'pulse', melody: 'ostinato' } },
  { id: 'house', label: 'House', bpm: 124, key: { root: 0, scale: 'minor' }, density: 0.65, swing: 0.1, mood: 'nostalgic', styles: { drums: 'straight', bass: 'kick', chords: 'push', melody: 'arp' } },
  { id: 'hiphop', label: 'Hip-hop', bpm: 88, key: { root: 5, scale: 'dorian' }, density: 0.6, swing: 0.15, mood: 'melancholy', styles: { drums: 'broken', bass: 'walk', chords: 'pad', melody: 'motif' } },
  { id: 'lofi', label: 'Lo-fi', bpm: 78, key: { root: 2, scale: 'major' }, density: 0.55, swing: 0.2, mood: 'nostalgic', styles: { drums: 'half', bass: 'walk', chords: 'push', melody: 'motif' } },
  { id: 'trap', label: 'Trap', bpm: 140, key: { root: 9, scale: 'minor' }, density: 0.7, swing: 0, mood: 'anxious', styles: { drums: 'half', bass: 'drone', chords: 'pad', melody: 'motif' } },
  { id: 'darkwave', label: 'Dark ambient', bpm: 70, key: { root: 4, scale: 'minor' }, density: 0.5, swing: 0, mood: 'obscure', styles: { drums: 'poly', bass: 'drone', chords: 'swell', melody: 'fragments' } },
];

/**
 * A new project whose first scene is a ready beat in the genre's style: drums, chords, bass and melody that fit
 * together, over a clean set of scenes. The seed makes it reproducible; each call without one is different.
 */
export function starterProject(genre: Genre, seed = newSeed(), bars = 2): Project {
  const base = defaultProject();
  base.patterns = base.patterns.map((p, i) => (i === 0 ? emptyPattern(p.name, base.tracks.length) : p));
  base.bpm = genre.bpm;
  base.swing = genre.swing;
  base.key = { ...genre.key };
  const store = new Store(base);
  const idx = (kinds: string[]) => base.tracks.findIndex((t) => kinds.includes(t.kind));
  const r = generateScene(
    { key: genre.key, bars, density: genre.density, seed, mood: genre.mood },
    { bass: RANGE.bass, melody: RANGE.lead, chords: RANGE.chord },
    {},
    true,
    genre.styles,
  );
  const writes = [
    ...(r.drums ? ([['kick', r.drums.kick], ['snare', r.drums.snare], ['hat', r.drums.hat]] as const).map(([k, hits]) => ({ track: idx([k]), hits })) : []),
    { track: idx(['chord']), hits: r.chords },
    { track: idx(['bass']), hits: r.bass },
    { track: idx(['lead']), hits: r.melody },
  ].filter((w) => w.track >= 0);
  if (LENGTHS.includes(bars * 16)) store.setPhrase(0, bars, writes);
  return store.get();
}
