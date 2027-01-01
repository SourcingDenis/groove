import type { Key, Step } from '../model';
import { FIGURES, figureOf, type Figure } from './minimalbass';
import { foldInto, RANGE } from './phrase';

/**
 * Pattern generator, built around a mood rather than a genre template.
 *
 * A mood decides the harmony (chord colours, chromatic borrowings, how often chords change, whether the bass
 * sits on a pedal), the melodic language (which intervals, how a motif is developed: rising sequences for
 * anxiety, falling sighs for melancholy, a leap and a slow descent for nostalgia, repeated cells that drift
 * for hypnosis), the groove (rushed or laid back, ghost notes, odd groupings like 3+3+2, cycles that cross the
 * bar line) and how certain the notes are (steps that only play sometimes, or on every other pass).
 *
 * Within a mood a shape picks the figure (a motif, broken chords, an ostinato, fragments...); "auto" lets the
 * mood and the seed choose. Pure and seeded: the same options and seed always give the same notes.
 *
 * Notes are built on the project's tonic. Some moods use tones outside a diatonic scale on purpose (the flat
 * second of anxiety, the chromatic mediants of the obscure); `moodPalette` lists every pitch class a mood may use.
 */

export interface GenHit {
  step: number;
  notes: number[];
  vel: number;
  len: number;
  slide?: boolean;
  accent?: boolean;
  /** chance the step plays (0..1) */
  prob?: number;
  /** drums: 1..4 hits inside the step */
  ratchet?: number;
  /** -0.5..0.5 of a step: negative rushes, positive lays back */
  nudge?: number;
  /** [a, b]: plays only on pass a of every b passes through the clip */
  every?: [number, number];
  /** sound of this step only: filter cutoff (`tone`) and decay, both 0..1 (acid lines) */
  locks?: { tone?: number; decay?: number };
}

export type GenKind = 'bass' | 'melody' | 'chords';
export type PartKind = GenKind | 'drums';

export interface GenStyle { id: string; label: string; hint?: string }

// ------------------------------------------------------------------ moods

export type MoodId = 'anxious' | 'nostalgic' | 'obscure' | 'melancholy' | 'hypnotic';

/** A chord as intervals: `root` above the tonic, `q` above the chord's root. */
interface Chord { root: number; q: number[] }

const Q = {
  maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7],
  maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], dom7: [0, 4, 7, 10], m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9],
  mMaj7: [0, 3, 7, 11], m6: [0, 3, 7, 9], maj6: [0, 4, 7, 9], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], b9: [0, 4, 7, 10, 13], quartal: [0, 5, 10], quartal4: [0, 5, 10, 15],
  mb6: [0, 3, 7, 8], cluster: [0, 2, 3, 7], m11: [0, 3, 7, 10, 17], maj7s11: [0, 4, 7, 11, 18],
} satisfies Record<string, number[]>;
/** The chord qualities by name, for the progressions of the library. */
export const QUALITIES = Q;
const c = (root: number, q: number[]): Chord => ({ root, q });

interface MoodDef {
  id: MoodId;
  label: string;
  hint: string;
  /** melodic pool, as intervals over the tonic; `major` is true when the project key is major */
  scale: (major: boolean) => number[];
  progs: (major: boolean) => Chord[][];
  /** bars each chord lasts: picked by the seed from these */
  chordBars: number[];
  /** chance the bass holds the tonic under the whole progression */
  pedal: number;
  /** timing: positive lays back, negative rushes (fraction of a step on off-beat notes) */
  feel: number;
  /** melody: chance an optional note is left out, chance of a leap, motif sequence per repeat (scale steps) */
  rest: number;
  leap: number;
  seq: number;
  /** chance a strong beat holds a tension note that resolves on the next one */
  tension: number;
  /** the phrase comes home on the last chord, or stays open */
  resolve: boolean;
  /** chance an optional note becomes uncertain: plays sometimes, or only on some passes */
  doubt: number;
  /** melody rhythm cells: [onset, length] within a bar */
  cells: [number, number][][];
  /** accent grouping in 16ths for pulses (sums to 16) */
  groups: number[][];
  shapes: Record<PartKind, string[]>;
  /** loudness of the parts: low and high velocity */
  vel: [number, number];
  /** chord voicing: smooth close voicings, or spread (drop-2) for open, wistful colours */
  spread: boolean;
}

export const MOOD_DEFS: Record<MoodId, MoodDef> = {
  anxious: {
    id: 'anxious',
    label: 'Anxious',
    hint: 'Flat second, diminished chords and a tonic pedal; short insistent notes in 3+3+2, a motif that climbs each bar, rushed hats.',
    scale: () => [0, 1, 3, 5, 6, 7, 8, 10],
    progs: () => [
      [c(0, Q.min), c(1, Q.maj), c(0, Q.min), c(11, Q.dim7)],
      [c(0, Q.min), c(0, Q.mMaj7), c(0, Q.m7), c(0, Q.m6)],
      [c(0, Q.min), c(6, Q.dim), c(1, Q.maj), c(7, Q.b9)],
      [c(0, Q.mb6), c(8, Q.aug), c(1, Q.maj7), c(0, Q.min)],
      [c(0, Q.min), c(1, Q.maj), c(6, Q.m7b5), c(7, Q.b9)],
    ],
    chordBars: [1, 1, 2],
    pedal: 0.6,
    feel: -0.04,
    rest: 0.15,
    leap: 0.12,
    seq: 1,
    tension: 0.45,
    resolve: false,
    doubt: 0.2,
    cells: [
      [[0, 1], [1, 1], [2, 1], [4, 2], [6, 1], [7, 1], [8, 1], [9, 1], [10, 2], [12, 1], [14, 2]],
      [[0, 2], [3, 2], [6, 1], [8, 2], [11, 2], [14, 1], [15, 1]],
      [[0, 1], [2, 1], [3, 2], [6, 1], [8, 1], [10, 1], [11, 2], [14, 2]],
    ],
    groups: [[3, 3, 2, 3, 3, 2], [3, 3, 3, 3, 2, 2], [3, 3, 2, 2, 3, 3]],
    shapes: { bass: ['pulse', 'pulse', 'riff', 'walk'], melody: ['motif', 'sequence', 'ostinato', 'callresponse', 'develop', 'displace'], chords: ['pulse', 'pad'], drums: ['broken', 'straight'] },
    vel: [0.55, 0.95],
    spread: false,
  },
  nostalgic: {
    id: 'nostalgic',
    label: 'Nostalgic',
    hint: 'Major sevenths and ninths, the borrowed minor four; a leap up that sighs back down, chords pushed ahead of the bar, everything a little late.',
    scale: (major) => (major ? [0, 2, 4, 5, 7, 8, 9, 11] : [0, 2, 3, 5, 7, 8, 10]),
    progs: (major) =>
      major
        ? [
            [c(0, Q.maj7), c(9, Q.m9), c(5, Q.maj7), c(5, Q.m6)],
            [c(0, Q.maj9), c(4, Q.m7), c(5, Q.maj7), c(5, Q.madd9)],
            [c(5, Q.maj7), c(4, Q.m7), c(2, Q.m9), c(0, Q.maj7)],
            [c(9, Q.m9), c(5, Q.maj7), c(0, Q.add9), c(7, Q.sus4)],
            [c(0, Q.add9), c(11, Q.m7b5), c(9, Q.m7), c(5, Q.m6)],
          ]
        : [
            [c(0, Q.m9), c(8, Q.maj7), c(3, Q.maj7), c(10, Q.maj6)],
            [c(0, Q.m9), c(5, Q.m9), c(10, Q.add9), c(3, Q.maj7)],
            [c(8, Q.maj7), c(10, Q.add9), c(0, Q.m9), c(0, Q.m7)],
            [c(0, Q.m7), c(5, Q.dom7), c(8, Q.maj7), c(7, Q.m7)],
          ],
    chordBars: [1, 1, 2],
    pedal: 0.1,
    feel: 0.1,
    rest: 0.3,
    leap: 0.3,
    seq: -1,
    tension: 0.5,
    resolve: true,
    doubt: 0.15,
    cells: [
      [[0, 3], [3, 1], [4, 4], [10, 2], [12, 4]],
      [[2, 2], [4, 6], [12, 2], [14, 2]],
      [[0, 6], [6, 2], [8, 8]],
      [[0, 2], [3, 3], [6, 2], [8, 6], [14, 2]],
    ],
    groups: [[3, 3, 4, 3, 3], [4, 4, 4, 4], [6, 4, 6]],
    shapes: { bass: ['walk', 'riff', 'riff', 'kick'], melody: ['motif', 'callresponse', 'question', 'arp', 'register', 'modulate'], chords: ['push', 'pad', 'push'], drums: ['half', 'broken'] },
    vel: [0.45, 0.8],
    spread: true,
  },
  obscure: {
    id: 'obscure',
    label: 'Obscure',
    hint: 'Chromatic mediants, quartal and suspended chords that never settle; long tones, wide leaps, silence, and notes that come and go between passes.',
    scale: () => [0, 2, 3, 6, 7, 8, 11],
    progs: () => [
      [c(0, Q.min), c(8, Q.min), c(0, Q.min), c(11, Q.min)],
      [c(0, Q.sus2), c(1, Q.maj7), c(8, Q.sus2), c(0, Q.mb6)],
      [c(0, Q.quartal4), c(10, Q.quartal4), c(8, Q.quartal4), c(6, Q.quartal)],
      [c(0, Q.cluster), c(3, Q.aug), c(6, Q.min), c(0, Q.mMaj7)],
      [c(0, Q.min), c(4, Q.maj), c(8, Q.min), c(0, Q.sus2)],
    ],
    chordBars: [2, 2, 1],
    pedal: 0.4,
    feel: 0.03,
    rest: 0.5,
    leap: 0.55,
    seq: 0,
    tension: 0.3,
    resolve: false,
    doubt: 0.45,
    cells: [
      [[0, 7], [11, 5]],
      [[3, 5], [9, 1], [10, 6]],
      [[6, 10]],
      [[0, 3], [5, 2], [13, 3]],
    ],
    groups: [[5, 5, 6], [7, 9], [3, 5, 8]],
    shapes: { bass: ['drone', 'drone', 'pulse', 'riff'], melody: ['fragments', 'echo', 'arp', 'modulate', 'displace'], chords: ['swell', 'pad'], drums: ['poly', 'broken'] },
    vel: [0.35, 0.8],
    spread: false,
  },
  melancholy: {
    id: 'melancholy',
    label: 'Melancholy',
    hint: 'Natural minor that keeps falling: sighing pairs of notes, phrases that sink by a step each time, half-time drums with soft ghosts.',
    scale: (major) => (major ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10]),
    progs: (major) =>
      major
        ? [
            [c(9, Q.m7), c(5, Q.maj7), c(0, Q.maj), c(7, Q.maj)],
            [c(0, Q.maj), c(4, Q.m7), c(9, Q.m7), c(5, Q.maj)],
            [c(5, Q.maj7), c(7, Q.maj), c(4, Q.m7), c(9, Q.m7)],
          ]
        : [
            [c(0, Q.min), c(8, Q.maj), c(3, Q.maj), c(10, Q.maj)],
            [c(0, Q.m7), c(5, Q.m7), c(10, Q.maj), c(3, Q.maj7)],
            [c(0, Q.min), c(7, Q.min), c(8, Q.maj), c(5, Q.min)],
            [c(0, Q.madd9), c(8, Q.maj7), c(5, Q.m7), c(7, Q.m7)],
          ],
    chordBars: [1],
    pedal: 0.1,
    feel: 0.06,
    rest: 0.35,
    leap: 0.15,
    seq: -1,
    tension: 0.4,
    resolve: true,
    doubt: 0.1,
    cells: [
      [[0, 3], [3, 1], [4, 4], [8, 3], [11, 1], [12, 4]],
      [[4, 2], [6, 2], [8, 8]],
      [[0, 4], [6, 2], [8, 2], [10, 6]],
    ],
    groups: [[4, 4, 4, 4], [6, 6, 4], [8, 8]],
    shapes: { bass: ['walk', 'riff', 'drone', 'kick'], melody: ['motif', 'question', 'echo', 'fragments', 'develop', 'register'], chords: ['pad', 'push'], drums: ['half', 'half', 'broken'] },
    vel: [0.4, 0.8],
    spread: true,
  },
  hypnotic: {
    id: 'hypnotic',
    label: 'Hypnotic',
    hint: 'Barely moving harmony over a drone; cells of 3, 5 or 7 steps that run across the bar line and change one note at a time.',
    scale: (major) => (major ? [0, 2, 4, 5, 7, 9, 10] : [0, 2, 3, 5, 7, 9, 10]),
    progs: (major) =>
      major
        ? [[c(0, Q.add9), c(0, Q.add9), c(10, Q.maj), c(0, Q.add9)], [c(0, Q.maj7s11), c(2, Q.m7), c(0, Q.maj7s11), c(10, Q.add9)]]
        : [
            [c(0, Q.m7), c(0, Q.m7), c(10, Q.maj), c(0, Q.m7)],
            [c(0, Q.m9), c(5, Q.dom7), c(0, Q.m9), c(5, Q.dom7)],
            [c(0, Q.m11), c(10, Q.add9), c(8, Q.maj7), c(10, Q.add9)],
          ],
    chordBars: [2, 2, 1],
    pedal: 0.7,
    feel: 0,
    rest: 0.1,
    leap: 0.1,
    seq: 0,
    tension: 0.15,
    resolve: false,
    doubt: 0.25,
    cells: [[[0, 2], [3, 2], [6, 2], [9, 2], [12, 2]], [[0, 1], [2, 1], [3, 1], [5, 1], [6, 1], [8, 1], [10, 1], [11, 1], [13, 1], [14, 1]]],
    groups: [[3, 3, 3, 3, 4], [5, 5, 6], [3, 3, 2, 3, 3, 2]],
    shapes: { bass: ['pulse', 'riff', 'kick', 'drone'], melody: ['ostinato', 'ostinato', 'sequence', 'arp', 'displace'], chords: ['pulse', 'swell'], drums: ['poly', 'straight'] },
    vel: [0.5, 0.9],
    spread: false,
  },
};

