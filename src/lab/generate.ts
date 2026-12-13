import type { Key, ScaleId, Step } from '../model';
import { diatonicTriad, SCALES, snapToScale, transposeInScale } from '../notes';
import { foldInto, RANGE } from './phrase';

/**
 * Pattern generator: bass lines, melodies and chord progressions from the project's key.
 * Pure and seeded: the same options and seed always give the same notes.
 */

export interface GenHit {
  step: number;
  notes: number[];
  vel: number;
  len: number;
  slide?: boolean;
  accent?: boolean;
}

export type GenKind = 'bass' | 'melody' | 'chords';

export interface GenStyle { id: string; label: string }

export const BASS_STYLES: GenStyle[] = [
  { id: 'root', label: 'Root pulse' },
  { id: 'offbeat', label: 'Offbeat' },
  { id: 'octave', label: 'Octave jump' },
  { id: 'acid', label: 'Acid' },
  { id: 'sub', label: 'Sub / dub' },
];
export const MELODY_STYLES: GenStyle[] = [
  { id: 'stepwise', label: 'Stepwise' },
  { id: 'arp', label: 'Arpeggio' },
  { id: 'hook', label: 'Hook' },
  { id: 'sparse', label: 'Sparse' },
];
export const CHORD_STYLES: GenStyle[] = [
  { id: 'whole', label: 'Whole bar' },
  { id: 'stabs', label: 'Offbeat stabs' },
  { id: 'synco', label: 'Syncopated' },
];
export const STYLES: Record<GenKind, GenStyle[]> = { bass: BASS_STYLES, melody: MELODY_STYLES, chords: CHORD_STYLES };

export interface GenOptions {
  key: Key;
  bars: 1 | 2 | 4 | number;
  style: string;
  /** 0..1: how many of the possible notes are used */
  density: number;
  seed: number;
  /** MIDI range to stay in; default: the track kind's own */
  range?: [number, number];
  /** steps of the kick in the first bar (bass locks to them); default four on the floor */
  kickSteps?: number[];
  /** notes of the chord playing in each bar, if a chord clip exists (bass and melody follow them) */
  chords?: number[][];
  /** bass and lead only: allow slides and accents */
  expressive?: boolean;
}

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

const pick = <T>(rng: () => number, items: T[]): T => items[Math.floor(rng() * items.length) % items.length];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const pc = (n: number) => ((n % 12) + 12) % 12;

/**
 * The key the generator works in. Chromatic has no tonic mode, so it becomes minor; pentatonic and blues
 * get the minor scale to build chords on (the melody still sticks to what the key allows).
 */
export function workingKey(key: Key): Key {
  const seven: ScaleId[] = ['major', 'minor', 'dorian', 'phrygian'];
  return { root: key.root, scale: seven.includes(key.scale) ? key.scale : 'minor' };
}

const isMajor = (k: Key) => k.scale === 'major';

/** Progressions as scale degrees (0 = I / i), one chord per bar. */
const MINOR_PROGS = [[0, 5, 2, 6], [0, 3, 4, 0], [0, 6, 5, 6], [0, 2, 6, 5], [0, 3, 6, 2]];
const MAJOR_PROGS = [[0, 4, 5, 3], [0, 5, 3, 4], [0, 3, 4, 3], [0, 3, 0, 4], [5, 3, 0, 4]];

/** The degree of each bar's chord. */
export function progression(key: Key, bars: number, seed: number): number[] {
  const wk = workingKey(key);
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const prog = pick(rng, isMajor(wk) ? MAJOR_PROGS : MINOR_PROGS);
  return Array.from({ length: bars }, (_, b) => prog[b % prog.length]);
}

/** The notes of the chord on `degree`, folded into `range` (a triad, plus the seventh when `seventh`). */
function chordAt(key: Key, degree: number, range: [number, number], seventh: boolean): number[] {
  const wk = workingKey(key);
  const steps = SCALES[wk.scale].steps;
  const root = foldInto(wk.root + steps[degree % steps.length] + 48, range[0], range[0] + 11);
  const tri = diatonicTriad(root, wk);
  const notes = seventh ? [...tri, transposeInScale(root, 6, wk)] : tri;
  // keep the chord inside the range: lower any note that sticks out by an octave
  return notes.map((n) => (n > range[1] ? n - 12 : n)).sort((a, b) => a - b);
}

/** One weighted candidate position inside a bar. */
interface Slot { step: number; w: number; len: number }

/** Keep a slot with probability scaled by weight and density (weight 1 at density 1 always plays). */
function chosen(rng: () => number, w: number, density: number) {
  return rng() < Math.min(1, w * (0.2 + 1.6 * clamp01(density)));
}

