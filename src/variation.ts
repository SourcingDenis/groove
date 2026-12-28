import { emptyStep, isMelodic, MAX_STEPS, type Key, type Step, type TrackKind } from './model';
import { SCALES, snapToScale, transposeInScale } from './notes';
import { rotate } from './stepops';

/**
 * Developing material: rule-based transformations of a clip, small mutations (one change), variations
 * that rewrite the clip as differently as they can, and whole-beat tools (kick and bass as one line, linear drums, a melody split between two tracks).
 * Every function is pure and works on the first `n` steps of a row (the clip length); with an rng it
 * is deterministic for a given seed.
 */

const clone = (s: Step): Step => ({ ...s, notes: [...s.notes], locks: s.locks ? { ...s.locks } : undefined, every: s.every ? [s.every[0], s.every[1]] : undefined });
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const LO = 24;
const HI = 96;
const ons = (row: Step[], n: number): number[] => row.slice(0, n).flatMap((s, i) => (s.on ? [i] : []));
const pick = <T>(rng: () => number, xs: T[]): T => xs[Math.floor(rng() * xs.length) % xs.length];
const off = (s: Step): Step => ({ ...clone(s), on: false });
/** A row of `len` steps: `row` copied, padded with empty steps. */
const padded = (row: Step[], len: number): Step[] => Array.from({ length: Math.max(len, row.length) }, (_, i) => (row[i] ? clone(row[i]) : emptyStep()));
const noteLen = (s: Step) => Math.max(1, s.len ?? 1);

/** Position of a note on the key's ladder (degree count from the root's octave 0). */
export function degreeOf(midi: number, key: Key): number {
  const steps = SCALES[key.scale].steps;
  const rel = snapToScale(midi, key) - key.root;
  const oct = Math.floor(rel / 12);
  return oct * steps.length + steps.indexOf(((rel % 12) + 12) % 12);
}

export function fromDegree(d: number, key: Key): number {
  return transposeInScale(key.root, d, key);
}

/** Keeps a note inside the playable range by octaves. */
const inRange = (m: number) => {
  let x = m;
  while (x < LO) x += 12;
  while (x > HI) x -= 12;
  return x;
};

export type TransformOp = 'invert' | 'retrograde' | 'augment' | 'diminish' | 'up' | 'down' | 'octUp' | 'octDown' | 'left' | 'right';
export const TRANSFORMS: TransformOp[] = ['invert', 'retrograde', 'augment', 'diminish', 'up', 'down', 'octUp', 'octDown', 'left', 'right'];

/**
 * A rule-based change of a clip. `melodic` = the notes are pitches (bass, lead, chord, bell); otherwise
 * (drums, sampler slices) pitch moves do nothing and Invert turns the rhythm inside out (hits become
 * rests and rests hits, with the first hit's sound).
 * Returns the new row and the new clip length (Augment doubles it, up to `max`).
 */