export const MOODS: GenStyle[] = Object.values(MOOD_DEFS).map((m) => ({ id: m.id, label: m.label, hint: m.hint }));
export const DEFAULT_MOOD: MoodId = 'nostalgic';
const moodOf = (id: string | undefined): MoodDef => MOOD_DEFS[(id ?? '') as MoodId] ?? MOOD_DEFS[DEFAULT_MOOD];

// ----------------------------------------------------------------- shapes

const AUTO: GenStyle = { id: 'auto', label: 'Auto' };
export const BASS_STYLES: GenStyle[] = [
  AUTO,
  { id: 'pulse', label: 'Pulse', hint: 'An ostinato in the mood’s grouping (3+3+2…), with neighbour notes on the group ends.' },
  { id: 'walk', label: 'Walking', hint: 'Roots on the beats and passing notes that lead into the next chord.' },
  { id: 'drone', label: 'Drone', hint: 'Long held notes, a pedal, the odd fifth or tritone swelling under it.' },
  { id: 'riff', label: 'Riff', hint: 'A short hook with holes in it that comes back in every bar, on the kick and off the beat.' },
  { id: 'kick', label: 'With the kick', hint: 'Plays where the kick plays, and anticipates the next chord.' },
  { id: 'minimal', label: 'Minimal hook', hint: 'A two-bar hook of two to four notes: one of the five below, another with each take.' },
  { id: 'roll', label: 'Rolling', hint: 'Runs of sixteenths on one note each, with holes between them.' },
  { id: 'stab', label: 'Dub stabs', hint: 'A low pulse and short stabs that answer it from above.' },
  { id: 'acid', label: 'Acid', hint: 'Home in 3+3+2, a lift in eighths, a sparse answer and a glide.' },
  { id: 'hypno', label: 'Hypnotic', hint: 'A note every three sixteenths, against the kick, creeping up.' },
  { id: 'pluck', label: 'Plucky', hint: 'A few short plucks, now and then a leap, and a lot of air.' },
];
export const MELODY_STYLES: GenStyle[] = [
  AUTO,
  { id: 'motif', label: 'Motif', hint: 'A one-bar idea, repeated, sequenced and answered.' },
  { id: 'arp', label: 'Broken chords', hint: 'The chord tones in a pattern that turns over the bar.' },
  { id: 'ostinato', label: 'Ostinato', hint: 'A short cell that crosses the bar line and changes one note at a time.' },
  { id: 'fragments', label: 'Fragments', hint: 'A few long notes, wide leaps and silence.' },
  { id: 'callresponse', label: 'Call & response', hint: 'A short phrase that stops on an open note, then an answer that turns it upside down and comes home.' },
  { id: 'question', label: 'Question & answer', hint: 'The same opening twice: the first ends in the air, the second finds the way back to a chord tone.' },
  { id: 'sequence', label: 'Sequence', hint: 'A small figure repeated, each time a step higher or lower, then reset.' },
  { id: 'echo', label: 'Echo', hint: 'A phrase, then its last notes repeated quieter, sometimes an octave up.' },
  { id: 'register', label: 'Register answer', hint: 'The call low, the answer the same line an octave higher (or the other way round on the second pair).' },
  { id: 'develop', label: 'Development', hint: 'One idea turned over bar by bar: upside down, backwards, twice as slow, twice as fast, then home.' },
  { id: 'modulate', label: 'Modulation', hint: 'The same motif carried into the key of each new chord, and back home on the last bar.' },
  { id: 'displace', label: 'Displacement', hint: 'One motif that slides along the bar line, a little later each bar, so its accents move.' },
];
export const CHORD_STYLES: GenStyle[] = [
  AUTO,
  { id: 'pad', label: 'Held', hint: 'One voicing per chord, held.' },
  { id: 'push', label: 'Pushed', hint: 'Chords arrive an eighth early and are re-struck lightly.' },
  { id: 'pulse', label: 'Pulse', hint: 'Repeated hits in the mood’s grouping.' },
  { id: 'swell', label: 'Swells', hint: 'Long chords with gaps; some only on some passes.' },
];
export const DRUM_STYLES: GenStyle[] = [
  AUTO,
  { id: 'four', label: 'Four on the floor', hint: 'Kick on every beat without a break, snare on 2 and 4, hats between the beats.' },
  { id: 'kick', label: 'Kick only', hint: 'The kick alone: on every beat, with a few extra hits. Snare and hats stay out.' },
  { id: 'breaks', label: 'Breaks', hint: 'A funk break: doubled kicks, a loud backbeat and quiet snare hits around it.' },
  { id: 'dnb', label: 'Drum & bass', hint: 'Kick on one and just before the last beat, snare on 2 and 4. Made for a fast tempo.' },
  { id: 'twostep', label: '2-step', hint: 'UK garage: the kick skips a beat, the hats shuffle.' },
  { id: 'boombap', label: 'Boom bap', hint: 'Hip-hop: a heavy kick with pickups, a snare on 2 and 4, swung hats.' },
  { id: 'trap', label: 'Trap', hint: 'Snare on three, a syncopated kick, hats that roll from a medium density up.' },
  { id: 'electro', label: 'Electro', hint: 'A machine-like syncopated kick, snare on 2 and 4, running hats.' },
  { id: 'dembow', label: 'Dembow', hint: 'Reggaeton: kick on every beat, the snare in threes against it.' },
  { id: 'straight', label: 'Straight', hint: 'Kick on the beats, backbeat snare, the mood decides the hats.' },
  { id: 'broken', label: 'Broken', hint: 'A displaced kick and snare with ghost notes.' },
  { id: 'half', label: 'Half-time', hint: 'Snare on three, a slow heavy kick.' },
  { id: 'poly', label: 'Polyrhythm', hint: 'Cycles of 3, 5 or 7 steps running against the bar.' },
];
export const STYLES: Record<PartKind, GenStyle[]> = { bass: BASS_STYLES, melody: MELODY_STYLES, chords: CHORD_STYLES, drums: DRUM_STYLES };

export interface GenOptions {
  key: Key;
  bars: 1 | 2 | 4 | 8 | number;
  /** a shape id of the kind's STYLES, or 'auto' */
  style: string;
  mood?: MoodId | string;
  /** 0..1: how many of the possible notes are used */
  density: number;
  seed: number;
  /** MIDI range to stay in; default: the track kind's own */
  range?: [number, number];
  /** steps of the kick in the first bar (the bass can lock to them); default four on the floor */
  kickSteps?: number[];
  /** notes of the chord playing in each bar, if a chord clip exists (bass and melody follow them) */
  chords?: number[][];
  /** bass and lead only: allow slides and accents */
  expressive?: boolean;
  /** the progression to use instead of the mood's own (e.g. one heard in a bass line already there) */
  harmony?: BarChord[];
}

// ------------------------------------------------------------------ helpers

/** Small seeded generator (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const newSeed = () => Math.floor(Math.random() * 1e6);

type Rng = () => number;
const pick = <T>(rng: Rng, items: T[]): T => items[Math.floor(rng() * items.length) % items.length];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const pc = (n: number) => ((n % 12) + 12) % 12;
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Keep an optional note with a chance that grows with density (weight 1 at density 1 always plays). */
const chosen = (rng: Rng, w: number, density: number) => rng() < Math.min(1, w * (0.15 + 1.7 * clamp(density, 0, 1)));

/** Bjorklund-style even spread of `k` onsets over `n` steps, rotated by `rot`. */
export function euclid(k: number, n: number, rot = 0): boolean[] {
  return Array.from({ length: n }, (_, i) => k > 0 && (((i + rot) % n) * k) % n < k);
}

const isMajor = (k: Key) => k.scale === 'major';

/** A mono line: a note ends where the next begins, and never runs past the phrase. */
function fitLengths(hits: GenHit[], total: number): GenHit[] {
  const byStep = new Map<number, GenHit>();
  for (const h of hits) if (h.step >= 0 && h.step < total) byStep.set(h.step, h); // the later one wins
  const out = [...byStep.values()].sort((a, b) => a.step - b.step);
  out.forEach((h, i) => {
    const next = out[i + 1]?.step ?? total;
    h.len = Math.max(1, Math.min(h.len, next - h.step, total - h.step));
  });
  return out;
}

/** Every pitch class (absolute) a mood may use in this key: its melodic pool and every tone of its chords. */
export function moodPalette(mood: string, key: Key): number[] {
  const m = moodOf(mood);
  const major = isMajor(key);
  const set = new Set(m.scale(major).map((i) => pc(key.root + i)));
  for (const prog of m.progs(major)) for (const ch of prog) for (const t of ch.q) set.add(pc(key.root + ch.root + t));
  return [...set].sort((a, b) => a - b);
}

/** From this many bars on a part is a phrase of two halves: a statement, and an answer that goes further. */
const PHRASE = 8;

// ---------------------------------------------------------------- harmony

/** The chord of one bar: its root and its pitch classes (absolute). */
export interface BarChord { root: number; pcs: number[]; q?: number[] }

/** The chord of each bar for a mood: one progression from the seed, each chord held for one or two bars.
 * In a phrase of eight bars or more a progression that has come round does not end the same way twice: the last two
 * bars go to the end of another one. */
export function harmony(key: Key, mood: string, bars: number, seed: number): BarChord[] {
  const m = moodOf(mood);
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const prog = pick(rng, m.progs(isMajor(key)));
  const per = bars >= 2 ? pick(rng, m.chordBars) : 1;
  const others = m.progs(isMajor(key)).filter((x) => x.slice(-2).some((ch, i) => ch.root !== prog.at(i - 2)!.root));
  const turn = bars >= PHRASE && prog.length * per < bars && others.length ? pick(rng, others).slice(-2) : null;
  return Array.from({ length: bars }, (_, b) => {
    const ch = (turn && b >= bars - 2 && turn[b - bars + 2]) || prog[Math.floor(b / per) % prog.length];
    const root = pc(key.root + ch.root);
    return { root, pcs: [...new Set(ch.q.map((t) => pc(root + t)))], q: ch.q };
  });
}

