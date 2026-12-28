import { emptyStep, type Key, type Step } from '../model';
import { mutate } from '../variation';
import { bassRoots, buildPart, hitsOf, sceneHarmony, type PartOptions, type Role, type SceneContext } from './build';
import { likeness, partFeatures, scorePart, type Part, type PartTaste, type RankedPart } from './critic';
import { mulberry32, type DrumHits, type GenHit, type MoodId } from './generate';

/**
 * Two ways to change a take without starting over, both picked by the critic:
 * - similar takes: one or two small changes (a note a step up, a hit moved, a note longer, one more or fewer),
 *   so the idea stays and a detail moves;
 * - a piece rolled again: the steps [from, to) get new notes, everything outside stays as it is.
 * Both can be limited to a piece. Pure and seeded, so they are tested.
 */

/** A piece of the clip in steps: [from, to). */
export type Piece = [from: number, to: number];

const DRUMS = ['kick', 'snare', 'hat'] as const;
const isDrums = (p: Part): p is DrumHits => !Array.isArray(p);

/** Hits as a row of steps (what the variation tools work on). */
export function rowOf(hits: GenHit[], len: number): Step[] {
  const row = Array.from({ length: len }, emptyStep);
  for (const h of hits) {
    if (h.step < 0 || h.step >= len) continue;
    const s = row[h.step];
    s.on = true;
    s.notes = [...h.notes];
    s.vel = h.vel;
    if (h.len > 1) s.len = Math.min(h.len, len - h.step);
    if (h.slide) s.slide = true;
    if (h.accent) s.accent = true;
    if (h.prob !== undefined) s.prob = h.prob;
    if (h.ratchet) s.ratchet = h.ratchet;
    if (h.nudge) s.nudge = h.nudge;
    if (h.every) s.every = [...h.every];
  }
  return row;
}

const hitsIn = (hits: GenHit[], [a, b]: Piece) => hits.filter((h) => h.step >= a && h.step < b);

/**
 * The hits of `outside` before and after the piece, and those of `inside` within it. A note that starts before
 * the piece is cut where the piece begins, a new one is cut where it ends.
 */
export function splice(outside: GenHit[], inside: GenHit[], [a, b]: Piece): GenHit[] {
  const keep = outside.filter((h) => h.step < a || h.step >= b).map((h) => (h.step < a && h.step + h.len > a ? { ...h, len: a - h.step } : { ...h }));
  const fresh = hitsIn(inside, [a, b]).map((h) => ({ ...h, len: Math.max(1, Math.min(h.len, b - h.step)) }));
  return [...keep, ...fresh].sort((x, y) => x.step - y.step);
}

function spliceParts(outside: Part, inside: Part, piece: Piece): Part {
  if (isDrums(outside) && isDrums(inside)) return Object.fromEntries(DRUMS.map((k) => [k, splice(outside[k], inside[k], piece)])) as unknown as DrumHits;
  return splice(outside as GenHit[], inside as GenHit[], piece);
}

/** One or two small changes to a part; with a piece, only changes inside it count. */
export function nudgePart(part: Part, len: number, key: Key, rng: () => number, piece?: Piece): Part {
  const changes = rng() < 0.6 ? 1 : 2;
  const one = (hits: GenHit[], melodic: boolean) => {
    // inside a piece the changes are made on the piece alone, so every one of them lands there
    const [a, b] = piece ?? [0, len];
    const sub = hitsIn(hits, [a, b]).map((h) => ({ ...h, step: h.step - a, len: Math.min(h.len, b - h.step) }));
    let row = rowOf(sub, b - a);
    for (let i = 0; i < changes; i++) row = mutate(row, b - a, 'any', rng, key, melodic).row;
    const out = hitsOf(row).map((h) => ({ ...h, step: h.step + a }));
    return piece ? splice(hits, out, piece) : out;
  };
  if (isDrums(part)) {
    // one drum changes (two changes may touch two)
    const out = { kick: part.kick, snare: part.snare, hat: part.hat };
    // a drum the take leaves out stays out
    const used = DRUMS.filter((d) => part[d].length);
    const from = used.length ? used : DRUMS;
    const k = from[Math.floor(rng() * from.length) % from.length];
    out[k] = one(part[k], false);
    return out;
  }
  return one(part, true);
}

const sameAs = (a: Part, b: Part) => likeness(a, b) >= 0.999;
const emptyPart = (p: Part) => (isDrums(p) ? !p.kick.length && !p.snare.length && !p.hat.length : !p.length);

