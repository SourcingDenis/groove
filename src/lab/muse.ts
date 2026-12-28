import { emptyStep, type Key, type Step, type TrackKind } from '../model';
import { guessKey, inScale, transposeInScale } from '../notes';
import { contrasts, mutate, transform, type MutationKind } from '../variation';
import { generateBass, generateChords, generateMelody, mulberry32, STYLES, type GenHit, type MoodId } from './generate';
import { RANGE } from './phrase';

/**
 * Muse: one phrase and the places it could go. A seed (a clip, a generated line, a hum) is grown into a
 * handful of branches at a chosen distance from it; any branch can become the next seed. Pure and seeded:
 * the same phrase, distance and seed always give the same branches.
 */

export type MuseKind = Extract<TrackKind, 'bass' | 'lead' | 'chord' | 'bell'>;
export const MUSE_KINDS: MuseKind[] = ['lead', 'bass', 'chord', 'bell'];
export const isMuseKind = (k: TrackKind | undefined): k is MuseKind => MUSE_KINDS.includes(k as MuseKind);

export interface Phrase { kind: MuseKind; bars: number; hits: GenHit[] }

export type Distance = 'near' | 'different' | 'far';
export const DISTANCES: { id: Distance; label: string }[] = [
  { id: 'near', label: 'Nearby' },
  { id: 'different', label: 'Turned around' },
  { id: 'far', label: 'Far out' },
];

/** `move` is interface text (English source): what was done to the phrase. */
export interface Branch extends Phrase { move: string }

export const BRANCHES = 6;
const MAX_BARS = 8;

export interface GrowOptions { key: Key; mood: MoodId; seed: number }

/** A clip's steps as a phrase's hits; `every`, accents and locks are kept. */
export function hitsFromRow(row: Step[], n: number): GenHit[] {
  return row.slice(0, n).flatMap((s, step) => {
    if (!s?.on) return [];
    const h: GenHit = { step, notes: [...s.notes], vel: s.vel, len: s.len ?? 1 };
    if (s.slide) h.slide = true;
    if (s.accent) h.accent = true;
    if (s.prob < 1) h.prob = s.prob;
    if (s.ratchet > 1) h.ratchet = s.ratchet;
    if (s.nudge) h.nudge = s.nudge;
    if (s.every) h.every = [s.every[0], s.every[1]];
    if (s.locks) h.locks = { tone: s.locks.tone, decay: s.locks.decay };
    return [h];
  });
}

export function rowFromHits(hits: GenHit[], n: number): Step[] {
  const row = Array.from({ length: n }, () => emptyStep());
  for (const h of hits) {
    if (h.step < 0 || h.step >= n) continue;
    const s = row[h.step];
    s.on = true;
    s.notes = [...h.notes];
    s.vel = h.vel;
    if (h.len > 1) s.len = Math.min(h.len, n - h.step);
    if (h.slide) s.slide = true;
    if (h.accent) s.accent = true;
    if (h.prob !== undefined) s.prob = h.prob;
    if (h.ratchet) s.ratchet = h.ratchet;
    if (h.nudge) s.nudge = h.nudge;
    if (h.every) s.every = [h.every[0], h.every[1]];
    if (h.locks) s.locks = { ...h.locks };
  }
  return row;
}

const notesOf = (hits: GenHit[]) => hits.flatMap((h) => h.notes);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Notes brought back into the instrument's range by octaves. */
function folded(hits: GenHit[], kind: MuseKind): GenHit[] {
  const [lo, hi] = RANGE[kind];
  const fold = (m: number) => {
    let x = m;
    while (x > hi) x -= 12;
    while (x < lo) x += 12;
    return x;
  };
  return hits.map((h) => ({ ...h, notes: [...new Set(h.notes.map(fold))].sort((a, b) => a - b) }));
}

/** Without a key set, new notes follow the key heard in the phrase, or they would be any semitone. */
export const keyFor = (p: Phrase, key: Key): Key => (key.scale === 'chromatic' ? guessKey(notesOf(p.hits), key) : key);

/** Small changes of one sort, about one per bar. */
function nudged(p: Phrase, kind: MutationKind, rng: () => number, key: Key): GenHit[] {
  const n = p.bars * 16;
  let row = rowFromHits(p.hits, n);
  for (let i = 0; i < p.bars; i++) row = mutate(row, n, kind, rng, key, true).row;
  return hitsFromRow(row, n);
}

