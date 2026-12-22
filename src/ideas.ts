import { defaultProject, emptyPattern, type Key, type Project, type TrackKind } from './model';
import type { VoiceConfig } from './presets';
import { Store } from './store/store';
import { generateBass, generateChords, generateDrums, generateMelody, MOODS, STYLES, type GenHit } from './lab/generate';
import { mulberry32, randomPatch, type LabKind } from './lab/genome';
import { RANGE } from './lab/phrase';

/**
 * Ideas: the sketchbook. Anything worth keeping — a phrase sung into the phone, a random spark, the loop
 * playing right now — becomes an idea with its own audio, so every idea plays back instantly, even after the
 * project it came from has changed. Sparks and loops also keep what they were made from, so they can be
 * turned back into tracks.
 */

export type IdeaKind = 'voice' | 'spark' | 'loop';

/** What a spark makes: one part with a random sound, or a small groove. */
export type SparkWhat = 'bass' | 'melody' | 'chords' | 'bell' | 'beat' | 'groove';
export const SPARK_WHATS: { id: SparkWhat; label: string }[] = [
  { id: 'melody', label: 'Melody' },
  { id: 'bass', label: 'Bass' },
  { id: 'chords', label: 'Chords' },
  { id: 'bell', label: 'Bell' },
  { id: 'beat', label: 'Beat' },
  { id: 'groove', label: 'Groove' },
];

export interface SparkPart {
  kind: LabKind;
  patch: VoiceConfig;
  hits: GenHit[];
}

export interface Spark {
  what: SparkWhat;
  seed: number;
  bars: number;
  key: Key;
  /** the generator's mood (MOODS id) the spark was made in */
  mood?: string;
  parts: SparkPart[];
}

export interface Idea {
  id: string;
  kind: IdeaKind;
  name: string;
  note: string;
  fav: boolean;
  /** ms since epoch */
  created: number;
  bpm: number;
  key: Key;
  /** length of the audio in seconds */
  seconds: number;
  /** sparks and loops repeat: the audio loops at this point (the rest is the tail) */
  loopSec?: number;
  audio: Blob;
  spark?: Spark;
  /** sparks and loops: a project to open the idea in (a loop's scene is `current`) */
  project?: Project;
}

/** an idea is rendered to audio on the spot, so it is half as long as a new part */
const SPARK_BARS = 4;

/** the generator's shapes per part, without 'auto' */
const shapes = (kind: keyof typeof STYLES) => STYLES[kind].map((s) => s.id).filter((id) => id !== 'auto');
const STYLE_POOL = { bass: shapes('bass'), melody: shapes('melody'), chords: shapes('chords'), drums: shapes('drums') };

const pick = <T>(rng: () => number, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length) % xs.length];

/**
 * A random idea in the project's key: random styles, a random but safe sound for every part.
 * Pure and seeded: the same `what`, key and seed always give the same spark.
 */
export function makeSpark(what: SparkWhat, key: Key, seed: number, bars = SPARK_BARS): Spark {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const density = 0.45 + rng() * 0.4;
  const mood = pick(rng, MOODS).id;
  const o = { key, bars, density, seed, mood };
  const parts: SparkPart[] = [];
  const add = (kind: LabKind, hits: GenHit[]) => parts.push({ kind, patch: randomPatch(kind, rng), hits });
  const drums = () => {
    const d = generateDrums({ bars, density, seed, mood, style: pick(rng, STYLE_POOL.drums) });
    add('kick', d.kick);
    add('snare', d.snare);
    add('hat', d.hat);
    return d;
  };
  switch (what) {
    case 'melody':
      add('lead', generateMelody({ ...o, style: pick(rng, STYLE_POOL.melody), range: RANGE.lead, expressive: true }));
      break;
    case 'bell':
      add('bell', generateMelody({ ...o, style: pick(rng, STYLE_POOL.melody), range: RANGE.bell }));
      break;
    case 'bass':
      add('bass', generateBass({ ...o, style: pick(rng, STYLE_POOL.bass), range: RANGE.bass, expressive: true }));
      break;
    case 'chords':
      add('chord', generateChords({ ...o, style: pick(rng, STYLE_POOL.chords), range: RANGE.chord }));
      break;
    case 'beat':
      drums();
      break;
    case 'groove': {
      const d = drums();
      const chords = generateChords({ ...o, style: pick(rng, STYLE_POOL.chords), range: RANGE.chord });
      const per = Array.from({ length: bars }, (_, b) => chords.find((h) => h.step >= b * 16 && h.step < b * 16 + 16)?.notes ?? []);
      const kickSteps = d.kick.filter((h) => h.step < 16 && (h.prob ?? 1) >= 1).map((h) => h.step);
      add('chord', chords);
      add('bass', generateBass({ ...o, style: pick(rng, STYLE_POOL.bass), range: RANGE.bass, chords: per, kickSteps }));
      break;
    }
  }
  return { what, seed, bars, key: { ...key }, mood, parts };
}

