import type { Key } from '../model';
import type { Role, SceneContext } from './build';
import type { DrumHits, GenHit } from './generate';
import { SCALES } from '../notes';
import { TABLE } from './corpus/table';

/**
 * What a critic needs to hear a line as a line: the order of its notes, not only how many there are and how far apart.
 * The measures are compared with a small table counted from the phrase library (corpus/), and `earScore` puts them
 * together with weights learnt by telling the library's phrases from spoilt copies of them: the same notes shuffled,
 * moved off their beats, wandering at random. Nothing is learnt in the browser: the table is made by
 * scripts/train-critic.mjs.
 */
export interface EarTable {
  /** log2 chance of a move after a move: 9 kinds each way (MOVES), and a tenth row for the first move */
  move: number[][];
  /** log2 chance of an interval over the bar's root, on the downbeat, on a beat, off it: [lead, bass] */
  tone: [number[][], number[][]];
  /** log2 chance of a chord root that many semitones on from the last one */
  root: number[];
  /** log2 of how much more than by chance a note of a line starts on each sixteenth of the bar: [lead, bass] */
  onset: [number[], number[]];
  /** chance of a hit on each sixteenth of the bar */
  drum: Record<keyof DrumHits, number[]>;
  /** weights over a role's features, and the middle and the width of its scale */
  model: Partial<Record<Role, { w: Record<string, number>; mid: number; width: number }>>;
}

export const EAR_LINE = ['expect', 'place', 'settle', 'peak', 'turns', 'rhyme', 'fresh', 'close', 'touch', 'rhythm', 'tuned'] as const;
export const EAR_CHORDS = ['expect', 'topline', 'touch'] as const;
export const EAR_BEAT = ['expect', 'rhyme', 'touch'] as const;

const pc = (n: number) => ((n % 12) + 12) % 12;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const sweet = (x: number, a: number, b: number, c: number, d: number) => (x <= a || x >= d ? 0 : x < b ? (x - a) / (b - a) : x <= c ? 1 : (d - x) / (d - c));

/** An interval as one of nine moves: a sixth or more down, a fourth or fifth, a third, a step, the same note, and up again. */
export function moveOf(i: number): number {
  const a = Math.abs(i);
  const k = a === 0 ? 0 : a <= 2 ? 1 : a <= 4 ? 2 : a <= 7 ? 3 : 4;
  return 4 + (i < 0 ? -k : k);
}
/** The tenth row of the table: a move with nothing before it. */
export const FIRST = 9;
export const placeOf = (step: number) => (step % 16 === 0 ? 0 : step % 4 === 0 ? 1 : 2);

/** The line the ear follows: the top note, or a bass's lowest. */
export const lineOf = (hits: GenHit[], bass: boolean) => hits.map((h) => (bass ? Math.min(...h.notes) : Math.max(...h.notes)));

/** The root under each note: the chord's, the bass's, for a bass its own bar's first note, else the tonic. */
export function rootsUnder(hits: GenHit[], bass: boolean, ctx: SceneContext, key: Key): number[] {
  return hits.map((h) => {
    const bar = Math.floor(h.step / 16);
    const chord = ctx.chords?.[bar % ctx.chords.length];
    if (chord?.length) return pc(Math.min(...chord));
    const r = ctx.bassRoots?.[bar % ctx.bassRoots.length];
    if (r !== null && r !== undefined) return pc(r);
    if (bass) return pc(Math.min(...hits.find((x) => Math.floor(x.step / 16) === bar)!.notes));
    return pc(key.root);
  });
}

/** How strong a step of the bar is. */
const weight = (step: number) => (step % 16 === 0 ? 1 : step % 8 === 0 ? 0.85 : step % 4 === 0 ? 0.7 : step % 2 === 0 ? 0.35 : 0);

/** A played touch: loudness that varies, and more of it where the bar is strong. 0 for a flat line. */
export function touchOf(hits: GenHit[]): number {
  if (hits.length < 3) return 0.5;
  const v = hits.map((h) => Math.min(1, h.vel + (h.accent ? 0.15 : 0)));
  const s = hits.map((h) => weight(h.step));
  const mv = mean(v), ms = mean(s);
  const sd = Math.sqrt(mean(v.map((x) => (x - mv) ** 2)));
  const ss = Math.sqrt(mean(s.map((x) => (x - ms) ** 2)));
  if (sd < 1e-6) return 0;
  const corr = ss < 1e-6 ? 0 : mean(v.map((x, i) => (x - mv) * (s[i] - ms))) / (sd * ss);
  return clamp(0.5 * Math.min(1, sd / 0.06) + 0.5 * clamp((corr + 0.2) / 0.7, 0, 1), 0, 1);
}

