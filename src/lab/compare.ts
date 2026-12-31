/**
 * Two melodies over the same beat, bass and chords, and nothing that says which is which: what a person's ear says
 * where the critic can only guess (ui/site/ComparePage.svelte). A round asks three things: are the shapes the critic
 * marks down weak to the ear as well, does it put a better take above a worse one of the same source, and which source
 * is liked. Four questions come back with the sides changed, to show how steady the answers are.
 * What is heard last is liked better, whatever it is: each plays twice, by turns, and A begins as often as B.
 * A question is made from the round's seed and its number alone. The answers teach nothing by themselves.
 */
import type { Project } from '../model';
import { sceneContext, type SceneContext, type PartOptions, buildPart } from './build';
import { advance, buildChain, emptyChain, styleOf, type Chain } from './chain';
import { partFeatures, scorePart, signature } from './critic';
import { MELODY_STYLES, mulberry32, type GenHit } from './generate';
import { roleTracks, takesFor } from './guide';
import { seededPart } from './seeds';
import { walkPart } from './walk';

export type Kind = 'shape' | 'critic' | 'source';
export type Choice = 'a' | 'b' | 'same';
export type From = 'made' | 'library' | 'walked';
/** `by`: the shape's id, or the source */
export interface Take { by: string; score: number; hits: GenHit[] }
export interface Question { n: number; kind: Kind; style: string; a: Take; b: Take; /** the question this one repeats, sides changed */ again?: number; /** the side that is heard first */ first: 'a' | 'b'; backing: Chain; ctx: SceneContext }

/** The shapes the critic scores lowest. */
export const DOUBTED = ['ostinato', 'displace', 'arp', 'fragments'];
export const TRUSTED = MELODY_STYLES.map((s) => s.id).filter((id) => id !== 'auto' && !DOUBTED.includes(id));

type Spec = { kind: 'shape'; by: string } | { kind: 'critic'; by: From } | { kind: 'source'; by: [From, From] };
const SPECS: Spec[] = [
  ...[...DOUBTED, ...DOUBTED].map((by) => ({ kind: 'shape' as const, by })),
  ...(['made', 'library', 'walked', 'made', 'library', 'walked'] as const).map((by) => ({ kind: 'critic' as const, by })),
  ...([['made', 'library'], ['made', 'walked'], ['library', 'walked'], ['made', 'library']] as [From, From][]).map((by) => ({ kind: 'source' as const, by })),
];
/** place in the round: the place whose question comes back there */
const AGAIN: Record<number, number> = { 12: 1, 15: 4, 18: 6, 21: 9 };
export const ROUND = SPECS.length + Object.keys(AGAIN).length;