/** A mono line: a note ends where the next begins, and never runs past the phrase. */
function fitLengths(hits: GenHit[], total: number): GenHit[] {
  const out = [...hits].sort((a, b) => a.step - b.step);
  out.forEach((h, i) => {
    const next = out[i + 1]?.step ?? total;
    h.len = Math.max(1, Math.min(h.len, next - h.step, total - h.step));
  });
  return out;
}

// ---------------------------------------------------------------- bass

const BASS_SLOTS: Record<string, (kick: number[], rng: () => number) => Slot[]> = {
  // root on every kick, a little movement between
  root: (kick) => [
    ...kick.map((s) => ({ step: s, w: 1, len: 2 })),
    ...[3, 6, 10, 11, 14].filter((s) => !kick.includes(s)).map((s) => ({ step: s, w: 0.45, len: 1 })),
  ],
  offbeat: () => [2, 6, 10, 14].map((s) => ({ step: s, w: 1, len: 2 })).concat([0, 8].map((s) => ({ step: s, w: 0.35, len: 1 }))),
  octave: () => Array.from({ length: 8 }, (_, i) => ({ step: i * 2, w: i % 2 ? 0.8 : 1, len: 1 })),
  acid: () => Array.from({ length: 16 }, (_, s) => ({ step: s, w: s % 4 === 0 ? 1 : s % 2 === 0 ? 0.7 : 0.5, len: 1 })),
  sub: () => [{ step: 0, w: 1, len: 6 }, { step: 6, w: 0.3, len: 2 }, { step: 10, w: 0.9, len: 4 }, { step: 14, w: 0.25, len: 2 }],
};

export function generateBass(o: GenOptions): GenHit[] {
  const rng = mulberry32(o.seed);
  const range = o.range ?? RANGE.bass;
  const wk = workingKey(o.key);
  const kick = o.kickSteps?.length ? o.kickSteps.map((s) => s % 16) : [0, 4, 8, 12];
  const slots = BASS_SLOTS[o.style] ?? BASS_SLOTS.root;
  const prog = progression(o.key, o.bars, o.seed);
  const hits: GenHit[] = [];

  for (let bar = 0; bar < o.bars; bar++) {
    // the bar's root: the lowest note of the chord clip if there is one, else the progression
    const chord = o.chords?.[bar]?.length ? o.chords[bar] : null;
    const rootPc = chord ? pc(Math.min(...chord)) : pc(wk.root + SCALES[wk.scale].steps[prog[bar] % SCALES[wk.scale].steps.length]);
    const root = foldInto(rootPc + 36, range[0], range[0] + 11);
    const fifth = transposeInScale(root, 4, wk);
    const third = transposeInScale(root, 2, wk);
    const up = root + 12 <= range[1] ? root + 12 : root;
    let alt = 0;
    for (const slot of slots(kick, rng)) {
      if (!chosen(rng, slot.w, o.density)) continue;
      const strong = slot.w >= 1;
      let note = root;
      if (o.style === 'octave') note = alt++ % 2 ? up : root;
      else if (o.style === 'acid') note = strong ? root : pick(rng, [root, root, up, fifth, third]);
      else if (!strong) note = pick(rng, [root, fifth, fifth, up, third]);
      const velBase = strong ? 0.95 : 0.7;
      const h: GenHit = { step: bar * 16 + slot.step, notes: [snapToScale(note, wk)], vel: Math.round((velBase - rng() * 0.12) * 100) / 100, len: slot.len };
      if (o.expressive !== false && o.style === 'acid') {
        if (slot.step % 4 === 0 && rng() < 0.45) h.accent = true;
        if (rng() < 0.3) h.slide = true; // trimmed below if nothing follows
      }
      hits.push(h);
    }
  }
  const out = fitLengths(hits, o.bars * 16);
  // a slide glides into the next note, so it needs one right after it
  out.forEach((h, i) => { if (h.slide && out[i + 1]?.step !== h.step + h.len) delete h.slide; });
  // never leave a bar without its downbeat: the line needs a root to stand on
  if (!out.some((h) => h.step === 0) && o.density > 0.3) {
    const root = foldInto(wk.root + 36, range[0], range[0] + 11);
    out.unshift({ step: 0, notes: [root], vel: 0.95, len: Math.min(2, out[0]?.step ?? 2) });
  }
  return out;
}

// -------------------------------------------------------------- melody