export function transform(row: Step[], n: number, op: TransformOp, key: Key, melodic: boolean, max = MAX_STEPS): { row: Step[]; n: number } {
  const len = Math.min(n, row.length);
  const keep = { row: row.map(clone), n };
  if (op === 'left' || op === 'right') return { row: rotate(row, len, op === 'left' ? -1 : 1), n };

  if (op === 'up' || op === 'down' || op === 'octUp' || op === 'octDown') {
    if (!melodic) return keep;
    const out = row.map((s, i) => {
      const c = clone(s);
      if (i >= len || !s.on) return c;
      c.notes = s.notes.map((m) => (op === 'octUp' ? m + 12 : op === 'octDown' ? m - 12 : transposeInScale(m, op === 'up' ? 1 : -1, key)));
      // never leave the range: a move that would, does nothing to the step
      if (c.notes.some((m) => m < LO || m > HI)) c.notes = [...s.notes];
      return c;
    });
    return { row: out, n };
  }

  if (op === 'invert') {
    const hits = ons(row, len);
    if (!hits.length) return keep;
    if (!melodic) {
      const tpl = row[hits[0]];
      return {
        row: row.map((s, i) => (i >= len ? clone(s) : s.on ? off(s) : { ...clone(tpl), on: true, nudge: 0, played: undefined, locks: undefined, len: undefined, every: undefined, cond: undefined })),
        n,
      };
    }
    // mirror every note around the first one, counted in steps of the key
    const pivot = degreeOf(Math.min(...row[hits[0]].notes), key);
    return {
      row: row.map((s, i) => {
        const c = clone(s);
        if (i >= len || !s.on) return c;
        c.notes = [...new Set(s.notes.map((m) => inRange(fromDegree(2 * pivot - degreeOf(m, key), key))))].sort((a, b) => a - b);
        return c;
      }),
      n,
    };
  }

  if (op === 'retrograde') {
    // played backwards: a note that ended at e now starts at len - e
    const out = row.map((s, i) => (i < len ? emptyStep() : clone(s)));
    for (const i of ons(row, len)) {
      const s = row[i];
      const l = melodic ? Math.min(noteLen(s), len - i) : 1;
      const j = clamp(len - (i + l), 0, len - 1);
      out[j] = { ...clone(s), slide: undefined };
    }
    return { row: out, n };
  }

  if (op === 'augment') {
    const n2 = Math.min(max, len * 2);
    const out = padded(row, n2).map((s, i) => (i < n2 ? emptyStep() : s));
    for (const i of ons(row, len)) {
      const j = i * 2;
      if (j >= n2) continue;
      const c = clone(row[i]);
      if (c.len) c.len = Math.min(c.len * 2, n2 - j);
      else if (melodic) c.len = 2;
      out[j] = c;
    }
    return { row: out, n: n2 };
  }

  // diminish: twice as fast, played twice
  const half = Math.floor(len / 2);
  if (half < 1) return keep;
  const out = row.map((s, i) => (i < len ? emptyStep() : clone(s)));
  for (const i of ons(row, len)) {
    const j = Math.floor(i / 2);
    if (out[j].on) continue;
    const c = clone(row[i]);
    if (c.len) c.len = Math.max(1, Math.round(c.len / 2));
    out[j] = c;
  }
  for (let j = 0; j < half && j + half < len; j++) out[j + half] = clone(out[j]);
  return { row: out, n };
}

// --- mutations: one meaningful change at a time ---

export type MutationKind = 'rhythm' | 'pitch' | 'length' | 'accent' | 'density' | 'ending';
export const MUTATIONS: MutationKind[] = ['rhythm', 'pitch', 'length', 'accent', 'density', 'ending'];

/** The kinds of change that make sense for a track. */
export const mutationsFor = (melodic: boolean): MutationKind[] => (melodic ? MUTATIONS : MUTATIONS.filter((k) => k !== 'pitch' && k !== 'length'));

/** Moves one hit to a free step nearby (inside [from, len)). Returns null when nothing can move. */
function moveOne(row: Step[], len: number, rng: () => number, from = 0): Step[] | null {
  const hits = ons(row, len).filter((i) => i >= from);
  const tries = hits.flatMap((i) => [1, -1, 2, -2].map((d) => [i, i + d] as const)).filter(([, j]) => j >= from && j < len && !row[j].on);
  if (!tries.length) return null;
  const [i, j] = pick(rng, tries);
  const out = row.map(clone);
  out[j] = clone(row[i]);
  if (out[j].len) out[j].len = Math.min(out[j].len!, len - j);
  out[i] = emptyStep();
  return out;
}