/** An idea that comes back, at any height: the best match of rhythm and contour between two spans of the line. */
function rhyme(hits: GenHit[], line: number[], bars: number): number {
  const span = bars > 1 ? 16 : 8;
  const count = Math.max(2, Math.ceil((bars * 16) / span));
  const spans = Array.from({ length: count }, (_, i) => hits.flatMap((h, k) => (Math.floor(h.step / span) === i ? [{ at: h.step % span, n: line[k] }] : [])));
  const like = (a: { at: number; n: number }[], b: { at: number; n: number }[]) => {
    if (a.length < 2 || b.length < 2) return 0;
    let same = 0;
    for (const x of b) {
      const i = a.findIndex((y) => y.at === x.at);
      if (i < 0) continue;
      // the same direction and nearly the same size as the last note both spans share
      const j = b.indexOf(x);
      const da = i ? a[i].n - a[i - 1].n : 0, db = j ? b[j].n - b[j - 1].n : 0;
      same += Math.abs(da - db) <= 2 && Math.sign(da) === Math.sign(db) ? 1 : 0.4;
    }
    return same / Math.max(a.length, b.length);
  };
  const best = spans.slice(1).map((s, i) => Math.max(...spans.slice(0, i + 1).map((e) => like(e, s))));
  return best.length ? mean(best) : 0;
}

/**
 * In tune: 1, less for every wrong note. A note is wrong when neither the key nor the chord under it has it, the line has
 * it only once (a colour that comes back is meant) and it does not lead on. One that slips by off the beat on its way to
 * a neighbour hardly counts, one leant on before it moves counts half.
 */
export function tunedOf(hits: GenHit[], line: number[], roots: number[], ctx: SceneContext, key: Key): number {
  // five and six notes are a choice out of the minor scale: the rest of it is not wrong
  const steps = new Set([...SCALES[key.scale].steps, ...(key.scale === 'pentaMinor' || key.scale === 'blues' ? SCALES.minor.steps : [])]);
  const times = new Map<number, number>();
  for (const n of line) times.set(pc(n), (times.get(pc(n)) ?? 0) + 1);
  const wrong = line.map((n, i) => {
    if (steps.has(pc(n - key.root)) || times.get(pc(n))! > 1 || pc(n) === roots[i]) return 0;
    if (ctx.chords?.[Math.floor(hits[i].step / 16) % ctx.chords.length]?.some((x) => pc(x) === pc(n))) return 0;
    const by = i + 1 < line.length ? Math.abs(line[i + 1] - n) : 0;
    if (by === 0 || by > 2) return 1;
    return hits[i].len <= 2 && hits[i].step % 4 ? 0.2 : 0.5;
  });
  return clamp(1 - 0.6 * wrong.reduce<number>((a, b) => a + b, 0), 0, 1);
}

