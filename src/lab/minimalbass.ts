/**
 * Bass figures of minimal house and tech house: two to four pitches, and the rhythm is the hook. A figure is a phrase
 * of two bars that comes back, written in degrees of the key over the root of each bar, so the same phrase follows the
 * chords. Pure: the generator (`generateBass`) turns the degrees into notes.
 */
export type Figure = 'roll' | 'stab' | 'acid' | 'hypno' | 'pluck';
export const FIGURES: Figure[] = ['roll', 'stab', 'acid', 'hypno', 'pluck'];

/** `at`: the step in the phrase (0..31); `deg`: degrees of the key above the root, or the octave. */
export interface FigureNote { at: number; deg: number | 'oct'; len: number; strong?: boolean; slide?: boolean }

type Rng = () => number;
const pick = <T>(rng: Rng, xs: T[]): T => xs[Math.floor(rng() * xs.length) % xs.length];
const note = (at: number, deg: number | 'oct', len = 1, strong = false): FigureNote => ({ at, deg, len, strong });

/** Runs of sixteenths on one note each, a hole after them: the line rolls, then breathes. */
function roll(rng: Rng): FigureNote[] {
  const high = pick(rng, [1, 2]);
  const degs = pick(rng, [[high, 1, 0], [0, high, 0], [high, 0, 1], [0, 0, high]]);
  // [start, length] of the three runs: home on the one, a short step, and the run that lands
  const bar = pick(rng, [
    [[0, 4], [6, 2], [8, 4]], [[0, 3], [6, 2], [8, 3]], [[0, 4], [7, 2], [10, 3]], [[0, 3], [5, 3], [10, 2]], [[0, 2], [3, 3], [8, 4]],
  ]);
  const run = (from: number, len: number, deg: number) => Array.from({ length: len }, (_, i) => note(from + i, deg, 1, i === 0));
  const one = bar.flatMap(([at, len], i) => run(at, len, degs[i]));
  // the second bar says the same and turns its tail
  const tail = pick(rng, [[14, 2, 1], [12, 3, 2], [13, 2, 0]]);
  const two = [...one.filter((x) => x.at < tail[0]), ...run(tail[0], tail[1], tail[2])];
  return [...one, ...two.map((x) => ({ ...x, at: x.at + 16 }))];
}

/** A low note as the pulse and short stabs answering it from above, climbing in the second bar. */
function stab(rng: Rng): FigureNote[] {
  const low = pick(rng, [[0, 4, 7, 11], [0, 3, 8, 11], [0, 4, 10, 12], [0, 6, 8, 11]]);
  const mid = pick(rng, [4, 5]), high = pick(rng, [6, 'oct'] as const);
  return [0, 16].flatMap((bar) => {
    const free = [2, 5, 6, 9, 10, 13, 14, 15].filter((s) => !low.includes(s));
    const answers: number[] = [];
    while (answers.length < 3 && free.length) answers.push(...free.splice(Math.floor(rng() * free.length), 1));
    answers.sort((a, b) => a - b);
    return [
      ...low.map((s) => note(bar + s, 0, 1, s === 0)),
      ...answers.map((s, i) => note(bar + s, bar && i === answers.length - 1 ? high : mid)),
    ].sort((a, b) => a.at - b.at);
  });
}

/** Three on home (3+3+2), a lift in eighths, then a sparse answer in between. */
function acid(rng: Rng): FigureNote[] {
  const lift = pick(rng, [2, 3, 4]), between = pick(rng, [1, 1, lift - 1]);
  const home = pick(rng, [[0, 3, 6], [0, 2, 5], [0, 3, 5]]);
  const up = pick(rng, [[8, 10, 12, 14], [8, 10, 13], [9, 11, 12, 14]]);
  const answer = pick(rng, [[0, 4, 7, 10, 12], [0, 3, 7, 8, 11], [0, 4, 6, 10]]);
  const one = [...home.map((s) => note(s, 0, 1, s === 0)), ...up.map((s) => note(s, lift, 1, s === up[0]))];
  const two = answer.map((s, i) => note(16 + s, i === answer.length - 1 && rng() < 0.4 ? 'oct' : between, 1, s === 0));
  // one glide into a change of note
  const out = [...one, ...two];
  const into = out.findIndex((x, i) => i > 0 && x.deg !== out[i - 1].deg && x.at - out[i - 1].at <= 2);
  if (into > 0) out[into - 1] = { ...out[into - 1], slide: true, len: out[into].at - out[into - 1].at };
  return out;
}

/** A note every three sixteenths, against the four of the kick; the pitch creeps up in blocks and starts over. */
function hypno(rng: Rng): FigureNote[] {
  const degs = pick(rng, [[0, 1, 2], [0, 2, 3], [0, 0, 1], [3, 4, 5], [0, -1, 1]]);
  const len = pick(rng, [1, 2, 2]);
  const ats = Array.from({ length: 11 }, (_, i) => i * 3);
  // two notes, two notes, then the top one stays
  return ats.map((at, i) => note(at, degs[i < 3 ? 0 : i < 5 ? 1 : 2], Math.min(len, 32 - at), i % 4 === 0));
}

/** Few short plucks: home again and again, now and then a leap above it, and a lot of air. */
function pluck(rng: Rng): FigureNote[] {
  const a = pick(rng, [2, 3]), b = pick(rng, [1, 4]);
  const one = pick(rng, [[0, 3, 6, 8, 11], [0, 2, 6, 10, 14], [0, 3, 8, 11, 14], [0, 2, 7, 10, 12]]);
  // which of the five leave home
  const colour = pick(rng, [[0, 0, a, b, 0], [0, 0, 0, a, b], [0, b, 0, a, 0]]);
  const two = pick(rng, [[0, 6, 10], [0, 3, 10, 12], [0, 6, 8, 14]]);
  return [
    ...one.map((s, i) => note(s, colour[i], 1, s === 0)),
    ...two.map((s, i) => note(16 + s, i === 1 ? pick(rng, [a, 'oct'] as const) : 0, 1, s === 0)),
  ];
}

const MAKE: Record<Figure, (rng: Rng) => FigureNote[]> = { roll, stab, acid, hypno, pluck };
export const figureOf = (figure: Figure, rng: Rng): FigureNote[] => MAKE[figure](rng);