/**
 * A progression that sits on a bass line already there: `roots` is the bass's root pitch class in each bar
 * (null where it is silent). Each bar gets a chord of the mood built on that root, the same chord every time
 * the root comes back; a root the mood has no chord on gets the scale's own triad. A bass that holds one note
 * (a pedal) leaves the mood's own progression moving above it.
 */
export function harmonyOverBass(key: Key, mood: string, roots: (number | null)[], seed: number): BarChord[] {
  const bars = roots.length;
  const own = harmony(key, mood, bars, seed);
  const heard = roots.filter((r): r is number => r !== null);
  if (new Set(heard.map(pc)).size <= 1) return own;
  const m = moodOf(mood);
  const major = isMajor(key);
  const rng = mulberry32(seed ^ 0x2545f491);
  const all = m.progs(major).flat();
  const scale = m.scale(major).map((i) => pc(key.root + i));
  const memo = new Map<number, BarChord>();
  let last: number | null = null;
  return roots.map((r0, b) => {
    const r = r0 === null ? last : pc(r0);
    if (r === null) return own[b];
    last = r;
    const hit = memo.get(r);
    if (hit) return hit;
    const fits = all.filter((ch) => pc(key.root + ch.root) === r);
    let q: number[];
    if (fits.length) q = pick(rng, fits).q;
    else {
      const third = [3, 4].find((i) => scale.includes(pc(r + i))) ?? (major ? 4 : 3);
      const fifth = [7, 6, 8].find((i) => scale.includes(pc(r + i))) ?? 7;
      q = [0, third, fifth];
    }
    const ch: BarChord = { root: r, pcs: [...new Set(q.map((t) => pc(r + t)))], q };
    memo.set(r, ch);
    return ch;
  });
}

/**
 * Chords under a melody that is already there: one chord per bar from the mood's vocabulary (the chords of its
 * progressions and the triads of its scale), chosen so the melody's long notes and strong beats are chord tones,
 * notes a semitone above a chord tone on a strong beat are avoided, the chords move the way the mood's
 * progressions move, and the phrase starts and ends near home. A Viterbi pass over the bars finds the best line;
 * the seed adds a little jitter, so another seed can give another good harmonisation. `roots` (a bass line
 * already there) fixes the root of a bar. A bar the melody leaves silent is chosen by how the chords move.
 */
export function harmonizeMelody(key: Key, mood: string, melody: GenHit[], bars: number, seed: number, roots?: (number | null)[]): BarChord[] {
  const own = harmony(key, mood, bars, seed);
  const notes = melody.filter((h) => h.notes.length && (h.prob ?? 1) > 0.3);
  if (!notes.length) return roots?.some((r) => r !== null) ? harmonyOverBass(key, mood, roots, seed) : own;
  const m = moodOf(mood);
  const major = isMajor(key);
  const scale = m.scale(major).map((i) => pc(key.root + i));
  const pal = new Set(moodPalette(m.id, key));
  const triad = (r: number): number[] => {
    const third = [3, 4].find((i) => scale.includes(pc(r + i))) ?? (major ? 4 : 3);
    const fifth = [7, 6, 8].find((i) => scale.includes(pc(r + i))) ?? 7;
    return [0, third, fifth];
  };
  // the vocabulary, as chords with absolute roots; the moves the progressions make between them
  const vocab: BarChord[] = [];
  const idOf = new Map<string, number>();
  const add = (root: number, q: number[]) => {
    const id = `${pc(root)}:${q.join(',')}`;
    if (!idOf.has(id)) { idOf.set(id, vocab.length); vocab.push({ root: pc(root), pcs: [...new Set(q.map((t) => pc(root + t)))], q }); }
    return idOf.get(id)!;
  };
  const moves = new Set<string>();
  for (const prog of m.progs(major)) {
    const ids = prog.map((ch) => add(key.root + ch.root, ch.q));
    ids.forEach((id, i) => moves.add(`${id}>${ids[(i + 1) % ids.length]}`));
  }
  for (const i of m.scale(major)) add(key.root + i, triad(pc(key.root + i)));
  if (roots) for (const r of roots) if (r !== null && !vocab.some((c) => c.root === pc(r))) add(r, triad(pc(r)));

  const rng = mulberry32(seed ^ 0x6a09e667);
  const tonic = pc(key.root);
  // how well chord c sits under bar b of the melody
  const fit = (c: BarChord, b: number): number => {
    const r = roots?.[b];
    if (r !== null && r !== undefined && c.root !== pc(r)) return -Infinity;
    let sum = 0, w = 0;
    for (const h of notes) {
      const from = Math.max(h.step, b * 16), to = Math.min(h.step + Math.max(1, h.len), b * 16 + 16);
      if (to <= from) continue;
      const strongOn = h.step >= b * 16 && h.step % 4 === 0;
      const wt = (to - from) * (strongOn ? 1.6 : 1) * (h.step === b * 16 ? 1.5 : 1);
      for (const n of h.notes) {
        const p = pc(n);
        let v = c.pcs.includes(p) ? 1 : pal.has(p) ? -0.15 : -0.6;
        // an avoid note: a semitone above a chord tone, on a strong beat
        if (strongOn && !c.pcs.includes(p) && c.pcs.some((t) => pc(p - t) === 1)) v -= 0.4;
        sum += v * wt;
        w += wt;
      }
    }
    return w ? sum / w : 0;
  };
  const hyp = m.id === 'hypnotic';
  const step = (a: number, c: number): number => {
    if (a === c) return hyp ? 0.05 : -0.12;
    let v = moves.has(`${a}>${c}`) ? 0.2 : 0;
    const d = pc(vocab[c].root - vocab[a].root);
    if (d === 5 || d === 7) v += 0.08;
    return v;
  };
  const score: number[][] = [];
  const back: number[][] = [];
  for (let b = 0; b < bars; b++) {
    score.push([]); back.push([]);
    vocab.forEach((c, ci) => {
      let local = fit(c, b) + rng() * 0.18;
      if (b === 0 && c.root === tonic) local += 0.25;
      if (b === bars - 1 && bars > 1) local += c.root === tonic ? 0.2 : c.root === pc(tonic + 7) ? 0.08 : 0;
      if (b === 0) { score[b][ci] = local; back[b][ci] = -1; return; }
      let best = -Infinity, arg = 0;
      score[b - 1].forEach((prev, pi) => { const v = prev + step(pi, ci); if (v > best) { best = v; arg = pi; } });
      score[b][ci] = best + local;
      back[b][ci] = arg;
    });
  }
  let ci = score[bars - 1].reduce((bi, v, i, a) => (v > a[bi] ? i : bi), 0);
  if (!Number.isFinite(score[bars - 1][ci])) return roots ? harmonyOverBass(key, mood, roots, seed) : own;
  const out: BarChord[] = [];
  for (let b = bars - 1; b >= 0; b--) { out.unshift(vocab[ci]); ci = back[b][ci]; }
  return out.map((c) => ({ root: c.root, pcs: [...c.pcs], q: [...(c.q ?? [])] }));
}

/** Bar chords from given chord notes (a chord clip), falling back to the mood's own where a bar is silent. */
function barChords(o: GenOptions): BarChord[] {
  const own = o.harmony?.length === o.bars ? o.harmony : harmony(o.key, o.mood ?? DEFAULT_MOOD, o.bars, o.seed);
  return own.map((ch, b) => {
    const notes = o.chords?.[b];
    if (!notes?.length) return ch;
    const root = pc(Math.min(...notes));
    return { root, pcs: [...new Set(notes.map(pc))] };
  });
}

/**
 * A voicing of `ch` inside `range`, as close as possible to `prev` (smooth voice leading), or near the middle
 * of the range for the first chord. `spread` opens a four-note chord by dropping its second voice an octave.
 */
function voice(ch: BarChord, range: [number, number], prev: number[] | null, spread: boolean): number[] {
  const tones = ch.q ?? ch.pcs.map((p) => pc(p - ch.root));
  const mid = (range[0] + range[1]) / 2;
  let best: number[] = [];
  let bestCost = Infinity;
  // root position as written (a ninth stays on top), then every inversion stacked upward
  const mods = [...new Set(tones.map((t) => t % 12))].sort((a, b) => a - b);
  const stack = (ts: number[]) => ts.reduce<number[]>((acc, t) => {
    let v = t;
    while (acc.length && v <= acc[acc.length - 1]) v += 12;
    return [...acc, v];
  }, []);
  const orders = [stack(tones), ...mods.map((_, i) => stack([...mods.slice(i), ...mods.slice(0, i)]))];
  for (const order of orders) {
    for (let base = range[0] - 12; base <= range[1]; base++) {
      if (pc(base) !== pc(ch.root + order[0])) continue;
      let notes = order.map((t) => base + t - order[0]);
      if (spread && notes.length >= 4 && notes[notes.length - 2] - 12 >= range[0]) {
        const drop = notes[notes.length - 2] - 12;
        notes = [drop, ...notes.filter((_, i) => i !== notes.length - 2)].sort((a, b) => a - b);
      }
      if (notes[0] < range[0] || notes[notes.length - 1] > range[1]) continue;
      const centre = notes.reduce((s, n) => s + n, 0) / notes.length;
      const cost = prev?.length
        ? notes.reduce((s, n) => s + Math.min(...prev.map((p) => Math.abs(p - n))), 0) + Math.abs(centre - mid) * 0.15
        : Math.abs(centre - mid);
      if (cost < bestCost) { bestCost = cost; best = notes; }
    }
  }
  if (best.length) return best;
  // too wide for the range: fold every tone in and drop duplicates
  return [...new Set(ch.pcs.map((p) => foldInto(p + 48, range[0], range[1])))].sort((a, b) => a - b);
}

/** All notes in `range` whose pitch class is in `pcs`, low to high. */
const notesIn = (pcs: number[], range: [number, number]) => {
  const out: number[] = [];
  for (let n = range[0]; n <= range[1]; n++) if (pcs.includes(pc(n))) out.push(n);
  return out;
};

/** Nearest note of `pool` to `midi`; ties go down. */
function nearest(pool: number[], midi: number, avoid?: number): number {
  let best = pool[0];
  for (const n of pool) {
    if (n === avoid) continue;
    if (best === avoid || Math.abs(n - midi) < Math.abs(best - midi)) best = n;
  }
  return best;
}

/** Moves `n` by `deg` positions within the sorted `pool`. */
function stepIn(pool: number[], n: number, deg: number): number {
  let i = pool.indexOf(n);
  if (i < 0) i = pool.indexOf(nearest(pool, n));
  return pool[clamp(i + deg, 0, pool.length - 1)];
}

// ------------------------------------------------------------------- bass

function pickShape(kind: PartKind, style: string, m: MoodDef, rng: Rng): string {
  const ok = STYLES[kind].some((s) => s.id === style && s.id !== 'auto');
  return ok ? style : pick(rng, m.shapes[kind]);
}

/** Onsets of a grouping (sizes in 16ths) inside one bar. */
const groupOnsets = (g: number[]) => g.reduce<number[]>((acc, n, i) => [...acc, i ? acc[i - 1] + g[i - 1] : 0], []);

interface RiffNote { at: number; rung: number; len: number; slide: boolean; up: boolean; sure: number }
/** How much a riff likes each sixteenth of the bar: the pushes before the beats more than the beats themselves. */
const PUSH = [0, 0.1, 0.3, 0.9, 0.35, 0.15, 1, 0.35, 0.6, 0.2, 0.9, 0.4, 0.35, 0.15, 0.8, 0.2];
/** The root's place on a riff's ladder (see `rungs`), and its top. */
const HOME = 2, TOP = 6;

