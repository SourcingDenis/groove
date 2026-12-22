import { defaultProject, emptyPattern, LENGTHS, NEW_BARS, type DeviceKind, type Key, type Project, type TrackKind } from '../model';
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
  /** the sound the style needs: a drum kit, presets per track kind, an effect on a track */
  sound?: {
    kit?: string;
    presets?: Partial<Record<TrackKind, string>>;
    fx?: { kind: TrackKind; device: DeviceKind; params: Record<string, number> }[];
  };
}

export const GENRES: Genre[] = [
  { id: 'techno', label: 'Techno', bpm: 130, key: { root: 9, scale: 'minor' }, density: 0.7, swing: 0, mood: 'hypnotic', styles: { drums: 'straight', bass: 'pulse', chords: 'pulse', melody: 'ostinato' } },
  { id: 'house', label: 'House', bpm: 124, key: { root: 0, scale: 'minor' }, density: 0.65, swing: 0.1, mood: 'nostalgic', styles: { drums: 'straight', bass: 'kick', chords: 'push', melody: 'arp' } },
  { id: 'hiphop', label: 'Hip-hop', bpm: 88, key: { root: 5, scale: 'dorian' }, density: 0.6, swing: 0.15, mood: 'melancholy', styles: { drums: 'broken', bass: 'walk', chords: 'pad', melody: 'motif' } },
  { id: 'lofi', label: 'Lo-fi', bpm: 78, key: { root: 2, scale: 'major' }, density: 0.55, swing: 0.2, mood: 'nostalgic', styles: { drums: 'half', bass: 'walk', chords: 'push', melody: 'motif' } },
  { id: 'trap', label: 'Trap', bpm: 140, key: { root: 9, scale: 'minor' }, density: 0.7, swing: 0, mood: 'anxious', styles: { drums: 'half', bass: 'drone', chords: 'pad', melody: 'motif' } },
  { id: 'darkwave', label: 'Dark ambient', bpm: 70, key: { root: 4, scale: 'minor' }, density: 0.5, swing: 0, mood: 'obscure', styles: { drums: 'poly', bass: 'drone', chords: 'swell', melody: 'fragments' } },
  // the underground ones: each brings the sound it needs, not just a tempo
  {
    id: 'dubtechno', label: 'Dub techno', bpm: 122, key: { root: 2, scale: 'minor' }, density: 0.4, swing: 0, mood: 'hypnotic',
    styles: { drums: 'straight', bass: 'drone', chords: 'push', melody: 'fragments' },
    sound: {
      kit: 'tech', presets: { kick: 'sub', hat: 'tech', chord: 'stab', bass: 'sub' },
      // the whole genre is a short chord into a long, dark echo
      fx: [{ kind: 'chord', device: 'delay', params: { time: 3, feedback: 0.68, damp: 2400, thin: 220, mix: 0.55 } }],
    },
  },
  {
    id: 'acid', label: 'Acid techno', bpm: 134, key: { root: 9, scale: 'pentaMinor' }, density: 0.75, swing: 0, mood: 'hypnotic',
    styles: { drums: 'straight', bass: 'pulse', chords: 'pulse', melody: 'sequence' },
    sound: { kit: 'tech', presets: { bass: 'acid', chord: 'stab' }, fx: [{ kind: 'bass', device: 'delay', params: { time: 2, feedback: 0.35, damp: 5000, thin: 120, mix: 0.25 } }] },
  },
  {
    id: 'hardtechno', label: 'Hard techno', bpm: 148, key: { root: 9, scale: 'phrygian' }, density: 0.8, swing: 0, mood: 'anxious',
    styles: { drums: 'straight', bass: 'kick', chords: 'pulse', melody: 'ostinato' },
    sound: { kit: 'tech', presets: { kick: 'hard', snare: 'clap', bass: 'offbeat' } },
  },
  {
    id: 'industrial', label: 'Industrial', bpm: 126, key: { root: 4, scale: 'phrygian' }, density: 0.7, swing: 0, mood: 'anxious',
    styles: { drums: 'straight', bass: 'pulse', chords: 'swell', melody: 'fragments' },
    sound: { kit: 'tech', presets: { kick: 'hard', snare: 'clap', bass: 'ebm' }, fx: [{ kind: 'snare', device: 'sat', params: { drive: 0.6, out: -2, mix: 0.7 } }] },
  },
  {
    id: 'breaks', label: 'Breaks', bpm: 132, key: { root: 7, scale: 'minor' }, density: 0.65, swing: 0.08, mood: 'obscure',
    styles: { drums: 'broken', bass: 'kick', chords: 'push', melody: 'echo' },
    sound: { kit: 'tech', presets: { snare: 'clap', bass: 'reese' } },
  },
  {
    id: 'minimal', label: 'Minimal', bpm: 126, key: { root: 0, scale: 'dorian' }, density: 0.45, swing: 0.12, mood: 'hypnotic',
    styles: { drums: 'poly', bass: 'pulse', chords: 'swell', melody: 'fragments' },
    sound: { kit: 'tech', presets: { snare: 'rim', bass: 'offbeat' } },
  },
];

/** The style's tempo, swing, key and sounds on the project in `store`; notes are not touched. */
export function applyGenre(store: Store, genre: Genre) {
  store.setBpm(genre.bpm);
  store.setSwing(genre.swing);
  store.setKey({ ...genre.key });
  const sound = genre.sound;
  if (!sound) return;
  const at = (kind: TrackKind) => store.get().tracks.findIndex((t) => t.kind === kind);
  if (sound.kit) store.applyKit(sound.kit);
  for (const [kind, preset] of Object.entries(sound.presets ?? {}) as [TrackKind, string][]) {
    const i = at(kind);
    if (i >= 0) store.setPreset(i, preset);
  }
  for (const fx of sound.fx ?? []) {
    const i = at(fx.kind);
    const id = i >= 0 ? store.addDevice(i, fx.device) : null;
    if (id) for (const [key, v] of Object.entries(fx.params)) store.setDeviceParam(i, id, key, v);
  }
}

/**
 * A new project whose first scene is a ready beat in the genre's style: drums, chords, bass and melody that fit
 * together, over a clean set of scenes. The seed makes it reproducible; each call without one is different.
 */
export function starterProject(genre: Genre, seed = newSeed(), bars = NEW_BARS): Project {
  const base = defaultProject();
  base.patterns = base.patterns.map((p, i) => (i === 0 ? emptyPattern(p.name, base.tracks.length) : p));
  const store = new Store(base);
  applyGenre(store, genre);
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