function changeOne(row: Step[], len: number, kind: MutationKind, rng: () => number, key: Key, melodic: boolean): Step[] | null {
  const hits = ons(row, len);
  const out = row.map(clone);
  if (kind === 'rhythm') return hits.length ? moveOne(row, len, rng) : null;
  if (kind === 'ending') {
    // only the last beat (or last quarter) of the clip changes
    const from = Math.max(0, len - Math.max(4, Math.floor(len / 4)));
    const late = hits.filter((i) => i >= from);
    if (late.length && rng() < 0.5) return moveOne(row, len, rng, from);
    if (late.length && melodic) {
      const i = pick(rng, late);
      const d = pick(rng, [1, -1, 2, -2]);
      const notes = row[i].notes.map((m) => transposeInScale(m, d, key));
      if (notes.some((m) => m < LO || m > HI)) return moveOne(row, len, rng, from);
      out[i].notes = notes;
      return out;
    }
    const free = Array.from({ length: len - from }, (_, k) => from + k).filter((i) => !row[i].on);
    if (!free.length || !hits.length) return late.length ? moveOne(row, len, rng, from) : null;
    const j = pick(rng, free);
    const prev = [...hits].reverse().find((i) => i < j) ?? hits[0];
    out[j] = { ...clone(row[prev]), len: undefined, slide: undefined, nudge: 0, played: undefined };
    return out;
  }
  if (!hits.length) return null;
  if (kind === 'pitch') {
    if (!melodic) return null;
    const i = pick(rng, hits);
    const d = pick(rng, [1, -1, 2, -2]);
    const notes = row[i].notes.map((m) => transposeInScale(m, d, key));
    if (notes.some((m) => m < LO || m > HI)) out[i].notes = row[i].notes.map((m) => transposeInScale(m, -d, key));
    else out[i].notes = notes;
    return out;
  }
  if (kind === 'length') {
    if (!melodic) return null;
    const opts = hits.flatMap((i) => {
      const next = hits.find((j) => j > i) ?? len;
      const room = next - i;
      const l = noteLen(row[i]);
      return [l + 1, l + 2, l - 1, Math.max(1, Math.floor(l / 2))].filter((x) => x >= 1 && x <= room && x !== l).map((x) => [i, x] as const);
    });
    if (!opts.length) return null;
    const [i, l] = pick(rng, opts);
    out[i].len = l;
    return out;
  }
  if (kind === 'accent') {
    const i = pick(rng, hits);
    const s = row[i];
    if (s.accent) out[i].accent = undefined;
    else if (s.vel > 0.6 && rng() < 0.5) out[i].vel = Math.round(clamp(s.vel - 0.45, 0.15, 1) * 100) / 100; // a ghost note
    else out[i].accent = true;
    return out;
  }
  // density: one hit more or one fewer
  const canDrop = hits.length > 1;
  const free = Array.from({ length: len }, (_, i) => i).filter((i) => !row[i].on);
  if (canDrop && (!free.length || rng() < 0.5)) {
    const pool = hits.filter((i) => i !== hits[0]);
    out[pick(rng, pool)] = emptyStep();
    return out;
  }
  if (!free.length) return null;
  const j = pick(rng, free);
  const prev = [...hits].reverse().find((i) => i < j) ?? hits[hits.length - 1];
  out[j] = { ...clone(row[prev]), len: undefined, slide: undefined, nudge: 0, played: undefined, vel: Math.round(clamp(row[prev].vel * 0.8, 0.2, 1) * 100) / 100 };
  return out;
}

/**
 * Exactly one change of the given kind (or, with 'any', of a kind that fits). When that kind cannot
 * change anything here, another kind is tried, so the result differs from the row whenever any change is
 * possible. Returns the row and the kind that was applied (null = nothing could change).
 */
export function mutate(row: Step[], n: number, kind: MutationKind | 'any', rng: () => number, key: Key, melodic: boolean): { row: Step[]; kind: MutationKind | null } {
  const len = Math.min(n, row.length);
  const fit = mutationsFor(melodic);
  const order = kind === 'any' ? shuffle(fit, rng) : [kind, ...shuffle(fit.filter((k) => k !== kind), rng)];
  for (const k of order) {
    const r = changeOne(row, len, k, rng, key, melodic);
    if (r) return { row: r, kind: k };
  }
  return { row: row.map(clone), kind: null };
}