/** One bar of a riff: where it plays (the one, then the kick and the pushes), and a contour over the chord's rungs. */
function riffOf(rng: Rng, kick: number[], density: number): RiffNote[] {
  const count = Math.round(2.6 + density * 4 + rng());
  const steps = [0];
  while (steps.length < count) {
    // three sixteenths in a row would leave no hole
    const free = PUSH.map((w, s) => (steps.includes(s) || (steps.includes(s - 1) && (steps.includes(s - 2) || steps.includes(s + 1))) || (steps.includes(s + 1) && steps.includes(s + 2)) ? 0 : w * (kick.includes(s) ? 2.2 : 1)));
    let left = rng() * free.reduce((a, b) => a + b, 0);
    const s = free.findIndex((w) => w > 0 && (left -= w) <= 0);
    if (s < 0) break;
    steps.push(s);
  }
  steps.sort((a, b) => a - b);
  const len = pick(rng, [1, 2, 2, 3]);
  let rung = HOME, jump = 0;
  return steps.map((at, i) => {
    if (i) {
      const was = rung;
      // a leap is answered by a step back; else the line stays, steps, or now and then leaps
      if (Math.abs(jump) > 1) rung -= Math.sign(jump);
      else if (at === 8 && rng() < 0.5) rung = HOME;
      else { const by = pick(rng, [0, 0, 1, 1, 2, 3]); rung += rung + by > TOP || (rung - by >= 0 && rng() < 0.45) ? -by : by; }
      rung = clamp(rung, 0, TOP);
      jump = rung - was;
    }
    return { at, rung, len: at === 0 ? Math.max(2, len) : len, slide: rng() < 0.15, up: rng() < 0.5, sure: rng() };
  });
}

export function generateBass(o: GenOptions): GenHit[] {
  const rng = mulberry32(o.seed);
  const m = moodOf(o.mood);
  const shape = pickShape('bass', o.style, m, rng);
  const range = o.range ?? RANGE.bass;
  const total = o.bars * 16;
  const chords = barChords(o);
  // a bass under a melody's harmony follows it: no pedal
  const pedal = !o.chords?.some((x) => x.length) && !o.harmony && rng() < m.pedal * (shape === 'walk' ? 0.3 : 1);
  const kick = o.kickSteps?.length ? [...new Set(o.kickSteps.map((s) => pc16(s)))].sort((a, b) => a - b) : [0, 4, 8, 12];
  const low = (p: number) => foldInto(p + 24, range[0], range[0] + 11);
  const pool = notesIn([...new Set([...m.scale(isMajor(o.key)).map((i) => pc(o.key.root + i)), ...chords.flatMap((c) => c.pcs)])], range);
  const [vLo, vHi] = m.vel;
  const vel = (strong: boolean) => r2(clamp((strong ? vHi : (vLo + vHi) / 2) - rng() * 0.1, 0.1, 1));
  const expressive = o.expressive !== false;
  const hits: GenHit[] = [];
  const group = pick(rng, m.groups);
  // colour tones only where the mood has them (a user's chord clip may bring its own)
  const pal = new Set([...moodPalette(m.id, o.key), ...chords.flatMap((c) => c.pcs)]);
  const safe = (n: number, fallback: number) => (pal.has(pc(n)) && n >= range[0] && n <= range[1] ? n : fallback);

  // One idea, not a new one in every bar: a bar rolls the same dice as the first, so its rhythm and contour come back on
  // the chord it has. Eight bars leave for another idea in the third pair. The end of a pair may turn: its last beat and
  // a half is its own, most often at the very end.
  const turns = Array.from({ length: o.bars }, (_, b) => b % 2 === 1 && rng() < (b === o.bars - 1 ? 0.6 : 0.35));
  let roll: Rng = rng;

  // a minimal figure is one phrase of two bars for the whole clip
  const figure: Figure | null = shape === 'minimal' ? FIGURES[Math.floor(rng() * FIGURES.length)] : (FIGURES as string[]).includes(shape) ? shape as Figure : null;
  const phrase = figure ? figureOf(figure, mulberry32(o.seed ^ 0x5bd1e995)) : [];

  for (let bar = 0; bar < o.bars; bar++) {
    const seed = o.seed ^ (o.bars >= 8 && bar % 8 >> 1 === 2 ? 0x2f6e2b1 : 0x71c9a35);
    const idea = mulberry32(seed);
    const own = mulberry32(o.seed ^ (0x4cf5ad4 + bar));
    const on = (s: number) => { roll = turns[bar] && s >= 10 ? own : idea; };
    on(0);
    const ch = chords[bar];
    const root = low(pedal ? o.key.root : ch.root);
    const next = chords[bar + 1] ?? chords[0];
    const nextRoot = low(pedal ? o.key.root : next.root);
    // the chord's own fifth (diminished or augmented where the chord has one)
    const fifthPc = [7, 6, 8].map((i) => pc(root + i)).find((p) => ch.pcs.includes(p)) ?? pc(root + 7);
    const fifth = safe(notesIn([fifthPc], range).find((n) => n > root) ?? root, root);
    const up = root + 12 <= range[1] ? root + 12 : root;
    const at = (s: number) => bar * 16 + s;

    if (figure) {
      const half = (bar % 2) * 16;
      // a single bar has no second half to answer with
      for (const x of phrase) {
        if (x.at < half || x.at >= half + 16) continue;
        const s = x.at - half;
        on(s);
        // sparse settings lose some of the weak notes, the same ones in every repeat
        if (!x.strong && o.density < 0.4 && mulberry32(o.seed ^ (x.at + 1))() > 0.5 + o.density) continue;
        const n = x.deg === 'oct' ? up : safe(stepIn(pool, root, x.deg), root);
        const h: GenHit = { step: at(s), notes: [n], vel: vel(!!x.strong), len: x.len };
        if (expressive && s === 0) h.accent = true;
        if (expressive && x.slide) h.slide = true;
        hits.push(h);
      }
    } else if (shape === 'pulse') {
      const starts = groupOnsets(group);
      // eighths or sixteenths inside each group: denser settings fill the group
      for (const [gi, start] of starts.entries()) {
        const size = group[gi];
        for (let s = start; s < start + size && s < 16; s += 2) {
          on(s);
          const head = s === start;
          if (!head && !chosen(roll, 0.55, o.density)) continue;
          let n = head ? root : roll() < 0.6 ? root : pick(roll, [up, fifth]);
          // the end of a group leans on a neighbour: a semitone above in anxious moods, a scale step otherwise
          const last = s + 2 >= start + size;
          if (last && !head && roll() < 0.5) n = m.id === 'anxious' || m.id === 'obscure' ? safe(root + 1, stepIn(pool, root, 1)) : stepIn(pool, root, 1);
          const h: GenHit = { step: at(s), notes: [n], vel: vel(head), len: head ? Math.min(2, size) : 1 };
          if (head && expressive && gi === 0) h.accent = true;
          if (!head && roll() < m.doubt) h.prob = r2(0.55 + roll() * 0.3);
          if (!head && m.feel) h.nudge = r2(m.feel);
          hits.push(h);
        }
      }
    } else if (shape === 'walk') {
      for (const s of [0, 4, 8, 12]) {
        on(s);
        if (s && !chosen(roll, 0.75, o.density)) continue;
        let n = s === 0 ? root : s === 8 ? pick(roll, [fifth, root, stepIn(pool, root, 2)]) : stepIn(pool, root, pick(roll, [1, 2, -1, 3]));
        if (s === 12) {
          // lead into the next chord: a step (or a semitone, for darker moods) away from its root
          const dir = roll() < 0.5 ? 1 : -1;
          n = m.id === 'anxious' || m.id === 'obscure' ? safe(nextRoot + dir, stepIn(pool, nextRoot, dir)) : stepIn(pool, nextRoot, dir);
        }
        hits.push({ step: at(s), notes: [n], vel: vel(s === 0), len: s === 0 ? 3 : 4, ...(s && m.feel > 0 ? { nudge: r2(m.feel) } : {}) });
        // a passing eighth in front of the next beat
        if (s < 12 && chosen(roll, 0.3, o.density)) {
          const h: GenHit = { step: at(s + 3), notes: [stepIn(pool, n, roll() < 0.5 ? 1 : -1)], vel: vel(false), len: 1 };
          if (expressive && roll() < 0.4) h.slide = true;
          if (roll() < m.doubt) h.prob = 0.6;
          hits.push(h);
        }
      }
    } else if (shape === 'riff') {
      // the same rungs over every chord: a fifth and a seventh under the root, the root, third, fifth, seventh, octave
      const third = [3, 4].map((i) => pc(root + i)).find((p) => ch.pcs.includes(p)) ?? pc(stepIn(pool, root, 2));
      const seventh = [10, 11, 9].map((i) => pc(root + i)).find((p) => ch.pcs.includes(p) || pal.has(p)) ?? pc(root + 10);
      const above = (p: number) => safe(root + pc(p - root), root);
      const below = (p: number) => safe(root - pc(root - p), above(p));
      const rungs = [below(fifthPc), below(seventh), root, above(third), fifth, above(seventh), up];
      const first = riffOf(mulberry32(seed), kick, o.density);
      const line = turns[bar] ? [...first.filter((x) => x.at < 10), ...riffOf(own, kick, o.density).filter((x) => x.at >= 10)] : first;
      line.forEach((x, i) => {
        on(x.at);
        const strong = x.at % 4 === 0;
        const gap = (line[i + 1]?.at ?? 16) - x.at;
        // the last note leans into a chord that changes
        const lead = i === line.length - 1 && x.at >= 12 && next.root !== ch.root && !pedal;
        const h: GenHit = { step: at(x.at), notes: [lead ? stepIn(pool, nextRoot, x.up ? 1 : -1) : rungs[x.rung]], vel: vel(strong), len: Math.min(gap, x.len) };
        if (expressive && x.at === 0) h.accent = true;
        if (expressive && x.slide && gap <= 3 && i < line.length - 1) { h.slide = true; h.len = gap; }
        if (!strong && x.sure > 1 - m.doubt * 0.5) h.prob = 0.7;
        if (!strong && m.feel) h.nudge = r2(m.feel);
        hits.push(h);
      });
    } else if (shape === 'drone') {
      const holdsBar = bar > 0 && chords[bar - 1].root === ch.root && roll() < 0.6;
      if (!holdsBar) hits.push({ step: at(0), notes: [root], vel: vel(true), len: 16 });
      // a swell of the fifth, the tritone or the octave half-way, sometimes only on some passes
      if (chosen(roll, 0.45, o.density)) {
        const colour = m.id === 'obscure' || m.id === 'anxious' ? pick(roll, [root + 6, root + 1, fifth]) : pick(roll, [fifth, up]);
        const h: GenHit = { step: at(pick(roll, [8, 10, 11])), notes: [safe(colour, fifth)], vel: vel(false), len: 6 };
        if (roll() < m.doubt + 0.2) h.every = [2, 2];
        if (expressive && roll() < 0.35) h.slide = true;
        hits.push(h);
      }
    } else {
      // with the kick: one note per kick, the last kick of the bar anticipates the next chord
      kick.forEach((s, i) => {
        on(s);
        if (i && !chosen(roll, 0.85, o.density)) return;
        const lastOne = i === kick.length - 1 && s >= 10;
        hits.push({ step: at(s), notes: [lastOne && roll() < 0.5 ? nextRoot : i % 2 && roll() < 0.4 ? up : root], vel: vel(i === 0), len: 2 });
      });
      if (chosen(roll, 0.4, o.density)) hits.push({ step: at(14 + (roll() < 0.5 ? 1 : 0)), notes: [nextRoot], vel: vel(false), len: 1, nudge: r2(m.feel) || undefined });
    }
  }
  const out = fitLengths(hits, total);
  // a slide glides into the next note, so it needs one right after it
  out.forEach((h, i) => { if (h.slide && out[i + 1]?.step !== h.step + h.len) delete h.slide; });
  out.forEach((h) => { if (h.nudge === undefined || h.nudge === 0) delete h.nudge; });
  // never leave the first bar without its downbeat: the line needs ground to stand on
  if (!out.some((h) => h.step === 0) && o.density > 0.2) {
    out.unshift({ step: 0, notes: [low(pedal ? o.key.root : chords[0].root)], vel: vel(true), len: Math.max(1, Math.min(2, out[0]?.step ?? 2)) });
  }
  return out;
}