/** A spark picked at random from every kind. */
export const anySpark = (key: Key, seed: number, bars = SPARK_BARS): Spark =>
  makeSpark(SPARK_WHATS[seed % SPARK_WHATS.length].id, key, seed, bars);

/**
 * A small project that plays the spark: the default tracks, its sounds on the matching tracks, its parts in
 * the first scene and every other clip empty. It is what a spark is rendered from and opened as.
 */
export function sparkProject(spark: Spark, bpm: number): Project {
  const base = defaultProject();
  base.patterns = base.patterns.map((p) => emptyPattern(p.name, base.tracks.length));
  base.bpm = bpm;
  base.key = { ...spark.key };
  base.current = 0;
  const store = new Store(base);
  const writes = spark.parts.flatMap((part) => {
    const track = base.tracks.findIndex((t) => t.kind === part.kind);
    if (track < 0) return [];
    store.setPatch(track, part.patch);
    return [{ track, hits: part.hits }];
  });
  store.setPhrase(0, spark.bars, writes);
  return store.get();
}

/** Puts a loop's project in a state to be opened: the scene it was kept from is the one shown. */
export function loopProject(project: Project): Project {
  const p: Project = JSON.parse(JSON.stringify(project));
  p.mode = 'session';
  return p;
}

/** The first scene whose clips on these tracks are all empty (where a spark can go without overwriting); -1 if none. */
export function freeScene(project: Project, tracks: number[]): number {
  const isFree = (i: number) => tracks.every((t) => !project.patterns[i].steps[t]?.some((s) => s.on));
  if (isFree(project.current)) return project.current;
  return project.patterns.findIndex((_, i) => isFree(i));
}

/** Which tracks of the project the spark's parts go to (the first track of each kind; -1 when there is none). */
export const sparkTargets = (project: Project, spark: Spark): number[] =>
  spark.parts.map((p) => project.tracks.findIndex((t) => t.kind === p.kind));

export type IdeaFilter = 'all' | 'fav' | IdeaKind;

/** Newest first, narrowed by the filter and a text search over the name and the note. */
export function filterIdeas<T extends Pick<Idea, 'kind' | 'fav' | 'name' | 'note' | 'created'>>(ideas: T[], filter: IdeaFilter, query = ''): T[] {
  const q = query.trim().toLowerCase();
  return ideas
    .filter((i) => (filter === 'all' ? true : filter === 'fav' ? i.fav : i.kind === filter))
    .filter((i) => !q || i.name.toLowerCase().includes(q) || i.note.toLowerCase().includes(q))
    .sort((a, b) => b.created - a.created);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A default name: what it is and when it was caught, e.g. "Voice 14:05" or "Spark · Bass 09:30". */
export function ideaName(label: string, at: number): string {
  const d = new Date(at);
  return `${label} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "0:07", "1:23" */
export function fmtSeconds(s: number): string {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${pad(t % 60)}`;
}

/** Kinds of track the spark needs that the project lacks. */
export const missingKinds = (project: Project, spark: Spark): TrackKind[] =>
  [...new Set(spark.parts.map((p) => p.kind))].filter((k) => !project.tracks.some((t) => t.kind === k));