const MELODY_SLOTS: Record<string, (rng: () => number) => Slot[]> = {
  stepwise: () => Array.from({ length: 16 }, (_, s) => ({ step: s, w: s % 4 === 0 ? 1 : s % 2 === 0 ? 0.6 : 0.28, len: s % 4 === 0 ? 2 : 1 })),
  arp: () => Array.from({ length: 8 }, (_, i) => ({ step: i * 2, w: i % 2 ? 0.85 : 1, len: 2 })),
  hook: () => [0, 3, 6, 8, 10, 12, 14].map((s) => ({ step: s, w: s === 0 || s === 8 ? 1 : 0.6, len: s === 14 ? 2 : s === 0 ? 3 : 2 })),
  sparse: () => [0, 6, 8, 12].map((s) => ({ step: s, w: s === 0 ? 1 : 0.6, len: s === 0 ? 6 : 4 })),
};

/** The chord tone nearest to `midi`, within `range`. */
function nearestOf(tones: number[], midi: number, range: [number, number], avoid?: number): number {
  let best = midi;
  let dist = Infinity;
  for (const t of tones) {
    for (const o of [-24, -12, 0, 12, 24]) {
      const c = t + o;
      if (c < range[0] || c > range[1] || c === avoid) continue;
      if (Math.abs(c - midi) < dist) { dist = Math.abs(c - midi); best = c; }
    }
  }
  return best;
}

export function generateMelody(o: GenOptions): GenHit[] {
  const rng = mulberry32(o.seed);
  const range = o.range ?? RANGE.lead;
  const wk = workingKey(o.key);
  // the melody keeps to the project's own scale (pentatonic and blues included); chromatic means minor
  const key: Key = o.key.scale === 'chromatic' ? wk : o.key;
  const prog = progression(o.key, o.bars, o.seed);
  const triadOf = (bar: number) => o.chords?.[bar]?.length ? o.chords[bar] : chordAt(o.key, prog[bar], [48, 71], false);
  const total = o.bars * 16;
  const slotsFor = MELODY_SLOTS[o.style] ?? MELODY_SLOTS.stepwise;

  let cur = foldInto(key.root + 60, range[0] + 4, range[1] - 4);
  cur = snapToScale(cur, key);
  const hits: GenHit[] = [];
  let arpIdx = 0;

  const move = () => {
    const r = rng();
    const deg = r < 0.1 ? 0 : r < 0.45 ? 1 : r < 0.7 ? -1 : r < 0.82 ? 2 : r < 0.94 ? -2 : r < 0.97 ? 4 : -4;
    let n = transposeInScale(cur, deg, key);
    if (n > range[1]) n -= 12;
    if (n < range[0]) n += 12;
    return n;
  };

  const bars = o.style === 'hook' ? 1 : o.bars;
  for (let bar = 0; bar < bars; bar++) {
    const tones = triadOf(bar);
    for (const slot of slotsFor(rng)) {
      if (!chosen(rng, slot.w, o.density)) continue;
      let note: number;
      if (o.style === 'arp') {
        const t = [...tones].sort((a, b) => a - b);
        const base = t[arpIdx++ % t.length];
        note = foldInto(base + (arpIdx > t.length * 2 ? 12 : 0), range[0], range[1]);
        if (arpIdx >= t.length * 4) arpIdx = 0;
      } else {
        note = move();
        // strong beats land on a chord tone
        if (slot.step % 4 === 0) note = snapToScale(nearestOf(tones, note, range, cur), key); // not the note just played
      }
      cur = note;
      const h: GenHit = { step: bar * 16 + slot.step, notes: [note], vel: Math.round((0.6 + rng() * 0.35 + (slot.step % 4 === 0 ? 0.05 : 0)) * 100) / 100, len: slot.len };
      if (o.expressive !== false && o.style !== 'arp' && rng() < 0.12) h.accent = true;
      hits.push(h);
    }
  }

  // a hook is one bar repeated, with the last bar answering instead of repeating
  let all = hits;
  if (o.style === 'hook' && o.bars > 1) {
    all = [];
    for (let bar = 0; bar < o.bars; bar++) {
      for (const h of hits) all.push({ ...h, step: h.step + bar * 16, notes: [...h.notes] });
    }
    const lastBarStart = (o.bars - 1) * 16;
    all.forEach((h) => {
      if (h.step >= lastBarStart + 8) {
        const n = transposeInScale(h.notes[0], rng() < 0.5 ? 1 : -1, key);
        h.notes = [n > range[1] ? n - 12 : n < range[0] ? n + 12 : n];
      }
    });
  }

  const out = fitLengths(all, total);
  if (!out.length) return out;
  // close on a tone of the last chord, so the phrase resolves
  const last = out[out.length - 1];
  last.notes = [snapToScale(nearestOf(triadOf(o.bars - 1), last.notes[0], range), key)];
  return out;
}

// -------------------------------------------------------------- chords