const pc16 = (s: number) => ((s % 16) + 16) % 16;

// ----------------------------------------------------------------- melody

/** A motif: rhythm (onset, length) plus a contour in scale steps relative to its first note. */
interface Motif { rhythm: [number, number][]; moves: number[] }

function makeMotif(m: MoodDef, rng: Rng, density: number): Motif {
  const cell = pick(rng, m.cells);
  // density thins the cell, but keeps its first note and at least three
  const rhythm = cell.filter((_, i) => i === 0 || rng() >= m.rest * (1.3 - density));
  while (rhythm.length < Math.min(3, cell.length)) {
    const missing = cell.find((x) => !rhythm.includes(x));
    if (!missing) break;
    rhythm.push(missing);
    rhythm.sort((a, b) => a[0] - b[0]);
  }
  const moves = rhythm.map((_, i) => {
    if (i === 0) return 0;
    const r = rng();
    switch (m.id) {
      case 'anxious': // circling, repeating, creeping by step
        return r < 0.35 ? 0 : r < 0.6 ? 1 : r < 0.85 ? -1 : r < 0.95 ? 2 : -3;
      case 'nostalgic': // a leap up early, then stepping down
        return i === 1 && rng() < 0.6 ? pick(rng, [4, 5]) : r < 0.65 ? -1 : r < 0.8 ? 1 : r < 0.9 ? -2 : 0;
      case 'melancholy': // sighs: falling seconds
        return r < 0.6 ? -1 : r < 0.75 ? 1 : r < 0.9 ? -2 : 2;
      case 'obscure': // wide and unpredictable
        return r < m.leap ? pick(rng, [4, -4, 5, -5, 6, -3]) : pick(rng, [1, -1, 2, -2]);
      default: // hypnotic: small moves inside a narrow band
        return r < 0.4 ? 0 : r < 0.7 ? 1 : -1;
    }
  });
  return { rhythm, moves };
}

/** Phrase forms per bar: which motif variant each bar plays. */
const FORMS: Record<number, string[][]> = {
  1: [['A']],
  2: [['A', 'B'], ['A', "A'"]],
  4: [['A', "A'", 'A', 'B'], ['A', 'B', "A'", 'C'], ['A', "A'", "A''", 'B']],
  8: [
    ['A', "A'", 'A', 'B', 'A', "A''", 'C', 'B'],
    ['A', 'B', "A'", 'C', 'A', 'B', "A''", "B'"],
    ['A', "A'", "A''", 'B', 'C', "A'", 'C', "B'"],
  ],
};