export interface AroundOptions {
  role: Role;
  /** the take to stay close to */
  source: Part;
  /** options of the generator (key, mood, bars, density, seed, style) */
  o: PartOptions;
  ctx: SceneContext;
  taste?: PartTaste | null;
  /** only this piece changes */
  piece?: Piece;
  count?: number;
  keep?: number;
}

function ranked(a: AroundOptions, takes: Part[]): RankedPart[] {
  const { role, o, ctx, taste } = a;
  const c = { role, ctx, key: o.key, mood: o.mood as MoodId, bars: o.bars, density: o.density };
  const all: RankedPart[] = [];
  takes.forEach((part, i) => {
    if (emptyPart(part) || sameAs(part, a.source)) return;
    const features = partFeatures(role, part, ctx, o.key, o.bars);
    all.push({ seed: (o.seed + i) % 1_000_000, part, features, scored: scorePart(c, features, taste) });
  });
  all.sort((x, y) => y.scored.score - x.scored.score || x.seed - y.seed);
  const out: RankedPart[] = [];
  const keep = a.keep ?? 6;
  for (const r of all) {
    if (out.length >= keep) break;
    if (out.every((x) => !sameAs(x.part, r.part) && likeness(x.part, r.part) < 0.92)) out.push(r);
  }
  return out;
}

/** Takes close to the source: small changes, the best by the critic, none the same as the source or each other. */
export function similarTakes(a: AroundOptions): RankedPart[] {
  const rng = mulberry32(a.o.seed ^ 0x5eed51);
  const len = a.o.bars * 16;
  const takes = Array.from({ length: a.count ?? 60 }, () => nudgePart(a.source, len, a.o.key, rng, a.piece));
  return ranked(a, takes);
}

/** The piece rolled again: new notes inside it from fresh takes, the rest of the source kept, the best by the critic. */
export function rerollPiece(a: AroundOptions & { piece: Piece }): RankedPart[] {
  const takes = Array.from({ length: a.count ?? 80 }, (_, i) => {
    const fresh = buildPart(a.role, { ...a.o, seed: (a.o.seed + i * 7919) % 1_000_000 }, a.ctx);
    return spliceParts(a.source, fresh, a.piece);
  });
  return ranked(a, takes);
}

/** Bars as runs of steps: neighbours joined, so a note may ring from one kept bar into the next. */
export function barRuns(bars: number[]): Piece[] {
  const out: Piece[] = [];
  for (const b of [...new Set(bars)].sort((x, y) => x - y)) {
    const last = out[out.length - 1];
    if (last && last[1] === b * 16) last[1] += 16;
    else out.push([b * 16, (b + 1) * 16]);
  }
  return out;
}

/**
 * A line with no chords around it takes its progression from the seed, so takes would not agree bar to bar:
 * the chords heard in the source are held for all of them.
 */
function holdHarmony(role: Role, source: Part, o: PartOptions, ctx: SceneContext): SceneContext {
  if (role === 'beat' || role === 'chords' || ctx.chords || ctx.melody || isDrums(source) || (role !== 'bass' && ctx.bassRoots)) return ctx;
  const own = role === 'bass' ? { from: [], bassRoots: bassRoots(rowOf(source, o.bars * 16), o.bars) } : { from: [], melody: source };
  const h = sceneHarmony(o, own);
  return h ? { ...ctx, chords: h.map((c) => c.pcs.map((n) => 48 + (n % 12))) } : ctx;
}

/**
 * A jam over the beat: new takes with the kept bars of the source put back, the best by the critic first.
 * Keep what you like of each and roll the rest, until the line is made of good bars only.
 */
export function rollKept(a: AroundOptions & { kept: number[] }): RankedPart[] {
  const ctx = holdHarmony(a.role, a.source, a.o, a.ctx);
  const runs = barRuns(a.kept);
  const takes = Array.from({ length: a.count ?? 80 }, (_, i) => {
    const fresh = buildPart(a.role, { ...a.o, seed: (a.o.seed + i * 7919) % 1_000_000 }, ctx);
    return runs.reduce((part, run) => spliceParts(part, a.source, run), fresh);
  });
  return ranked({ ...a, ctx }, takes);
}

/** A piece from a drag on the ruler: whole beats, inside the clip, at least one beat. */
export function pieceOf(a: number, b: number, total: number): Piece {
  const lo = Math.max(0, Math.min(a, b));
  const hi = Math.min(total, Math.max(a, b) + 1);
  const from = Math.floor(lo / 4) * 4;
  const to = Math.min(total, Math.max(from + 4, Math.ceil(hi / 4) * 4));
  return [from, to];
}