export function lineEar(hits: GenHit[], bass: boolean, ctx: SceneContext, key: Key, bars: number, t: EarTable = TABLE): Record<(typeof EAR_LINE)[number], number> {
  if (hits.length < 2) return { expect: 0, place: 0, settle: 0.5, peak: 0, turns: 0, rhyme: 0, fresh: 0, close: 0, touch: 0.5, rhythm: 0.5, tuned: 1 };
  const line = lineOf(hits, bass);
  const iv = line.slice(1).map((n, i) => n - line[i]);
  const moves = iv.map(moveOf);
  const expect = mean(moves.map((m, i) => t.move[i ? moves[i - 1] : FIRST][m]));
  const roots = rootsUnder(hits, bass, ctx, key);
  const tone = t.tone[bass ? 1 : 0];
  let pw = 0, ps = 0;
  hits.forEach((h, i) => { const w = Math.min(4, h.len) * (1 + weight(h.step)); pw += w; ps += w * tone[placeOf(h.step)][pc(line[i] - roots[i])]; });
  // a leap is filled in: the line turns back, by less
  const leaps = iv.flatMap((x, i) => (Math.abs(x) >= 5 && i + 1 < iv.length ? [iv[i + 1] === 0 ? 0.5 : Math.sign(iv[i + 1]) !== Math.sign(x) && Math.abs(iv[i + 1]) < Math.abs(x) ? 1 : 0] : []));
  const top = bass ? Math.min(...line) : Math.max(...line);
  // the summit is reached once in two bars or so, not hammered
  const tops = line.filter((n, i) => n === top && (i === 0 || line[i - 1] !== top)).length / Math.max(1, bars / 2);
  const went = iv.filter((x) => x);
  const rev = went.length > 1 ? went.slice(1).filter((x, i) => Math.sign(x) !== Math.sign(went[i])).length / (went.length - 1) : 0;
  const counts = Array(9).fill(0) as number[];
  for (const m of moves) counts[m]++;
  const ent = counts.reduce((a, c) => (c ? a - (c / moves.length) * Math.log2(c / moves.length) : a), 0);
  const last = Math.abs(iv[iv.length - 1]);
  return {
    expect: clamp(1 + expect / 5, 0, 1),
    place: clamp(1 + ps / Math.max(1e-6, pw) / 6, 0, 1),
    settle: leaps.length ? mean(leaps) : 0.7,
    peak: bass ? 0.5 : tops <= 1 ? 1 : clamp(1.3 - tops * 0.3, 0, 1),
    turns: sweet(rev, -0.01, 0.25, 0.6, 1.05),
    rhyme: rhyme(hits, line, bars),
    fresh: clamp(ent / 2.4, 0, 1),
    close: last <= 2 ? 1 : last <= 4 ? 0.7 : 0.3,
    touch: touchOf(hits),
    rhythm: clamp(0.6 + mean(hits.map((h) => t.onset[bass ? 1 : 0][h.step % 16])) / 2.5, 0, 1),
    tuned: tunedOf(hits, line, roots, ctx, key),
  };
}

export function chordEar(hits: GenHit[], t: EarTable = TABLE): Record<(typeof EAR_CHORDS)[number], number> {
  const roots = hits.map((h) => pc(Math.min(...h.notes))).filter((r, i, a) => i === 0 || r !== a[i - 1]);
  const moves = roots.slice(1).map((r, i) => t.root[pc(r - roots[i])]);
  const tops = hits.map((h) => Math.max(...h.notes));
  const steps = tops.slice(1).map((n, i) => Math.abs(n - tops[i])).filter((x) => x);
  return { expect: moves.length ? clamp(1 + mean(moves) / 6, 0, 1) : 0.6, topline: steps.length ? 1 - clamp((mean(steps) - 2) / 5, 0, 1) : 0.8, touch: touchOf(hits) };
}

export function beatEar(d: DrumHits, bars: number, t: EarTable = TABLE): Record<(typeof EAR_BEAT)[number], number> {
  const voices = (['kick', 'snare', 'hat'] as const).filter((v) => d[v].length);
  if (!voices.length) return { expect: 0, rhyme: 0, touch: 0 };
  const expect = mean(voices.map((v) => {
    const lift = d[v].map((h) => Math.log2(t.drum[v][h.step % 16] / mean(t.drum[v])));
    return clamp(0.5 + mean(lift) / 2.5, 0, 1);
  }));
  const bar = (b: number) => new Set(voices.flatMap((v) => d[v].filter((h) => Math.floor(h.step / 16) === b).map((h) => `${v}${h.step % 16}`)));
  const first = bar(0);
  const same = Array.from({ length: Math.max(0, bars - 1) }, (_, b) => { const x = bar(b + 1); return [...x].filter((k) => first.has(k)).length / Math.max(1, new Set([...x, ...first]).size); });
  return { expect, rhyme: same.length ? mean(same) : 0.8, touch: mean(voices.map((v) => touchOf(d[v]))) };
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
/** 0..1: how much a part sounds like one somebody wrote; null for a role with nothing learnt. */
export function earScore(role: Role, f: Record<string, number>, t: EarTable = TABLE): number | null {
  const m = t.model[role];
  if (!m) return null;
  const z = Object.entries(m.w).reduce((a, [k, w]) => a + w * (f[k] ?? 0.5), 0);
  return sigmoid((z - m.mid) / m.width);
}