export function generateMelody(o: GenOptions): GenHit[] {
  const rng = mulberry32(o.seed);
  const m = moodOf(o.mood);
  const shape = pickShape('melody', o.style, m, rng);
  const range = o.range ?? RANGE.lead;
  const total = o.bars * 16;
  const chords = barChords(o);
  const scalePcs = m.scale(isMajor(o.key)).map((i) => pc(o.key.root + i));
  const pool = notesIn(scalePcs, range);
  const chordPool = (b: number) => notesIn(chords[b].pcs, range);
  const tonics = notesIn([pc(o.key.root)], range);
  const [vLo, vHi] = m.vel;
  const centre = nearest(pool, Math.round((range[0] + range[1]) / 2) + (m.id === 'melancholy' || m.id === 'nostalgic' ? 3 : 0));
  const hits: GenHit[] = [];
  const expressive = o.expressive !== false;
  const pal = new Set([...moodPalette(m.id, o.key), ...chords.flatMap((c) => c.pcs)]);

  if (shape === 'ostinato') {
    // a cell of 3, 5 or 7 steps, cycled over the whole phrase across the bar line; one note drifts per bar
    const len = pick(rng, [3, 5, 6, 7]);
    const cellNotes: (number | null)[] = Array.from({ length: len }, (_, i) =>
      i === 0 ? nearest(chordPool(0), centre) : rng() < 0.25 + m.rest * 0.5 * (1 - o.density) ? null : stepIn(pool, centre, pick(rng, [0, 1, 2, -1, -2, 3])),
    );
    for (let s = 0; s < total; s++) {
      if (s % 16 === 0 && s) {
        // each bar, one note of the cell moves by a step: the pattern slowly mutates
        const i = 1 + Math.floor(rng() * (len - 1));
        if (cellNotes[i] !== null) cellNotes[i] = stepIn(pool, cellNotes[i]!, rng() < 0.5 ? 1 : -1);
      }
      const n = cellNotes[s % len];
      if (n === null) continue;
      const bar = Math.floor(s / 16);
      const note = s % 16 === 0 ? nearest(chordPool(bar), n) : n;
      const h: GenHit = { step: s, notes: [note], vel: r2(clamp((s % len === 0 ? vHi : vLo + 0.1) - rng() * 0.08, 0.1, 1)), len: 1 };
      if (s % len !== 0 && rng() < m.doubt * 0.6) h.prob = r2(0.6 + rng() * 0.3);
      hits.push(h);
    }
    return finish(hits);
  }

  if (shape === 'arp') {
    // broken chords: a direction per mood, an order that turns over every 3 notes against the 4/4 grid
    const rate = m.id === 'anxious' || m.id === 'hypnotic' ? 1 : m.id === 'obscure' ? 3 : 2;
    const patt = m.id === 'nostalgic' || m.id === 'melancholy' ? [0, 1, 2, 3, 2, 1] : m.id === 'obscure' ? [0, 3, 1, 4] : [0, 1, 2];
    let k = 0;
    for (let s = 0; s < total; s += rate) {
      const bar = Math.floor(s / 16);
      const cp = chordPool(bar).filter((n) => n >= centre - 7);
      if (!cp.length) continue;
      if (s % 16 !== 0 && !chosen(rng, 0.8, o.density)) { k++; continue; }
      const n = cp[patt[k++ % patt.length] % cp.length];
      const h: GenHit = { step: s, notes: [n], vel: r2(clamp(vLo + (vHi - vLo) * (s % 4 === 0 ? 1 : 0.5) - rng() * 0.08, 0.1, 1)), len: rate };
      if (m.feel > 0 && s % 4) h.nudge = r2(m.feel);
      if (s % 16 && rng() < m.doubt * 0.5) h.prob = 0.7;
      hits.push(h);
    }
    return finish(hits);
  }

  if (shape === 'fragments') {
    // a handful of long notes: wide intervals, silence between, some only on some passes
    let cur = nearest(chordPool(0), centre);
    for (let bar = 0; bar < o.bars; bar++) {
      const cell = pick(rng, MOOD_DEFS.obscure.cells.concat(m.cells.slice(0, 1)));
      cell.forEach(([s, len], i) => {
        if (i && !chosen(rng, 0.6, o.density)) return;
        const leap = rng() < Math.max(m.leap, 0.35);
        cur = leap ? stepIn(pool, cur, pick(rng, [4, -4, 5, -5, 3, -3])) : stepIn(pool, cur, pick(rng, [1, -1]));
        if (i === 0) cur = nearest(chordPool(bar), cur);
        const h: GenHit = { step: bar * 16 + s, notes: [cur], vel: r2(clamp(vLo + 0.15 + rng() * 0.2, 0.1, 1)), len };
        if (i && rng() < m.doubt) h.every = pick(rng, [[2, 2], [1, 2], [3, 4]] as [number, number][]);
        else if (i && rng() < m.doubt) h.prob = r2(0.5 + rng() * 0.3);
        hits.push(h);
      });
    }
    return finish(hits);
  }

  // ---- phrase techniques: a figure from the mood's own rhythm cells, placed and answered in different ways

  /** a figure whose onsets all fall before `limit` (a step count); falls back to a tiny cell when the mood's cell is too sparse */
  const figure = (limit: number): Motif => {
    const mo = makeMotif(m, rng, o.density);
    const keep = mo.rhythm.map((_, i) => i).filter((i) => mo.rhythm[i][0] < limit);
    if (keep.length < 2) return { rhythm: ([[0, 2], [3, 1], [5, 2]] as [number, number][]).filter((r) => r[0] < limit), moves: [0, 1, -1] };
    return { rhythm: keep.map((i) => mo.rhythm[i]), moves: keep.map((i) => mo.moves[i]) };
  };
  /** the first note of a phrase: a chord tone near the middle of the range, picked by the seed */
  const opening = () => {
    const near = chordPool(0).filter((n) => Math.abs(n - centre) <= 6);
    return near.length ? pick(rng, near) : nearest(chordPool(0), centre);
  };
  /** puts a figure down at step `at`, starting on `from`; strong beats lean on the chord unless `free` */
  const lay = (fig: Motif, moves: number[], at: number, from: number, bar: number, free = false, soft = 1, pl: number[] = pool): GenHit[] => {
    let cur = from;
    return fig.rhythm.map(([s, len], i) => {
      cur = i === 0 ? from : stepIn(pl, cur, moves[i]);
      const strong = s % 4 === 0;
      if (strong && !free) cur = nearest(chordPool(bar), cur);
      const h: GenHit = { step: at + s, notes: [cur], vel: r2(clamp((vLo + (vHi - vLo) * (strong ? 0.9 : 0.55) - rng() * 0.06) * soft, 0.1, 1)), len };
      if (!strong && m.feel) h.nudge = r2(m.feel);
      if (!strong && i && rng() < m.doubt * 0.4) h.prob = r2(0.6 + rng() * 0.3);
      return h;
    });
  };
  const drift = m.seq || 1;

  if (shape === 'callresponse' || shape === 'question') {
    // units of half a bar (one bar when the phrase is longer): even units ask, odd units answer
    const L = o.bars === 1 ? 8 : 16;
    const units = Math.floor(total / L);
    const fig = figure(L - 1);
    const start0 = opening();
    let callStart = start0;
    for (let u = 0; u < units; u++) {
      const at = u * L;
      const bar = Math.floor(at / 16);
      const pair = Math.floor(u / 2);
      const asks = u % 2 === 0 && u + 1 < units;
      if (asks) {
        callStart = nearest(chordPool(bar), stepIn(pool, start0, drift * pair));
        const call = lay(fig, fig.moves, at, callStart, bar);
        const last = call[call.length - 1];
        // an open end: one scale step off a chord tone, cut short so the phrase breathes before the answer
        const anchor = nearest(chordPool(bar), last.notes[0]);
        const offChord = pool.filter((n) => !chords[bar].pcs.includes(pc(n)) && Math.abs(n - anchor) <= 3);
        last.notes = [offChord.length ? nearest(offChord, anchor + pick(rng, [1, 2, -1])) : stepIn(pool, anchor, 1)];
        last.len = Math.max(1, Math.min(last.len, at + L - 1 - last.step));
        delete last.prob;
        hits.push(...call);
      } else {
        let moves: number[];
        let from = callStart;
        if (shape === 'callresponse') {
          // contrast: the contour turned upside down, from a step below
          moves = fig.moves.map((x, i) => (i ? -x : 0));
          from = nearest(chordPool(bar), stepIn(pool, callStart, -1));
        } else {
          // parallel: the same opening, then a path down to the chord
          const keepN = Math.max(2, Math.ceil(fig.moves.length * 0.6));
          moves = fig.moves.map((x, i) => (i < keepN ? x : -1));
        }
        const answer = lay(fig, moves, at, from, bar, false, 0.92);
        const last = answer[answer.length - 1];
        // the answer comes home: the chord's root when it can, else the nearest chord tone, held to the end
        const roots = chordPool(bar).filter((n) => pc(n) === chords[bar].root);
        last.notes = [nearest(roots.length && rng() < 0.65 ? roots : chordPool(bar), last.notes[0])];
        last.len = at + L - last.step;
        delete last.prob;
        hits.push(...answer);
      }
    }
    return finish(hits);
  }

  if (shape === 'sequence') {
    // a figure of two to four notes repeated every `gap` steps, each time `d` scale steps further; the run resets after a few
    const gap = pick(rng, [4, 4, 6, 8]);
    const fig = figure(gap);
    const dir = m.seq ? Math.sign(m.seq) : pick(rng, [1, -1]);
    const d = dir * pick(rng, [1, 1, 2]);
    const runLen = pick(rng, [3, 4]);
    const start0 = opening();
    let runStart = start0;
    for (let k = 0; k * gap < total; k++) {
      const at = k * gap;
      const bar = Math.floor(at / 16);
      const k0 = k % runLen;
      if (k0 === 0) runStart = nearest(chordPool(bar), stepIn(pool, start0, Math.floor(k / runLen) % 2 ? -d : 0));
      // the repeat keeps its shape (no snapping to the chord), only the first of a run is anchored
      const from = stepIn(pool, runStart, d * k0);
      hits.push(...lay(fig, fig.moves, at, from, bar, k0 > 0));
    }
    return finish(hits);
  }

  if (shape === 'echo') {
    // each bar: a phrase in the first half, then its last notes again, quieter and further away, sometimes an octave up
    const start0 = opening();
    for (let bar = 0; bar < o.bars; bar++) {
      const fig = figure(8);
      const from = nearest(chordPool(bar), stepIn(pool, start0, drift * (bar % 4)));
      const said = lay(fig, fig.moves, bar * 16, from, bar);
      const tail = said.slice(-Math.min(3, said.length));
      const e0 = bar * 16 + 16 - 2 * tail.length;
      said[said.length - 1].len = Math.max(1, Math.min(said[said.length - 1].len, e0 - 1 - said[said.length - 1].step));
      const up = rng() < 0.4;
      tail.forEach((t, j) => {
        const n = t.notes[0] + (up && t.notes[0] + 12 <= range[1] ? 12 : 0);
        said.push({ step: e0 + 2 * j, notes: [n], vel: r2(clamp(vLo * 0.85 - j * 0.08, 0.1, 1)), len: 1 });
      });
      hits.push(...said);
    }
    return finish(hits);
  }

  if (shape === 'register') {
    // like call & response, but the answer is the same line in another octave: contrast by register, not by contour
    const L = o.bars === 1 ? 8 : 16;
    const units = Math.floor(total / L);
    const fig = figure(L - 1);
    const at0 = (frac: number) => nearest(chordPool(0), Math.round(range[0] + (range[1] - range[0]) * frac));
    for (let pair = 0; pair * 2 < units; pair++) {
      const at = pair * 2 * L;
      const bar = Math.floor(at / 16);
      const highFirst = pair % 2 === 1;
      const from = nearest(chordPool(bar), stepIn(pool, at0(highFirst ? 0.72 : 0.28), drift * pair));
      const call = lay(fig, fig.moves, at, from, bar);
      const lowest = Math.min(...call.map((h) => h.notes[0])), highest = Math.max(...call.map((h) => h.notes[0]));
      const fits = (d: number) => lowest + d >= range[0] && highest + d <= range[1];
      const shift = [highFirst ? -12 : 12, highFirst ? 12 : -12].find(fits) ?? 0;
      const lastCall = call[call.length - 1];
      lastCall.len = Math.max(1, Math.min(lastCall.len, at + L - 1 - lastCall.step));
      delete lastCall.prob;
      hits.push(...call);
      if (at + L >= total) continue;
      const answer = call.map((h): GenHit => ({ ...h, step: h.step + L, notes: [h.notes[0] + shift], vel: r2(clamp(h.vel + (shift > 0 ? 0.04 : -0.06), 0.1, 1)) }));
      const last = answer[answer.length - 1];
      const home = chordPool(bar).filter((n) => n >= range[0] && n <= range[1]);
      const roots = home.filter((n) => pc(n) === chords[bar].root);
      last.notes = [nearest(roots.length && rng() < 0.65 ? roots : home, last.notes[0])];
      last.len = at + 2 * L - last.step;
      delete last.prob;
      hits.push(...answer);
    }
    return finish(hits);
  }

  if (shape === 'develop') {
    // one idea, turned over in the classical ways, one device per unit; the last unit brings the original back
    const L = o.bars === 1 ? 8 : 16;
    const units = Math.floor(total / L);
    const fig = figure(L === 8 ? 8 : 16);
    const n = fig.rhythm.length;
    const pos = fig.moves.reduce<number[]>((acc, mv, i) => [...acc, (acc[i - 1] ?? 0) + (i ? mv : 0)], []);
    const start0 = opening();
    const devices = ['invert', 'retrograde', 'augment', 'diminish'];
    const order: string[] = [];
    while (order.length < units) {
      const bag = devices.filter((d) => d !== order[order.length - 1]);
      order.push(pick(rng, bag));
    }
    for (let u = 0; u < units; u++) {
      const at = u * L;
      const bar = Math.floor(at / 16);
      const home = u === 0 || (u === units - 1 && units > 2);
      const from = nearest(chordPool(bar), start0);
      if (home) { hits.push(...lay(fig, fig.moves, at, from, bar)); continue; }
      const dev = order[u];
      if (dev === 'invert') {
        hits.push(...lay(fig, fig.moves.map((x) => -x), at, from, bar));
      } else if (dev === 'retrograde') {
        const rhythm = fig.rhythm.map((_, j) => { const [s, len] = fig.rhythm[n - 1 - j]; return [Math.max(0, L - (s + len)), len] as [number, number]; });
        const p = pos.slice().reverse();
        const moves = p.map((x, j) => (j ? x - p[j - 1] : 0));
        hits.push(...lay({ rhythm, moves }, moves, at, nearest(chordPool(bar), stepIn(pool, start0, pos[n - 1])), bar));
      } else if (dev === 'augment') {
        const keep = fig.rhythm.map((_, i) => i).filter((i) => fig.rhythm[i][0] * 2 < L);
        const used = keep.length >= 2 ? keep : fig.rhythm.map((_, i) => i).slice(0, 2);
        const rhythm = used.map((i) => [fig.rhythm[i][0] * 2, fig.rhythm[i][1] * 2] as [number, number]).filter((r) => r[0] < L);
        hits.push(...lay({ rhythm, moves: used.map((i) => fig.moves[i]) }, used.map((i) => fig.moves[i]), at, from, bar));
      } else {
        // twice as fast, played twice: the second time a step further
        const seen = new Set<number>();
        const idx = fig.rhythm.map((_, i) => i).filter((i) => { const s = Math.round(fig.rhythm[i][0] / 2); if (seen.has(s)) return false; seen.add(s); return true; });
        const rhythm = idx.map((i) => [Math.round(fig.rhythm[i][0] / 2), Math.max(1, Math.round(fig.rhythm[i][1] / 2))] as [number, number]);
        const moves = idx.map((i) => fig.moves[i]);
        const half = { rhythm, moves };
        hits.push(...lay(half, moves, at, from, bar));
        hits.push(...lay(half, moves, at + L / 2, nearest(chordPool(bar), stepIn(pool, from, drift)), bar));
      }
    }
    return finish(hits);
  }

  if (shape === 'modulate') {
    // the contour stays, the key moves: each unit is played in the scale of that unit's chord, the last one back home
    const L = o.bars === 1 ? 8 : 16;
    const units = Math.floor(total / L);
    const fig = figure(L === 8 ? 8 : 16);
    const localPool = (bar: number): number[] => {
      const ch = chords[bar];
      const major = ch.pcs.includes(pc(ch.root + 4));
      const scale = (major ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10]).map((i) => pc(ch.root + i));
      const pcs = [...new Set([...scale.filter((x) => pal.has(x)), ...ch.pcs])];
      const out = notesIn(pcs, range);
      return out.length >= 6 ? out : pool;
    };
    // no chord change to follow: borrow the key a fifth up, as far as the mood's palette allows
    const fifth = notesIn([...new Set([0, 2, 4, 5, 7, 9, 11].map((i) => pc(o.key.root + 7 + i)).filter((x) => pal.has(x)))], range);
    const away = (bar: number) => (chords[bar].root !== chords[0].root ? localPool(bar) : fifth.length >= 6 ? fifth : pool);
    let from = opening();
    for (let u = 0; u < units; u++) {
      const at = u * L;
      const bar = Math.floor(at / 16);
      const back = u === 0 || (u === units - 1 && units > 2);
      const pl = back ? pool : away(bar);
      from = nearest(chordPool(bar), from);
      hits.push(...lay(fig, fig.moves, at, from, bar, false, 1, pl));
    }
    return finish(hits);
  }

  if (shape === 'displace') {
    // a one-bar motif that slides later along the bar line each bar (its notes wrap round): accents move, the idea stays
    const fig = figure(16);
    const sh = pick(rng, [2, 3, 5]);
    const start0 = opening();
    for (let bar = 0; bar < o.bars; bar++) {
      const shift = (sh * bar) % 16;
      const from = nearest(chordPool(bar), start0);
      for (const h of lay(fig, fig.moves, bar * 16, from, bar)) {
        h.step = bar * 16 + (((h.step - bar * 16) + shift) % 16);
        hits.push(h);
      }
    }
    return finish(hits);
  }

  // motif: an idea, developed through the phrase (sequence, answer, fragmentation)
  const motif = makeMotif(m, rng, o.density);
  const form = pick(rng, FORMS[o.bars] ?? [Array.from({ length: o.bars }, (_, i) => (i % 2 ? "A'" : 'A'))]);
  const answer = makeMotif(m, rng, o.density);
  // the first note: a chord tone around the middle of the range, picked by the seed
  const near = chordPool(0).filter((n) => Math.abs(n - centre) <= 6);
  let start = near.length ? pick(rng, near) : nearest(chordPool(0), centre);
  form.forEach((tag, bar) => {
    const src = tag[0] !== 'A' ? answer : motif;
    const primes = (tag.match(/'/g) ?? []).length;
    // sequence: each repeat starts a step higher (anxiety) or lower (melancholy, nostalgia)
    const shift = primes * m.seq + (tag === 'C' ? -m.seq : 0);
    const base = nearest(chordPool(bar), stepIn(pool, start, shift));
    let cur = base;
    let resolveTo: number | null = null;
    // later repeats may drop the tail: fragmentation
    const cut = primes >= 2 ? Math.max(2, src.rhythm.length - 2) : src.rhythm.length;
    src.rhythm.slice(0, cut).forEach(([s, len], i) => {
      cur = i === 0 ? base : stepIn(pool, cur, tag[0] === 'B' && m.id !== 'anxious' ? -src.moves[i] : src.moves[i]);
      const strong = s % 4 === 0;
      let note = cur;
      const resolving = resolveTo !== null;
      if (resolveTo !== null) { note = resolveTo; cur = note; resolveTo = null; }
      else if (strong) note = nearest(chordPool(bar), cur);
      // a tension note on a strong beat (an appoggiatura) that resolves down into the chord on the next onset
      const tense = !resolving && strong && i > 0 && i < cut - 1 && rng() < m.tension;
      if (tense) {
        const semi = note + 1;
        const above = (m.id === 'anxious' || m.id === 'obscure') && pal.has(pc(semi)) ? semi : stepIn(pool, note, 1);
        if (above <= range[1] && above !== note) { resolveTo = note; note = above; }
      }
      const h: GenHit = { step: bar * 16 + s, notes: [note], vel: r2(clamp(vLo + (vHi - vLo) * (strong ? 0.9 : 0.55) + (note - centre) * 0.01 - rng() * 0.06, 0.1, 1)), len };
      if (!strong && m.feel) h.nudge = r2(m.feel);
      if (!strong && i && rng() < m.doubt * 0.5) h.prob = r2(0.6 + rng() * 0.3);
      if (expressive && tense) h.accent = true;
      hits.push(h);
    });
    if (bar === 0) start = base;
  });
  return finish(hits);

  function finish(list: GenHit[]): GenHit[] {
    const out = fitLengths(list, total);
    if (!out.length) return out;
    // resolve onto the last chord (resolving moods) and its tonic if close, or hang on a tension (open moods)
    const last = out[out.length - 1];
    delete last.prob;
    delete last.every;
    const lastChord = chordPool(o.bars - 1);
    if (m.resolve) {
      const home = tonics.filter((t) => chords[o.bars - 1].pcs.includes(pc(t)));
      last.notes = [nearest(home.length && rng() < 0.6 ? home : lastChord, last.notes[0])];
    } else if (shape === 'motif' && rng() < 0.6) {
      // open ending: a semitone above the root (anxious), the tritone (obscure), else the ninth
      const tone = m.id === 'anxious' ? pc(chords[o.bars - 1].root + 1) : m.id === 'obscure' ? pc(o.key.root + 6) : pc(chords[o.bars - 1].root + 2);
      const cands = pal.has(tone) ? notesIn([tone], range) : [];
      if (cands.length) last.notes = [nearest(cands, last.notes[0])];
    }
    return out;
  }
}

// ----------------------------------------------------------------- chords

export function generateChords(o: GenOptions): GenHit[] {
  const rng = mulberry32(o.seed);
  const m = moodOf(o.mood);
  const shape = pickShape('chords', o.style, m, rng);
  const range = o.range ?? RANGE.chord;
  const total = o.bars * 16;
  const chords = o.harmony?.length === o.bars ? o.harmony : harmony(o.key, o.mood ?? DEFAULT_MOOD, o.bars, o.seed);
  const [vLo, vHi] = m.vel;
  const hits: GenHit[] = [];
  let prev: number[] | null = null;
  const voiced = chords.map((ch) => {
    // a sparse setting keeps the plain triad: extensions above the fifth are dropped
    const thin = o.density < 0.35 && ch.q && ch.q.length > 3 ? { ...ch, q: ch.q.slice(0, 3) } : ch;
    const v = voice(thin, range, prev, m.spread);
    prev = v;
    return v;
  });
  const group = pick(rng, m.groups);

  for (let bar = 0; bar < o.bars; bar++) {
    const notes = voiced[bar];
    const changes = bar === 0 || chords[bar - 1].root !== chords[bar].root || chords[bar - 1].pcs.join() !== chords[bar].pcs.join();
    const at = (s: number) => bar * 16 + s;
    const vel = (strong: boolean) => r2(clamp((strong ? (vLo + vHi) / 2 + 0.05 : vLo) - rng() * 0.08, 0.1, 1));
    if (shape === 'pad') {
      if (changes) {
        let held = 1;
        while (bar + held < o.bars && chords[bar + held].pcs.join() === chords[bar].pcs.join()) held++;
        hits.push({ step: at(0), notes: [...notes], vel: vel(true), len: 16 * held });
      }
    } else if (shape === 'push') {
      // the next chord arrives an eighth before its bar; this one is struck again softly
      const s0 = bar === 0 ? 0 : -2;
      hits.push({ step: at(s0), notes: [...notes], vel: vel(true), len: 6 + (bar === 0 ? 0 : 2), nudge: m.feel > 0 ? r2(m.feel) : undefined });
      if (chosen(rng, 0.7, o.density)) hits.push({ step: at(pick(rng, [6, 7, 10])), notes: [...notes], vel: vel(false), len: 4, ...(rng() < m.doubt ? { prob: 0.7 } : {}) });
    } else if (shape === 'pulse') {
      groupOnsets(group).forEach((s, i) => {
        if (i && !chosen(rng, 0.85, o.density)) return;
        const h: GenHit = { step: at(s), notes: [...notes], vel: vel(i === 0), len: Math.max(1, Math.min(2, group[i])) };
        if (i && rng() < m.doubt * 0.5) h.prob = 0.65;
        hits.push(h);
      });
    } else {
      // swells: long chords with silence; a chord that holds may come back only on alternate passes
      const len = pick(rng, [10, 12, 14]);
      const h: GenHit = { step: at(changes ? 0 : pick(rng, [2, 4])), notes: [...notes], vel: vel(true), len };
      if (!changes && rng() < 0.5 + m.doubt * 0.5) h.every = [2, 2];
      hits.push(h);
    }
  }
  const out = fitLengths(hits.filter((h) => h.step >= 0), total);
  out.forEach((h) => { if (h.nudge === undefined) delete h.nudge; });
  return out;
}

// ------------------------------------------------------------------ drums

export interface DrumHits { kick: GenHit[]; snare: GenHit[]; hat: GenHit[] }

/** A candidate drum hit: step in the phrase, weight (1 = always), loudness and the extras. */
interface DSlot { step: number; w: number; vel: number; prob?: number; ratchet?: number; nudge?: number; every?: [number, number] }

/** A named rhythm: its hits are fixed enough to be recognised in any mood; the mood only shifts the feel. */
interface Rhythm {
  /** kick patterns to choose from, one per phrase; every hit always plays */
  kick: number[][];
  /** kicks that come with density */
  extra?: number[];
  snare?: number[];
  /** quiet snare hits that come with density */
  ghosts?: number[];
  /** hats that always play, and the softer ones that come with density */
  hat?: number[];
  soft?: number[];
  /** how late the off-beat hats are, in steps */
  swing?: number;
  /** hats may roll */
  rolls?: boolean;
}
const BEATS = [0, 4, 8, 12];
const OFFBEATS = [2, 6, 10, 14];
const EIGHTHS = [0, 2, 4, 6, 8, 10, 12, 14];
const ODD = [1, 3, 5, 7, 9, 11, 13, 15];
const RHYTHMS: Record<string, Rhythm> = {
  four: { kick: [BEATS], snare: [4, 12], ghosts: [7, 15], hat: OFFBEATS, soft: [...BEATS, ...ODD] },
  kick: { kick: [BEATS], extra: [3, 6, 7, 10, 11, 14, 15] },
  breaks: { kick: [[0, 2, 10], [0, 2, 10, 11], [0, 2, 6, 10], [0, 6, 10]], extra: [13], snare: [4, 12], ghosts: [7, 9, 15], hat: EIGHTHS, soft: [11, 15] },
  dnb: { kick: [[0, 10], [0, 2, 10]], extra: [11], snare: [4, 12], ghosts: [7, 9, 15], hat: EIGHTHS, soft: ODD },
  twostep: { kick: [[0, 10], [0, 7, 10], [0, 10, 15]], snare: [4, 12], ghosts: [7, 9, 15], hat: OFFBEATS, soft: [3, 7, 11, 15], swing: 0.2 },
  boombap: { kick: [[0, 7, 10], [0, 8, 11], [0, 2, 10]], extra: [15], snare: [4, 12], ghosts: [6, 9], hat: EIGHTHS, soft: [7, 15], swing: 0.2 },
  trap: { kick: [[0, 6, 10], [0, 7, 10], [0, 3, 10]], extra: [14], snare: [8], hat: EIGHTHS, soft: ODD, rolls: true },
  electro: { kick: [[0, 6, 10], [0, 3, 6, 10], [0, 6, 7, 10]], extra: [14], snare: [4, 12], hat: EIGHTHS, soft: ODD },
  dembow: { kick: [BEATS], snare: [3, 6, 11, 14], hat: EIGHTHS, soft: [3, 11] },
};

/** One bar of a named rhythm. The last bar of a longer phrase adds hits to turn, and never takes the kick away. */
function rhythmBar(r: Rhythm, kicks: number[], m: MoodDef, bar: number, fill: boolean, rng: Rng): { kick: DSlot[]; snare: DSlot[]; hat: DSlot[] } {
  const at = (s: number) => bar * 16 + s;
  const late = m.feel > 0 ? m.feel : undefined;
  const swing = r.swing ?? 0;
  const kick: DSlot[] = kicks.map((s) => ({ step: at(s), w: 1, vel: s === 0 ? 1 : 0.92 }));
  for (const s of r.extra ?? []) kick.push({ step: at(s), w: fill && s > 12 ? 0.6 : 0.2, vel: 0.72 });
  const snare: DSlot[] = (r.snare ?? []).map((s) => ({ step: at(s), w: 1, vel: 0.92, nudge: late }));
  if (r.snare && fill) snare.push({ step: at(14), w: 0.6, vel: 0.5 }, { step: at(15), w: 0.7, vel: 0.65 });
  for (const s of r.ghosts ?? []) snare.push({ step: at(s), w: 0.4, vel: 0.32 });
  const hat: DSlot[] = [];
  if (r.rolls) hat.push({ step: at(pick(rng, [6, 10, 14, 15])), w: 0.8, vel: 0.6, ratchet: pick(rng, [2, 3, 4]) });
  for (const s of r.hat ?? []) hat.push({ step: at(s), w: 1, vel: s % 4 ? 0.62 : 0.5 });
  for (const s of r.soft ?? []) hat.push({ step: at(s), w: 0.35, vel: 0.32, nudge: s % 2 && (swing || m.feel) ? swing || m.feel : undefined });
  return { kick, snare, hat };
}

/**
 * A drum set (kick, snare, hat) for `bars` bars. The shape gives the skeleton; the mood gives the feel: rushed
 * sixteenths and rolls for anxiety, a lazy snare and swung hats for nostalgia, sparse euclidean cycles and
 * pass-dependent hits for the obscure, cross-bar cycles for hypnosis. The last bar of a longer phrase turns.
 * A named rhythm (RHYTHMS) brings its own kick, snare and hats instead.
 */
export function generateDrums(o: Pick<GenOptions, 'bars' | 'style' | 'density' | 'seed' | 'mood'>): DrumHits {
  const rng = mulberry32(o.seed ^ 0x2f6e2b1);
  const m = moodOf(o.mood);
  const shape = pickShape('drums', o.style, m, rng);
  const total = o.bars * 16;
  const kick: DSlot[] = [];
  const snare: DSlot[] = [];
  const hat: DSlot[] = [];
  const late = m.feel > 0 ? m.feel : 0;
  const cycle = pick(rng, [3, 5, 7]);
  const kickRot = Math.floor(rng() * 3);
  const hatK = pick(rng, [5, 7, 9]);
  const rhythm = RHYTHMS[shape];
  const rhythmKick = rhythm ? pick(rng, rhythm.kick) : [];
  // a phrase of two halves: a small turn at the end of the first, then an extra kick and busier hats in the second
  const more = mulberry32(o.seed ^ 0x6b8b4567);
  const onTheFloor = shape === 'straight' || rhythmKick === BEATS;
  const lift = pick(more, onTheFloor ? [14, 15] : [6, 7, 11, 14]);
  const lightHats = pick(more, [[3, 11], [7, 15], [1, 9], [3, 7, 11, 15]]);
  const develop = (bar: number) => {
    if (o.bars < PHRASE) return;
    const at = (s: number) => bar * 16 + s;
    const half = o.bars / 2;
    const quiet = !!rhythm && !rhythm.snare; // a kick on its own stays on its own
    if (bar === half - 1) {
      kick.push({ step: at(lift), w: 1, vel: 0.75 });
      if (!quiet) snare.push({ step: at(15), w: 1, vel: 0.5 }, { step: at(13), w: 0.5, vel: 0.35 });
    }
    if (bar < half) return;
    if (bar % 2) kick.push({ step: at(lift), w: 1, vel: 0.72 });
    if (!quiet) for (const s of lightHats) hat.push({ step: at(s), w: 1, vel: 0.36, nudge: m.feel || undefined });
  };

  for (let bar = 0; bar < o.bars; bar++) {
    const at = (s: number) => bar * 16 + s;
    const fill = o.bars > 1 && bar === o.bars - 1;
    if (rhythm) {
      const b = rhythmBar(rhythm, rhythmKick, m, bar, fill, rng);
      kick.push(...b.kick);
      snare.push(...b.snare);
      hat.push(...b.hat);
      develop(bar);
      continue;
    }
    // ---- kick and snare skeleton
    if (shape === 'straight') {
      [0, 4, 8, 12].forEach((s) => kick.push({ step: at(s), w: 1, vel: 1 }));
      [4, 12].forEach((s) => snare.push({ step: at(s), w: 1, vel: 0.9, nudge: late || undefined }));
      if (m.id === 'anxious') kick.push({ step: at(pick(rng, [14, 15, 11])), w: 0.5, vel: 0.75 });
    } else if (shape === 'broken') {
      kick.push({ step: at(0), w: 1, vel: 1 }, { step: at(pick(rng, [10, 11])), w: 1, vel: 0.9 }, { step: at(pick(rng, [3, 6, 7])), w: 0.6, vel: 0.8 });
      // anxiety displaces the second backbeat; other moods keep it and add ghosts around it
      snare.push({ step: at(4), w: 1, vel: 0.92, nudge: late || undefined });
      snare.push({ step: at(m.id === 'anxious' && rng() < 0.6 ? pick(rng, [13, 11]) : 12), w: 1, vel: 0.92, nudge: late || undefined });
      [7, 9, 15].forEach((s) => snare.push({ step: at(s), w: 0.35, vel: 0.3, prob: 0.55 }));
    } else if (shape === 'half') {
      kick.push({ step: at(0), w: 1, vel: 1 }, { step: at(pick(rng, [6, 7])), w: 0.45, vel: 0.8 }, { step: at(11), w: 0.5, vel: 0.85 });
      snare.push({ step: at(8), w: 1, vel: 0.95, nudge: late ? r2(late * 1.5) : undefined });
      snare.push({ step: at(pick(rng, [3, 14])), w: 0.3, vel: 0.28, prob: 0.5 });
    } else {
      // poly: kick on a 3-, 5- or 7-step cycle that runs across the bar line; snare stays on the bar's third beat
      for (let s = 0; s < 16; s++) {
        const pos = at(s);
        if ((pos + kickRot) % cycle === 0) kick.push({ step: pos, w: s === 0 ? 1 : 0.8, vel: s === 0 ? 1 : 0.82 });
      }
      kick.push({ step: at(0), w: 1, vel: 1 });
      snare.push({ step: at(12), w: 1, vel: 0.85 });
      if (m.id === 'obscure') snare.push({ step: at(pick(rng, [6, 9, 14])), w: 0.6, vel: 0.45, every: [2, 2] });
    }

    // ---- hats: the mood's texture
    if (m.id === 'anxious') {
      // restless sixteenths with accents in the mood's grouping, a little ahead; rolls toward the end of a bar
      const acc = new Set(groupOnsets(pick(rng, m.groups)));
      for (let s = 0; s < 16; s++) hat.push({ step: at(s), w: acc.has(s) ? 1 : 0.6, vel: acc.has(s) ? 0.7 : 0.35, nudge: s % 2 ? m.feel : undefined, prob: !acc.has(s) && rng() < 0.25 ? 0.7 : undefined });
      hat.unshift({ step: at(pick(rng, [13, 14, 15])), w: 0.6, vel: 0.55, ratchet: pick(rng, [2, 3, 4]) });
    } else if (m.id === 'nostalgic' || m.id === 'melancholy') {
      // soft swung eighths: the off-beat ones late
      for (let s = 0; s < 16; s += 2) hat.push({ step: at(s), w: s % 4 === 0 ? 1 : 0.85, vel: s % 4 === 0 ? 0.5 : 0.35, nudge: s % 4 ? r2(0.1 + late) : undefined });
      hat.push({ step: at(pick(rng, [7, 11, 15])), w: 0.35, vel: 0.22, prob: 0.5 });
    } else if (m.id === 'obscure') {
      // a sparse euclidean pattern, rotated each bar, notes that come and go
      const e = euclid(hatK - 2, 16, bar * 3 + kickRot);
      e.forEach((on, s) => { if (on) hat.push({ step: at(s), w: 0.8, vel: r2(0.25 + rng() * 0.35), prob: rng() < 0.5 ? 0.6 : undefined, every: rng() < 0.2 ? [1, 2] : undefined }); });
    } else {
      // hypnotic: off-beat hats plus a hat cycle of its own length running against the bar
      [2, 6, 10, 14].forEach((s) => hat.push({ step: at(s), w: 1, vel: 0.65 }));
      for (let s = 0; s < 16; s++) if ((at(s) % cycle) === cycle - 1) hat.push({ step: at(s), w: 0.7, vel: 0.32 });
    }

    develop(bar);

    // ---- the turn in the last bar of a longer phrase
    if (fill) {
      if (m.id === 'anxious') {
        [12, 13, 14, 15].forEach((s, i) => snare.push({ step: at(s), w: 0.8, vel: 0.5 + i * 0.12, ratchet: i >= 2 ? 2 : undefined }));
      } else if (m.id === 'obscure' || m.id === 'hypnotic') {
        // a drop-out: the last half bar empties
        for (const list of [kick, hat]) for (let i = list.length - 1; i >= 0; i--) if (list[i].step >= at(8) && list[i].step < at(16) && list[i].step !== at(8)) list.splice(i, 1);
      } else {
        snare.push({ step: at(14), w: 0.8, vel: 0.5 }, { step: at(15), w: 0.9, vel: 0.65, nudge: late || undefined });
        for (let i = kick.length - 1; i >= 0; i--) if (kick[i].step > at(12)) kick.splice(i, 1);
      }
    }
  }

  const out: DrumHits = { kick: [], snare: [], hat: [] };
  const emit = (kind: keyof DrumHits, list: DSlot[]) => {
    const used = new Set<number>();
    for (const sl of list) {
      if (sl.step < 0 || sl.step >= total || used.has(sl.step)) continue;
      if (sl.w < 1 && !chosen(rng, sl.w, o.density)) continue;
      // rolls are an extra: they only appear from a fairly dense setting
      if (sl.ratchet && o.density < 0.5) continue;
      used.add(sl.step);
      const h: GenHit = { step: sl.step, notes: [], vel: r2(clamp(sl.vel - rng() * 0.1, 0.1, 1)), len: 1 };
      if (sl.prob !== undefined) h.prob = sl.prob;
      if (sl.ratchet && sl.ratchet > 1) h.ratchet = Math.min(4, sl.ratchet);
      if (sl.nudge) h.nudge = r2(clamp(sl.nudge, -0.5, 0.5));
      if (sl.every) h.every = sl.every;
      out[kind].push(h);
    }
    out[kind].sort((a, b) => a.step - b.step);
  };
  emit('kick', kick);
  emit('snare', snare);
  emit('hat', hat);
  return out;
}

/** The steps of the first bar where a kick plays for sure (ghost notes left out), for the bass to lock to. */
export const kickStepsOf = (kick: GenHit[]): number[] => kick.filter((h) => h.step < 16 && (h.prob ?? 1) >= 1 && !h.every).map((h) => h.step);

export function generate(kind: GenKind, o: GenOptions): GenHit[] {
  return kind === 'bass' ? generateBass(o) : kind === 'melody' ? generateMelody(o) : generateChords(o);
}

/** The chord of each bar from a chord track's steps: the notes of the first hit in the bar (empty where silent). */
export function chordsFromSteps(row: Step[], bars: number): number[][] {
  return Array.from({ length: bars }, (_, b) => {
    const hit = row.slice(b * 16, b * 16 + 16).find((s) => s.on && s.notes.length);
    return hit ? [...hit.notes] : [];
  });
}

/** The steps of a drum track that are on, within the first bar. */
export const stepsOn = (row: Step[]): number[] => row.slice(0, 16).flatMap((s, i) => (s.on ? [i] : []));

/**
 * The chord sounding in each bar from generated hits: the last chord struck at or before the bar's downbeat,
 * or the first one in the bar (a pushed chord lands just before its bar).
 */
export const chordsFromHits = (hits: GenHit[], bars: number): number[][] =>
  Array.from({ length: bars }, (_, b) => {
    const start = b * 16;
    const pushed = hits.find((h) => h.step >= start - 2 && h.step < start && b > 0);
    const inBar = hits.find((h) => h.step >= start && h.step < start + 16);
    const held = [...hits].reverse().find((h) => h.step <= start);
    return (pushed ?? (inBar && inBar.step === start ? inBar : held ?? inBar))?.notes ?? [];
  });

export interface SceneResult {
  /** only when the scene was asked to include drums */
  drums?: DrumHits;
  chords: GenHit[];
  bass: GenHit[];
  melody: GenHit[];
  /** the shapes picked, by kind */
  styles: Record<GenKind, string> & { drums: string };
  mood: MoodId;
}

/**
 * Chords, bass, melody (and drums) that belong together, in one mood: one seed gives one progression, the bass
 * plays its roots (or a pedal under them), the melody leans on its tones. Shapes come from the mood and the seed.
 */
export function generateScene(
  o: Omit<GenOptions, 'style' | 'range' | 'chords'>,
  ranges: { bass?: [number, number]; melody?: [number, number]; chords?: [number, number] } = {},
  /** hits to keep as they are (a locked kind is not generated again; the others still fit it) */
  locked: Partial<Record<GenKind, GenHit[]>> & { drums?: DrumHits } = {},
  /** include a drum set; the bass then follows the generated kick */
  withDrums = false,
  /** shapes to use instead of the ones the mood and seed pick */
  force: Partial<Record<PartKind, string>> = {},
): SceneResult {
  const mood = moodOf(o.mood).id;
  const m = MOOD_DEFS[mood];
  const rng = mulberry32(o.seed ^ 0x51ed270b);
  const styles = {
    bass: pick(rng, m.shapes.bass),
    melody: pick(rng, m.shapes.melody),
    chords: pick(rng, m.shapes.chords),
    drums: pick(rng, m.shapes.drums),
  };
  for (const k of Object.keys(force) as PartKind[]) if (force[k] && force[k] !== 'auto') styles[k] = force[k]!;
  const drums = locked.drums ?? (withDrums ? generateDrums({ bars: o.bars, style: styles.drums, density: o.density, seed: o.seed, mood }) : undefined);
  const kickSteps = drums ? kickStepsOf(drums.kick) : o.kickSteps;
  const chords = locked.chords ?? generateChords({ ...o, mood, style: styles.chords, range: ranges.chords });
  // the others follow the chord clip only when it was kept; otherwise they share the mood's own harmony
  const per = locked.chords ? chordsFromHits(chords, o.bars) : undefined;
  return {
    chords,
    drums,
    bass: locked.bass ?? generateBass({ ...o, mood, kickSteps, style: styles.bass, range: ranges.bass, chords: per }),
    melody: locked.melody ?? generateMelody({ ...o, mood, style: styles.melody, range: ranges.melody, chords: per }),
    styles,
    mood,
  };
}

/** One note of a preview: when to start (seconds from `start`), how long it sounds, and what it plays. */
export interface PreviewEvent { time: number; gate?: number; vel: number; notes: number[]; slide?: boolean; prob?: number; every?: [number, number] }

/**
 * The hits of a phrase as timed events, for hearing a candidate without writing it. A note longer than a
 * step gets a gate of its length (like the sequencer does); a one-step note keeps the voice's own length.
 * Swing delays the odd steps by up to 2/3 of a step, as the transport does. Nudge shifts a hit, a ratchet splits it; chance and pass conditions are left for the player to roll.
 */
export function previewTimes(hits: GenHit[], bpm: number, swing = 0): PreviewEvent[] {
  const stepSec = 60 / bpm / 4;
  return [...hits]
    .sort((a, b) => a.step - b.step)
    .flatMap((h) => {
      const r = Math.max(1, Math.min(4, h.ratchet ?? 1));
      const t0 = Math.max(0, (h.step + (h.step % 2 ? (swing * 2) / 3 : 0) + (h.nudge ?? 0)) * stepSec);
      return Array.from({ length: r }, (_, i) => {
        const e: PreviewEvent = { time: t0 + (i * stepSec) / r, gate: h.len > 1 && r === 1 ? h.len * stepSec * 0.98 : undefined, vel: h.vel, notes: h.notes, slide: h.slide };
        if (h.prob !== undefined && h.prob < 1) e.prob = h.prob;
        if (h.every) e.every = h.every;
        return e;
      });
    });
}