/** The phrase said, then answered: the same opening, a last bar that comes home to the key. */
function answered(p: Phrase, rng: () => number, key: Key): Phrase | null {
  if (p.bars * 2 > MAX_BARS || !p.hits.length) return null;
  const n = p.bars * 16;
  const from = n - 8;
  const reply = p.hits.map((h) => ({ ...h, step: h.step + n, notes: [...h.notes] }));
  // the tail is rewritten: what was there gives way to one long note on the root
  const kept = reply.filter((h) => h.step < n + from);
  const last = p.hits[p.hits.length - 1];
  const low = Math.min(...last.notes);
  let shift = ((key.root - low) % 12 + 12) % 12;
  if (shift > 6) shift -= 12;
  const at = n + from + (rng() < 0.5 ? 0 : 2);
  const home: GenHit = { step: at, notes: p.kind === 'chord' ? [0, 2, 4].map((d) => transposeInScale(low + shift, d, key)) : [low + shift], vel: last.vel, len: 2 * n - at };
  const before = kept.map((h) => ({ ...h, len: Math.min(h.len, at - h.step) }));
  return { kind: p.kind, bars: p.bars * 2, hits: folded([...p.hits, ...before, home], p.kind) };
}

/** Room to breathe: the notes off the beat go, the ones left ring until the next. */
function calmer(p: Phrase): GenHit[] {
  const on = p.hits.filter((h, i) => i === 0 || h.step % 4 === 0);
  const kept = on.length < p.hits.length ? on : p.hits.filter((_, i) => i % 2 === 0);
  return kept.map((h, i) => ({ ...h, len: Math.max(1, (kept[i + 1]?.step ?? p.bars * 16) - h.step) }));
}

/** Passing notes in the gaps: a note that lasts two steps or more gives its second half to a neighbour. */
function busier(p: Phrase, rng: () => number, key: Key): GenHit[] {
  return p.hits.flatMap((h, i) => {
    const room = (p.hits[i + 1]?.step ?? p.bars * 16) - h.step;
    if (room < 2) return [h];
    const half = Math.ceil(room / 2);
    const d = rng() < 0.5 ? 1 : -1;
    const passing: GenHit = {
      step: h.step + half,
      notes: h.notes.length > 1 ? [...h.notes] : [transposeInScale(h.notes[0], d, key)],
      vel: Math.round(h.vel * 75) / 100,
      len: Math.max(1, Math.min(room - half, h.len)),
    };
    return [{ ...h, len: Math.min(h.len, half) }, passing];
  });
}

function turned(p: Phrase, op: 'invert' | 'retrograde' | 'up', key: Key): GenHit[] {
  const n = p.bars * 16;
  let row = rowFromHits(p.hits, n);
  for (let i = 0; i < (op === 'up' ? 2 : 1); i++) row = transform(row, n, op, key, true, n).row;
  return folded(hitsFromRow(row, n), p.kind);
}

/** The same notes pushed later along the bar, so the accents move. */
function shifted(p: Phrase, by: number): GenHit[] {
  const n = p.bars * 16;
  return p.hits.map((h) => {
    const step = (h.step + by) % n;
    return { ...h, step, len: Math.min(h.len, n - step) };
  }).sort((a, b) => a.step - b.step);
}

/** The chord of each bar, taken from the phrase itself, so a new line stays on its harmony. */
function harmonyOf(p: Phrase): number[][] {
  return Array.from({ length: p.bars }, (_, b) => {
    const bar = p.hits.filter((h) => h.step >= b * 16 && h.step < b * 16 + 16);
    const src = bar.length ? bar : p.hits;
    return [...new Set(src.filter((h) => h.step % 8 === 0 || src.length < 3).flatMap((h) => h.notes))].sort((a, b2) => a - b2);
  });
}