function shuffle<T>(xs: T[], rng: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface Mutation { row: Step[]; kind: MutationKind | null }

/** `count` generations: each one change away from the one before. */
export function generations(row: Step[], n: number, count: number, rng: () => number, key: Key, melodic: boolean): Mutation[] {
  const out: Mutation[] = [];
  let cur = row;
  for (let i = 0; i < count; i++) {
    const v = mutate(cur, n, 'any', rng, key, melodic);
    out.push(v);
    cur = v.row;
  }
  return out;
}

// --- variations: the same material, rewritten as differently as possible ---

/** How a melodic variation moves over the clip's own notes: 0..3 = root, third, fifth, octave above the anchor; 4 = the octave's third… */
type Contour = number[] | 'walk';
/** One way to rewrite a clip. `cells` are one-bar rhythms (16 steps) to choose from. */
interface Character { id: string; cells: number[][]; contour?: Contour[]; hold?: 'short' | 'mid' | 'long' }

const EVERY2 = [0, 2, 4, 6, 8, 10, 12, 14];
const ALL16 = Array.from({ length: 16 }, (_, i) => i);

const MELODIC: Character[] = [
  { id: 'sparse', cells: [[0, 10], [0, 6], [0, 11], [4, 12]], contour: [[0, 2], [2, 0], [3, 1]], hold: 'long' },
  { id: 'running', cells: [ALL16, ALL16.filter((i) => i % 4 !== 3), ALL16.filter((i) => i % 8 !== 0)], contour: [[0, 1, 2, 3], [3, 2, 1, 0], [0, 2, 1, 3, 2, 4]], hold: 'short' },
  { id: 'threes', cells: [[0, 3, 6, 9, 12, 14], [0, 3, 6, 8, 11, 14], [0, 3, 6, 10, 12]], contour: ['walk', [0, 1, 2]], hold: 'mid' },
  { id: 'offbeat', cells: [[2, 6, 10, 14], [2, 6, 7, 10, 14, 15], [2, 5, 10, 13]], contour: [[2, 1, 0, 1], [0, 0, 2, 3]], hold: 'short' },
  { id: 'gallop', cells: [[0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15], [0, 1, 4, 5, 8, 9, 12, 13], [0, 3, 4, 7, 8, 11, 12, 15]], contour: [[0, 0, 3], [0, 3], [0, -1, 0, 2]], hold: 'short' },
  { id: 'call', cells: [[0, 1, 3, 5, 6], [0, 2, 3, 6, 7], [8, 9, 11, 13, 14]], contour: ['walk', [3, 2, 0, 1]], hold: 'mid' },
  { id: 'pulse', cells: [[0, 4, 8, 12], EVERY2, [0, 4, 6, 8, 12, 14]], contour: [[0, 0, 2, 0, 3, 0, 1, 0], [0, 2, 3, 2]], hold: 'mid' },
  { id: 'late', cells: [[1, 4, 7, 11, 13], [3, 7, 9, 12, 15], [1, 5, 7, 10, 15]], contour: [[3, 2, 1, 0, -1], 'walk'], hold: 'long' },
];

const KICK: Character[] = [
  { id: 'four', cells: [[0, 4, 8, 12]] },
  { id: 'broken', cells: [[0, 3, 10], [0, 7, 10], [0, 5, 10, 11]] },
  { id: 'threes', cells: [[0, 3, 6, 9, 12, 14], [0, 3, 6, 10, 13]] },
  { id: 'half', cells: [[0], [0, 14], [0, 11]] },
  { id: 'busy', cells: [[0, 1, 4, 6, 7, 9, 12, 14, 15], [0, 2, 3, 6, 8, 9, 11, 14]] },
  { id: 'offbeat', cells: [[0, 2, 6, 10, 14], [2, 6, 9, 14]] },
  { id: 'pairs', cells: [[0, 1, 8, 9], [0, 2, 8, 10], [0, 1, 6, 7, 12, 13]] },
  { id: 'late', cells: [[0, 7, 9, 13, 15], [0, 5, 7, 13]] },
];
const SNARE: Character[] = [
  { id: 'back', cells: [[4, 12]] },
  { id: 'half', cells: [[8], [8, 15]] },
  { id: 'ghosts', cells: [[1, 4, 7, 9, 12, 15], [2, 4, 7, 9, 10, 12]] },
  { id: 'threes', cells: [[3, 6, 11, 14], [3, 6, 9, 12, 14]] },
  { id: 'broken', cells: [[4, 10, 15], [2, 7, 10], [6, 13]] },
  { id: 'roll', cells: [[4, 8, 10, 12, 13, 14, 15], [0, 2, 4, 6, 8, 10, 12, 13, 14, 15]] },
  { id: 'offbeat', cells: [[2, 6, 10, 14], [2, 10]] },
  { id: 'late', cells: [[5, 13], [5, 7, 13]] },
];
const HAT: Character[] = [
  { id: 'offbeat', cells: [[2, 6, 10, 14]] },
  { id: 'eighths', cells: [EVERY2] },
  { id: 'sixteenths', cells: [ALL16, ALL16.filter((i) => i % 4 !== 0)] },
  { id: 'threes', cells: [[0, 3, 6, 9, 12, 15], [0, 3, 6, 8, 11, 14]] },
  { id: 'gallop', cells: [[0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15], [2, 3, 6, 7, 10, 11, 14, 15]] },
  { id: 'sparse', cells: [[4, 12], [0, 8], [6, 14]] },
  { id: 'odd', cells: [[1, 3, 5, 7, 9, 11, 13, 15], [1, 5, 9, 13]] },
  { id: 'broken', cells: [[0, 1, 5, 7, 10, 13], [1, 4, 5, 9, 10, 14]] },
];

const charactersFor = (kind: TrackKind): Character[] => (kind === 'kick' ? KICK : kind === 'snare' ? SNARE : kind === 'hat' ? HAT : MELODIC);

/** The note `tone` chord tones above (or below) `base`, stacked in thirds of the key. */
function chordTone(base: number, tone: number, key: Key): number {
  const size = SCALES[key.scale].steps.length;
  const idx = ((tone % 3) + 3) % 3;
  const oct = Math.floor(tone / 3);
  const deg = size === 12 ? [0, 3, 7] : size === 7 ? [0, 2, 4] : size === 6 ? [0, 1, 4] : [0, 1, 3];
  return transposeInScale(base, deg[idx], key) + oct * 12;
}

/** One rewrite of the row in the given character. */
function rewrite(row: Step[], len: number, c: Character, rng: () => number, key: Key, kind: TrackKind): Step[] {
  const hits = ons(row, len);
  const melodic = isMelodic(kind);
  const base = pick(rng, c.cells);
  // the second bar answers the first with one hit moved or added; the last bar of every four ends on a fill
  const answer = (cell: number[]) => {
    const set = new Set(cell);
    if (set.size > 2 && rng() < 0.5) set.delete(pick(rng, cell.slice(1)));
    const free = ALL16.filter((i) => i > 4 && !set.has(i));
    if (free.length) set.add(pick(rng, free));
    return set;
  };
  const bars = [new Set(base), answer(base), new Set(base), new Set([...base.filter((i) => i < 12), ...pick(rng, [[12, 14, 15], [13, 14], [12, 13, 14, 15], [13, 15]])])];
  const steps = Array.from({ length: len }, (_, i) => i).filter((i) => bars[Math.floor(i / 16) % 4].has(i % 16));
  if (!steps.length) steps.push(0);

  const at = (i: number) => row[[...hits].reverse().find((h) => h <= i) ?? hits[0]];
  const all = hits.flatMap((i) => row[i].notes);
  const lo = Math.max(LO, Math.min(...all) - 7);
  const hi = Math.min(HI, Math.max(...all) + 12);
  const fold = (m: number) => {
    let x = m;
    while (x > hi) x -= 12;
    while (x < lo) x += 12;
    return x;
  };
  const contour = pick(rng, c.contour ?? [[0]]);
  const slices = [...new Set(all)];
  const loud = Math.max(...hits.map((i) => row[i].vel));
  let walk = 0;
  const out = row.map((s, i) => (i < len ? emptyStep() : clone(s)));
  steps.forEach((i, k) => {
    const src = at(i);
    const beat = i % 4 === 0;
    const s: Step = { ...clone(src), on: true, prob: 1, ratchet: 1, nudge: 0, played: undefined, cond: undefined, every: undefined, len: undefined };
    s.vel = Math.round(clamp(loud * (beat ? 1 : i % 2 === 0 ? 0.85 : 0.65), 0.15, 1) * 100) / 100;
    if (melodic && src.notes.length) {
      if (contour === 'walk') walk = clamp(walk + pick(rng, [-2, -1, 1, 1, 2]), -4, 6);
      const tone = contour === 'walk' ? 0 : contour[k % contour.length];
      if (src.notes.length > 1) {
        // a chord keeps its place in the harmony: it turns over (inversions), and in between borrows a neighbour
        const turn = ((contour === 'walk' ? walk : tone) % 3 + 3) % 3;
        const sorted = [...src.notes].sort((a, b) => a - b);
        const notes = beat || rng() < 0.6 ? sorted : sorted.map((m) => transposeInScale(m, pick(rng, [-2, 2]), key));
        s.notes = [...new Set(notes.map((m, j) => fold(j < turn ? m + 12 : m)))].sort((a, b) => a - b);
      } else {
        // the note that opens the bar anchors it, so the line still follows the clip's harmony
        const anchor = at(i - (i % 16)).notes[0] ?? src.notes[0];
        s.notes = [fold(contour === 'walk' ? transposeInScale(anchor, walk, key) : chordTone(anchor, tone, key))];
      }
      const gap = (steps[k + 1] ?? len) - i;
      const l = c.hold === 'long' ? gap : c.hold === 'mid' ? Math.min(gap, 2) : 1;
      if (l > 1) s.len = l;
    } else if (slices.length > 1) {
      s.notes = [pick(rng, slices)];
    }
    out[i] = s;
  });
  return out;
}

/**
 * How different two rows sound, 0 (the same) to 1: half or more is where the hits fall, the rest (melodic
 * rows) is which notes sound at each step.
 */
export function difference(a: Step[], b: Step[], n: number, melodic: boolean): number {
  let both = 0;
  let any = 0;
  let sounding = 0;
  let other = 0;
  const ring = (row: Step[]) => {
    const out: string[] = Array.from({ length: n }, () => '');
    for (const i of ons(row, n)) for (let k = i; k < Math.min(n, i + noteLen(row[i])); k++) out[k] = row[i].notes.join();
    return out;
  };
  const ra = ring(a);
  const rb = ring(b);
  for (let i = 0; i < n; i++) {
    if (a[i]?.on || b[i]?.on) any++;
    if (a[i]?.on && b[i]?.on) both++;
    if (ra[i] || rb[i]) { sounding++; if (ra[i] !== rb[i]) other++; }
  }
  const rhythm = any ? 1 - both / any : 0;
  return melodic ? 0.6 * rhythm + 0.4 * (sounding ? other / sounding : 0) : rhythm;
}

/** Rewrites tried for each character; the one furthest from everything so far is kept. */
const TAKES = 12;
/** A character whose best rewrite is closer than this to something already there waits until the others are used. */
const FAR = 0.45;

/**
 * `count` variations that differ from the clip and from each other as much as possible: each has its own
 * character (sparse, running, off the beat, in threes…), so rhythm, density and contour all change, while
 * the key, the harmony, the register and the sound stay the clip's. With `chain` each is written from the
 * one before instead of from the clip, so the notes drift further away. With `judge` (0..1, higher is better) the best of
 * the rewrites that are far enough is kept, instead of the furthest.
 */
export function contrasts(row: Step[], n: number, count: number, rng: () => number, key: Key, kind: TrackKind, chain = false, judge?: (row: Step[]) => number): Step[][] {
  const len = Math.min(n, row.length);
  if (!ons(row, len).length) return Array.from({ length: count }, () => row.map(clone));
  const melodic = isMelodic(kind);
  const out: Step[][] = [];
  let left: Character[] = [];
  while (out.length < count) {
    if (!left.length) left = shuffle(charactersFor(kind), rng);
    const src = chain && out.length ? out[out.length - 1] : row;
    let best: { c: Character; row: Step[]; d: number; v: number } | null = null;
    for (const c of left) {
      for (let t = 0; t < TAKES; t++) {
        const r = rewrite(src, len, c, rng, key, kind);
        const d = Math.min(...[row, ...out].map((x) => difference(x, r, len, melodic)));
        const v = judge && d >= FAR ? 1 + judge(r) : d;
        if (!best || v > best.v) best = { c, row: r, d, v };
      }
      // the order is shuffled, so taking the first that is far enough keeps every press fresh
      if (!judge && best!.d >= FAR) break;
    }
    out.push(best!.row);
    left = left.filter((c) => c !== best!.c);
  }
  return out;
}

// --- slices ---

/** The passes of the loop on which some of the scattered slices play: the first of two, the second, the last of four. */
const PASSES: [number, number][] = [[1, 2], [2, 2], [4, 4]];

/**
 * Running 16ths over all the slices of a sample, a different slice on each: the bar opens on the first one,
 * beats are accented, and some of the steps between play only by chance, on some passes or in a roll, so the
 * loop is not the same twice.
 */
export function scatterSlices(slices: number, n: number, rng: () => number): Step[] {
  let last = -1;
  return Array.from({ length: n }, (_, i) => {
    let slice = 0;
    if (i % 16) do slice = Math.floor(rng() * slices); while (slice === last && slices > 1);
    last = slice;
    const beat = i % 4 === 0;
    const s: Step = { ...emptyStep(), on: true, notes: [slice], vel: beat ? 1 : i % 2 ? 0.45 : 0.7 };
    if (beat) return s;
    const r = rng();
    if (r < 0.2) s.prob = 0.6;
    else if (r < 0.35) s.every = [...pick(rng, PASSES)];
    else if (r < 0.43) s.ratchet = 2;
    return s;
  });
}

// --- lines across tracks ---

/**
 * Kick and bass as one line: no bass note starts with the kick, and a bass note that would ring into
 * the next kick is cut short there. 'duck' drops the bass notes that land on a kick; 'shift' moves them
 * to the nearest free 16th (later first), dropping only what has nowhere to go.
 * The kick row loops on its own length `kn` under the bass clip of length `bn`.
 */
export function kickBass(kick: Step[], kn: number, bass: Step[], bn: number, mode: 'duck' | 'shift'): Step[] {
  const kl = Math.max(1, Math.min(kn, kick.length));
  const len = Math.min(bn, bass.length);
  const isKick = (i: number) => !!kick[i % kl]?.on;
  const out = bass.map((s, i) => (i < len ? emptyStep() : clone(s)));
  const hits = ons(bass, len);
  const taken = new Set<number>();
  for (const i of hits) {
    let j = i;
    if (isKick(i)) {
      if (mode === 'duck') continue;
      const cands = [1, -1, 2, -2, 3, -3].map((d) => i + d).filter((x) => x >= 0 && x < len && !isKick(x) && !taken.has(x) && !(bass[x]?.on && x !== i));
      if (!cands.length) continue;
      j = cands[0];
    }
    if (taken.has(j)) continue;
    taken.add(j);
    out[j] = { ...clone(bass[i]), slide: j === i ? bass[i].slide : undefined };
  }
  // cut notes before the next kick
  for (const i of [...taken]) {
    const s = out[i];
    const l = noteLen(s);
    for (let k = 1; k < l; k++) {
      if (i + k >= len) break;
      if (isKick(i + k)) { s.len = k > 1 ? k : undefined; break; }
    }
  }
  return out;
}

/**
 * Linear drumming: at most one drum per step. `rows` are in priority order (the first wins a clash).
 * With `move`, a hit that loses moves to the next step where no drum plays (within its own clip), else it
 * is dropped. Each row keeps its own length; steps are compared at the same index.
 */
export function linearDrums(rows: Step[][], ns: number[], move: boolean): Step[][] {
  const out = rows.map((r) => r.map(clone));
  const lens = rows.map((r, t) => Math.min(ns[t] ?? r.length, r.length));
  const L = Math.max(0, ...lens);
  const busy = (i: number, except = -1) => out.some((r, t) => t !== except && i < lens[t] && r[i]?.on);
  for (let i = 0; i < L; i++) {
    let owner = -1;
    for (let t = 0; t < out.length; t++) {
      if (i >= lens[t] || !out[t][i].on) continue;
      if (owner < 0) { owner = t; continue; }
      const s = out[t][i];
      out[t][i] = emptyStep();
      if (!move) continue;
      for (let j = i + 1; j < lens[t]; j++) {
        if (!busy(j)) { out[t][j] = s; break; }
      }
    }
  }
  return out;
}

export type SplitMode = 'alternate' | 'pairs' | 'register' | 'phrase';
export const SPLITS: SplitMode[] = ['alternate', 'pairs', 'register', 'phrase'];

/**
 * Splits one line between two instruments (hocket, or with 'phrase' a sound-colour melody: each
 * half-bar goes to the other instrument). Every hit goes to exactly one of the two rows.
 */
export function splitLine(row: Step[], n: number, mode: SplitMode): [Step[], Step[]] {
  const len = Math.min(n, row.length);
  const hits = ons(row, len);
  const a = row.map((s, i) => (i < len ? emptyStep() : clone(s)));
  const b = row.map((s, i) => (i < len ? emptyStep() : clone(s)));
  const pitches = hits.map((i) => Math.max(...row[i].notes, 0)).sort((x, y) => x - y);
  const median = pitches.length ? pitches[Math.floor((pitches.length - 1) / 2)] : 0;
  hits.forEach((i, k) => {
    const s = { ...clone(row[i]), slide: undefined };
    const toB =
      mode === 'alternate' ? k % 2 === 1
      : mode === 'pairs' ? Math.floor(k / 2) % 2 === 1
      : mode === 'register' ? Math.max(...row[i].notes, 0) > median
      : Math.floor(i / 8) % 2 === 1;
    (toB ? b : a)[i] = s;
  });
  return [a, b];
}