const CHORD_SLOTS: Record<string, () => Slot[]> = {
  whole: () => [{ step: 0, w: 1, len: 16 }],
  stabs: () => [2, 6, 10, 14].map((s) => ({ step: s, w: 1, len: 2 })),
  synco: () => [{ step: 0, w: 1, len: 3 }, { step: 3, w: 0.7, len: 3 }, { step: 6, w: 0.8, len: 4 }, { step: 10, w: 0.9, len: 2 }, { step: 12, w: 0.6, len: 3 }],
};

export function generateChords(o: GenOptions): GenHit[] {
  const rng = mulberry32(o.seed);
  const range = o.range ?? RANGE.chord;
  const prog = progression(o.key, o.bars, o.seed);
  const hits: GenHit[] = [];
  for (let bar = 0; bar < o.bars; bar++) {
    const notes = chordAt(o.key, prog[bar], range, o.density > 0.7);
    for (const slot of (CHORD_SLOTS[o.style] ?? CHORD_SLOTS.whole)()) {
      // the first hit of a bar always plays; the rest follow density
      if (slot.step !== 0 && !chosen(rng, slot.w, o.density)) continue;
      hits.push({ step: bar * 16 + slot.step, notes: [...notes], vel: Math.round((0.7 + rng() * 0.2) * 100) / 100, len: slot.len });
    }
  }
  // chords may overlap on a poly track, but a hit ends where the next one starts, so bars stay clean
  return fitLengths(hits, o.bars * 16);
}

export function generate(kind: GenKind, o: GenOptions): GenHit[] {
  return kind === 'bass' ? generateBass(o) : kind === 'melody' ? generateMelody(o) : generateChords(o);
}

/** The chord of each bar from a chord track's steps: the notes of the first hit in the bar (null where silent). */
export function chordsFromSteps(row: Step[], bars: number): number[][] {
  return Array.from({ length: bars }, (_, b) => {
    const hit = row.slice(b * 16, b * 16 + 16).find((s) => s.on && s.notes.length);
    return hit ? [...hit.notes] : [];
  });
}

/** The steps of a drum track that are on, within the first bar. */
export const stepsOn = (row: Step[]): number[] => row.slice(0, 16).flatMap((s, i) => (s.on ? [i] : []));

/** The chord of each bar from generated hits: the notes of the first hit in the bar. */
export const chordsFromHits = (hits: GenHit[], bars: number): number[][] =>
  Array.from({ length: bars }, (_, b) => hits.find((h) => h.step >= b * 16 && h.step < b * 16 + 16)?.notes ?? []);

export interface SceneResult {
  chords: GenHit[];
  bass: GenHit[];
  melody: GenHit[];
  /** the styles picked, by kind */
  styles: Record<GenKind, string>;
}

/**
 * A bass line, a melody and chords that belong together: one seed gives one progression, the bass plays the
 * chord roots (and the kick's rhythm), the melody lands on chord tones. Styles come from the seed too.
 */
export function generateScene(
  o: Omit<GenOptions, 'style' | 'range' | 'chords'>,
  ranges: { bass?: [number, number]; melody?: [number, number]; chords?: [number, number] } = {},
  /** hits to keep as they are (a locked kind is not generated again; the others still fit it) */
  locked: Partial<Record<GenKind, GenHit[]>> = {},
): SceneResult {
  const rng = mulberry32(o.seed ^ 0x51ed270b);
  const styles: Record<GenKind, string> = {
    bass: pick(rng, BASS_STYLES).id,
    melody: pick(rng, MELODY_STYLES).id,
    chords: pick(rng, CHORD_STYLES).id,
  };
  const chords = locked.chords ?? generateChords({ ...o, style: styles.chords, range: ranges.chords });
  const per = chordsFromHits(chords, o.bars);
  return {
    chords,
    bass: locked.bass ?? generateBass({ ...o, style: styles.bass, range: ranges.bass, chords: per }),
    melody: locked.melody ?? generateMelody({ ...o, style: styles.melody, range: ranges.melody, chords: per }),
    styles,
  };
}

/** One note of a preview: when to start (seconds from `start`), how long it sounds, and what it plays. */
export interface PreviewEvent { time: number; gate?: number; vel: number; notes: number[]; slide?: boolean }

/**
 * The hits of a phrase as timed events, for hearing a candidate without writing it. A note longer than a
 * step gets a gate of its length (like the sequencer does); a one-step note keeps the voice's own length.
 */
export function previewTimes(hits: GenHit[], bpm: number): PreviewEvent[] {
  const stepSec = 60 / bpm / 4;
  return [...hits]
    .sort((a, b) => a.step - b.step)
    .map((h) => ({
      time: h.step * stepSec,
      gate: h.len > 1 ? h.len * stepSec * 0.98 : undefined,
      vel: h.vel,
      notes: h.notes,
      slide: h.slide,
    }));
}