function shuffled<T>(list: readonly T[], seed: number): T[] {
  const rng = mulberry32(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Which question of SPECS stands at a place of the round. */
const specAt = (seed: number, n: number): number =>
  shuffled(SPECS.map((_, i) => i), seed ^ 0x5bd1e995)[n - Object.keys(AGAIN).filter((x) => +x < n).length];

/**
 * The side heard first: A in exactly half of the round. A question that comes back begins with the same letter, and as
 * its sides are changed, with the other melody.
 */
export function firstOf(seed: number, n: number): 'a' | 'b' {
  if (AGAIN[n] !== undefined) return firstOf(seed, AGAIN[n]);
  const twice = Object.values(AGAIN);
  const once = Array.from({ length: ROUND }, (_, i) => i).filter((i) => AGAIN[i] === undefined && !twice.includes(i));
  return shuffled(twice.includes(n) ? twice : once, seed ^ 0x3c6ef372).indexOf(n) % 2 ? 'b' : 'a';
}
/** laps heard before the choice opens: first, second, first, second */
export const HEARINGS = 4;
export const sideAt = (first: 'a' | 'b', lap: number): 'a' | 'b' => (lap % 2 ? (first === 'a' ? 'b' : 'a') : first);

/** How loud every melody is on average: the louder of two is liked better, whatever it plays. */
const LOUD = 0.72;
export function level(hits: GenHit[]): GenHit[] {
  const k = LOUD / (hits.reduce((s, h) => s + h.vel, 0) / Math.max(1, hits.length) || 1);
  return hits.map((h) => ({ ...h, vel: Math.min(1, h.vel * k) }));
}

const ownSeed = (seed: number, k: number) => (seed * 31 + k * 7177) % 1_000_000;
/** Do the two of a question change places? Drawn apart from the melodies, so that the side says nothing about them. */
export const turned = (seed: number, n: number) => mulberry32(ownSeed(seed, specAt(seed, n)) ^ 0x2f6e2b1)() < 0.5;

const TRIES = 40;
/** short enough to hear both twice */
const BARS = 2;
/** the backings of every round so far: a seed stands for the same questions */
const STYLES = ['house', 'techno', 'lofi', 'hiphop'];
export function question(seed: number, n: number): Question {
  if (AGAIN[n] !== undefined) {
    const q = question(seed, AGAIN[n]);
    return { ...q, n, again: AGAIN[n], a: q.b, b: q.a };
  }
  const k = specAt(seed, n);
  const spec = SPECS[k];
  const own = ownSeed(seed, k);
  const rng = mulberry32(own);
  const style = STYLES[(k + (k >> 2) + seed) % STYLES.length];
  let backing = emptyChain(style, BARS);
  for (let i = 0; i < 3; i++) backing = advance(backing, own + i * 101);

  const g = styleOf(style);
  const p = buildChain(backing).project;
  const ctx = sceneContext(p, 0, BARS, roleTracks(p, 'lead'));
  const o: PartOptions = { key: p.key, mood: g.mood, bars: BARS, density: g.density, seed: own, style: 'auto' };
  const score = (hits: GenHit[]) => scorePart({ role: 'lead', ctx, ...o }, partFeatures('lead', hits, ctx, o.key, BARS)).score;

  /** takes of one source, the critic's favourite first */
  const from = (source: From): Take[] => {
    const make = { made: buildPart, library: seededPart, walked: walkPart }[source];
    return Array.from({ length: TRIES }, (_, i) => make('lead', { ...o, seed: (own + i * 7919) % 1_000_000 }, ctx) as GenHit[] | null)
      .flatMap((hits) => (hits?.length ? [{ by: source, score: score(hits), hits }] : []))
      .sort((x, y) => y.score - x.score);
  };
  /** the take the app would offer for a shape asked for by name */
  const shaped = (by: string): Take => {
    const best = takesFor(p, 'lead', 0, { ...o, style: by }, null, 1).items[0];
    return { by, score: best.scored.score, hits: best.part as GenHit[] };
  };

  let pair: [Take, Take];
  if (spec.kind === 'shape') pair = [shaped(spec.by), shaped(TRUSTED[Math.floor(rng() * TRUSTED.length)])];
  else if (spec.kind === 'source') pair = [from(spec.by[0])[0], from(spec.by[1])[0]];
  else {
    // the best against one of the lower quarter: a gap the critic is sure of, and not the worst there is
    const all = from(spec.by);
    pair = [all[0], all[Math.floor(all.length * 0.8)]];
  }
  if (turned(seed, n)) pair.reverse();
  return { n, first: firstOf(seed, n), kind: spec.kind, style, a: pair[0], b: pair[1], backing, ctx };
}

/** The project one side of a question is heard in. Every pass is the same: a note left to chance or to every other pass would tell the sides apart. */
export const hear = (q: Question, side: 'a' | 'b'): Project => {
  const c: Chain = { ...q.backing, depth: 4, parts: { ...q.backing.parts, lead: level(q[side].hits) } };
  const p = structuredClone(buildChain(c).project);
  for (const row of p.patterns[0].steps) for (const s of row) {
    if (s.prob < 0.5 || (s.every && s.every[0] !== 1)) s.on = false;
    s.prob = 1;
    delete s.every;
  }
  return p;
};

// ---------------------------------------------------------------- answers

/** An answer keeps the notes and what was under them, so that it says as much after the generator has changed. */
export interface Answer {
  round: number; n: number; again?: number; kind: Kind; style: string; first: 'a' | 'b'; choice: Choice;
  a: { by: string; score: number; line: string[] }; b: { by: string; score: number; line: string[] };
  chords: number[][]; roots: (number | null)[];
}
export interface Saved { v: 1; seed: number; at: number; answers: Answer[] }

const kept = (t: Take) => ({ by: t.by, score: Math.round(t.score * 1000) / 1000, line: signature(t.hits).map((s, i) => `${s}:${t.hits[i]?.len ?? 1}`) });
export const answerOf = (round: number, q: Question, choice: Choice): Answer => ({
  round, n: q.n, ...(q.again !== undefined ? { again: q.again } : {}), kind: q.kind, style: q.style, first: q.first, choice, a: kept(q.a), b: kept(q.b),
  chords: q.ctx.chords ?? [], roots: q.ctx.bassRoots ?? [],
});

export interface Score { won: number; lost: number; same: number }
const none = (): Score => ({ won: 0, lost: 0, same: 0 });
const add = (s: Score, side: 'a' | 'b', choice: Choice) => { s[choice === 'same' ? 'same' : choice === side ? 'won' : 'lost']++; };

/** A smaller gap in the critic's scores is no opinion. */
const GAP = 0.03;
export interface Tally { critic: Score; shapes: Record<string, Score>; sources: Record<From, Score>; steady: { same: number; of: number }; /** how often A was chosen (won) and B (lost) */ letter: Score; /** the same for the one heard first and the one heard second */ order: Score }

export function tally(answers: Answer[]): Tally {
  const t: Tally = { critic: none(), shapes: Object.fromEntries(DOUBTED.map((s) => [s, none()])), sources: { made: none(), library: none(), walked: none() }, steady: { same: 0, of: 0 }, letter: none(), order: none() };
  for (const x of answers) {
    add(t.letter, 'a', x.choice);
    add(t.order, x.first, x.choice);
    if (x.again !== undefined) {
      // asked before: it says how steady the ear is and is not counted twice
      const first = answers.find((y) => y.round === x.round && y.n === x.again);
      if (!first) continue;
      const back = x.choice === 'same' ? 'same' : x.choice === 'a' ? 'b' : 'a';
      t.steady.of++;
      if (first.choice === back) t.steady.same++;
      continue;
    }
    const gap = x.a.score - x.b.score;
    if (Math.abs(gap) >= GAP) add(t.critic, gap > 0 ? 'a' : 'b', x.choice);
    for (const side of ['a', 'b'] as const) {
      if (x.kind === 'shape' && t.shapes[x[side].by]) add(t.shapes[x[side].by], side, x.choice);
      if (x.kind === 'source' && t.sources[x[side].by as From]) add(t.sources[x[side].by as From], side, x.choice);
    }
  }
  return t;
}

/** Can this many wins and losses be told from tossing a coin? The two-sided sign test at 5%; needs six answers at least. */
export function clear({ won, lost }: Pick<Score, 'won' | 'lost'>): boolean {
  const n = won + lost;
  let c = 1, sum = 0;
  for (let i = 0; i <= Math.min(won, lost); i++) {
    sum += c;
    c = (c * (n - i)) / (i + 1);
  }
  return n > 0 && (2 * sum) / 2 ** n < 0.05;
}

/** Do the answers lean to a letter or to a place in the order? Then they say little about the melodies. */
export const leans = (t: Tally): boolean => clear(t.letter) || clear(t.order);

// v1 always began with A, and its answers leaned to B: they are not counted with these
const KEY = 'groove.compare.v2';
/** rounds of answers that are kept: 20 */
const MAX = ROUND * 20;
type Box = Pick<Storage, 'getItem' | 'setItem'>;
const local = (): Box | undefined => { try { return globalThis.localStorage; } catch { return undefined; } };

const isAnswer = (x: Answer) => !!x && ['a', 'b', 'same'].includes(x.choice) && ['shape', 'critic', 'source'].includes(x.kind)
  && ['a', 'b'].includes(x.first) && Number.isFinite(x.a?.score) && Number.isFinite(x.b?.score) && Number.isInteger(x.n);
export function loadSaved(box = local()): Saved | null {
  try {
    const s = JSON.parse(box?.getItem(KEY) ?? 'null') as Saved | null;
    if (!s || s.v !== 1 || !Number.isInteger(s.seed) || !Number.isInteger(s.at) || s.at < 0 || s.at > ROUND || !Array.isArray(s.answers)) return null;
    return { ...s, answers: s.answers.filter(isAnswer) };
  } catch { return null; }
}
export function save(s: Saved, box = local()) {
  try { box?.setItem(KEY, JSON.stringify({ ...s, answers: s.answers.slice(-MAX) })); } catch { /* private or full: it lives as long as the page */ }
}