/** A line of its own in a named shape over the phrase's harmony. */
function fresh(p: Phrase, o: GrowOptions, key: Key, seed: number): Branch {
  const part = p.kind === 'bass' ? 'bass' : p.kind === 'chord' ? 'chords' : 'melody';
  const shapes = STYLES[part].filter((s) => s.id !== 'auto' && s.id !== 'kick');
  const shape = shapes[Math.floor(mulberry32(seed)() * shapes.length) % shapes.length];
  const make = p.kind === 'bass' ? generateBass : p.kind === 'chord' ? generateChords : generateMelody;
  const chords = harmonyOf(p);
  const hits = make({ key, mood: o.mood, bars: p.bars, density: 0.6, seed, style: shape.id, range: RANGE[p.kind], ...(chords.every((c) => c.length) ? { chords } : {}) });
  return { kind: p.kind, bars: p.bars, hits, move: shape.label };
}

const MUTATED: [MutationKind, string][] = [
  ['ending', 'Another ending'],
  ['rhythm', 'Notes moved'],
  ['pitch', 'Other pitches'],
  ['length', 'Other lengths'],
  ['density', 'A note in, a note out'],
];

export const signature = (p: Phrase) => `${p.bars}|${p.hits.map((h) => `${h.step}:${h.notes.join()}:${h.len}`).join(' ')}`;

function candidates(p: Phrase, distance: Distance, o: GrowOptions, salt: number): Branch[] {
  const seed = (o.seed + salt * 7919) >>> 0;
  const rng = mulberry32(seed);
  const key = keyFor(p, o.key);
  const same = (move: string, hits: GenHit[]): Branch => ({ kind: p.kind, bars: p.bars, hits, move });
  if (distance === 'near') {
    return [...MUTATED.map(([kind, move]) => same(move, nudged(p, kind, rng, key))), same('Shifted', shifted(p, 2))];
  }
  if (distance === 'different') {
    const reply = answered(p, rng, key);
    return [
      ...(reply ? [{ ...reply, move: 'Question and answer' }] : []),
      ...(p.kind === 'chord' ? [] : [same('Upside down', turned(p, 'invert', key))]),
      same('Backwards', turned(p, 'retrograde', key)),
      same('Calmer', calmer(p)),
      same('Busier', busier(p, rng, key)),
      same('Higher up', turned(p, 'up', key)),
      same('Shifted', shifted(p, 3)),
    ];
  }
  const n = p.bars * 16;
  const rewrites = contrasts(rowFromHits(p.hits, n), n, 4, rng, key, p.kind).map((r) => same('Rewritten', folded(hitsFromRow(r, n), p.kind)));
  return [...rewrites, fresh(p, o, key, seed + 1), fresh(p, o, key, seed + 2), fresh(p, o, key, seed + 3)];
}

/** Up to `BRANCHES` ways on from the phrase, none the same as it or as another. */
export function grow(p: Phrase, distance: Distance, o: GrowOptions): Branch[] {
  if (!p.hits.length) return [];
  const seen = new Set([signature(p)]);
  const out: Branch[] = [];
  for (let salt = 0; salt < 3 && out.length < BRANCHES; salt++) {
    for (const b of candidates(p, distance, o, salt)) {
      const id = signature(b);
      if (!b.hits.length || seen.has(id) || out.length >= BRANCHES) continue;
      // a later round only fills the places still free, never a move already shown
      if (salt && out.some((x) => x.move === b.move)) continue;
      seen.add(id);
      out.push(b);
    }
  }
  return out;
}

export type Trait = 'More notes' | 'Fewer notes' | 'Higher' | 'Lower' | 'Longer' | 'Off the beat' | 'Out of key';

/** What a listener would notice first about a branch, next to the phrase it came from. */
export function traits(from: Phrase, to: Phrase, key: Key): Trait[] {
  const out: Trait[] = [];
  const rate = (p: Phrase) => p.hits.length / p.bars;
  const off = (p: Phrase) => (p.hits.length ? p.hits.filter((h) => h.step % 4 !== 0).length / p.hits.length : 0);
  if (to.bars > from.bars) out.push('Longer');
  if (rate(to) >= rate(from) * 1.25) out.push('More notes');
  else if (rate(to) <= rate(from) * 0.75) out.push('Fewer notes');
  const move = mean(notesOf(to.hits)) - mean(notesOf(from.hits));
  if (move >= 3) out.push('Higher');
  else if (move <= -3) out.push('Lower');
  if (off(to) - off(from) >= 0.25) out.push('Off the beat');
  if (key.scale !== 'chromatic' && notesOf(to.hits).some((m) => !inScale(m, key))) out.push('Out of key');
  return out.slice(0, 2);
}
