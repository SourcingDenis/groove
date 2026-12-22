import { emptyStep, MAX_STEPS, type Key, type Step } from './model';
import { SCALES, snapToScale, transposeInScale } from './notes';
import { rotate } from './stepops';

/**
 * Developing material: rule-based transformations of a clip, variations that each make one change,
 * and whole-beat tools (kick and bass as one line, linear drums, a melody split between two tracks).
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

// --- variations: one meaningful change at a time ---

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

export interface Variation { row: Step[]; kind: MutationKind | null }

/** `count` variations of the original, each one change away from it, cycling through the kinds that fit. */
export function clones(row: Step[], n: number, count: number, rng: () => number, key: Key, melodic: boolean): Variation[] {
  const kinds = shuffle(mutationsFor(melodic), rng);
  return Array.from({ length: count }, (_, i) => mutate(row, n, kinds[i % kinds.length], rng, key, melodic));
}

/** `count` generations: each one change away from the one before. */
export function generations(row: Step[], n: number, count: number, rng: () => number, key: Key, melodic: boolean): Variation[] {
  const out: Variation[] = [];
  let cur = row;
  for (let i = 0; i < count; i++) {
    const v = mutate(cur, n, 'any', rng, key, melodic);
    out.push(v);
    cur = v.row;
  }
  return out;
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
