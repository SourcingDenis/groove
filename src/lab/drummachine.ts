import type { Project } from '../model';
import { kitParts, type KitPart } from '../tracks';
import { mulberry32, newSeed, type GenHit } from './generate';
import type { DrumWrite } from './kit';

/**
 * A drum machine that writes its own patterns. One bar is the groove (A); three more are variations of it (other hats, another
 * kick, a break) and one is a fill, so they always belong together. A chain says which bar comes when. Every lane
 * has a roll of its own, so one drum can change while the others stay, and a lane set by hand is kept.
 * Pure and seeded: the same machine always gives the same beat, and turning Density only adds or takes away hits.
 */
export const LANES: KitPart[] = ['kick', 'snare', 'clap', 'closed', 'open', 'tom'];
export const LANE_LABEL: Record<KitPart, string> = { kick: 'Kick', snare: 'Snare', clap: 'Clap', closed: 'Closed hat', open: 'Open hat', tom: 'Tom' };
export type Bar = 'A' | 'B' | 'C' | 'D' | 'F';
export const BAR_IDS: Bar[] = ['A', 'B', 'C', 'D', 'F'];
export const BAR_LABEL: Record<Bar, string> = { A: 'Groove', B: 'Other hats', C: 'Other kick', D: 'Break', F: 'Drum fill' };
export type Beat = Record<KitPart, GenHit[]>;

/** How likely a hit is on each 16th: 9 always plays, 1–8 come with Density, a dot never. */
export interface DrumStyle { id: string; label: string; hint: string; lanes: Record<KitPart, string>; /** how late the snare and the clap are, in steps */ late?: number }
export const DRUM_MACHINE_STYLES: DrumStyle[] = [
  { id: 'techno', label: 'Techno', hint: 'A straight kick, an open hat on every off-beat, rumbling toms', lanes: {
    kick: '9...9...9..19.12', snare: '..1..2.1..2.12.3', clap: '....9.......9..1', closed: '6353635363536353', open: '..9...9...9...9.', tom: '...4..3...5..3.2' } },
  { id: 'house', label: 'House', hint: 'Claps on two and four, bouncy hats', lanes: {
    kick: '9...9..19...9.2.', snare: '.......2.1.....3', clap: '....9.......9...', closed: '5.625.625.625.64', open: '..9...9...9...9.', tom: '......2....1..3.' } },
  { id: 'jack', label: 'Jack', hint: 'Early Chicago: busy claps, rolling toms, loud snares', lanes: {
    kick: '9...9...9...9..3', snare: '..3.6..4..3.6.45', clap: '....9..3....9.4.', closed: '8484848484848484', open: '..7...9...7...9.', tom: '..4..5.3..5.4.63' } },
  { id: 'minimal', label: 'Minimal', hint: 'Few hits, each in its place', lanes: {
    kick: '9...9...9...9...', snare: '...2.....3....2.', clap: '............9...', closed: '..5...5.2.5...5.', open: '......3.......7.', tom: '.....3...4.....2' } },
  { id: 'garage', label: 'Garage', hint: '2-step: the kick skips a beat, the hats shuffle', late: 0.04, lanes: {
    kick: '9..2..3...9..2..', snare: '...2...4.3...2.3', clap: '....9.......9...', closed: '6.746.746.746.75', open: '......5.......6.', tom: '.......1..2....2' } },
  { id: 'electro', label: 'Electro', hint: 'A syncopated kick against running hats', lanes: {
    kick: '9..5..7...9.2.4.', snare: '....9.......9..2', clap: '....5.......5...', closed: '7575757575757575', open: '..4...5...4...6.', tom: '...2...3.....354' } },
  { id: 'breaks', label: 'Breaks', hint: 'A funk break: doubled kicks and ghost notes on the snare', late: 0.03, lanes: {
    kick: '9.7...3..39..2..', snare: '.2.29..5.5.29..4', clap: '....2.......2...', closed: '8.7.8.7.8.7.8.7.', open: '.......3..4...3.', tom: '...........2.243' } },
  { id: 'hiphop', label: 'Hip-hop', hint: 'Heavy and late, with pickups to the kick', late: 0.09, lanes: {
    kick: '9..2...59.4....3', snare: '....9..2.2..9..2', clap: '....4.......4...', closed: '8.7.8.748.7.8.73', open: '......2.......3.', tom: '.............2.2' } },
];

export interface Machine {
  style: string;
  /** 0..1 */
  density: number;
  /** 0..1: how far apart loud and quiet hits are */
  accent: number;
  /** 0..1: how often a hit is a flam or a roll */
  rolls: number;
  /** 0..1: how far the variations go from the groove */
  vary: number;
  seeds: Record<KitPart, number>;
  /** each lane's own density, 0..1; 0 leaves the drum out */
  amount: Record<KitPart, number>;
  /** lanes that are kept: locked, or set by hand */
  fixed: Partial<Beat>;
  /** lanes of the variations changed by hand */
  own: Partial<Record<Bar, Partial<Beat>>>;
  turns: Record<Bar, number>;
  chain: Bar[];
}

const each = <T>(f: (l: KitPart) => T) => Object.fromEntries(LANES.map((l) => [l, f(l)])) as Record<KitPart, T>;
export const CHAINS: Record<number, Bar[]> = { 1: ['A'], 2: ['A', 'B'], 4: ['A', 'B', 'A', 'F'], 8: ['A', 'B', 'A', 'C', 'A', 'B', 'D', 'F'] };

export function newMachine(style = 'techno', seed: () => number = newSeed): Machine {
  return {
    style, density: 0.5, accent: 0.5, rolls: 0.2, vary: 0.5,
    seeds: each(seed), amount: each(() => 0.5), fixed: {}, own: {},
    turns: { A: 0, B: seed(), C: seed(), D: seed(), F: seed() }, chain: [...CHAINS[4]],
  };
}

const styleOf = (id: string) => DRUM_MACHINE_STYLES.find((s) => s.id === id) ?? DRUM_MACHINE_STYLES[0];
const r2 = (x: number) => Math.round(x * 100) / 100;
const unit = (x: number) => Math.min(1, Math.max(0, x));
const weights = (s: string) => [...s].map((c) => (c === '.' ? 0 : +c));
const byStep = (a: GenHit, b: GenHit) => a.step - b.step;
const copy = (hits: GenHit[]) => hits.map((h) => ({ ...h }));

/** Loud and quiet, further apart or closer together. */
const level = (vel: number, accent: number) => r2(Math.min(1, Math.max(0.12, 0.68 + (vel - 0.68) * (0.3 + 1.4 * accent))));
/** how likely a chance hit of this drum rolls */
const ROLLS: Record<KitPart, number> = { kick: 0.1, snare: 0.5, clap: 0.4, closed: 0.45, open: 0, tom: 0.35 };

function roll(m: Machine, lane: KitPart, seed: number, w: number[]): GenHit[] {
  const st = styleOf(m.style);
  const amount = m.amount[lane];
  if (amount <= 0.02) return [];
  const density = unit(m.density * 2 * amount);
  const rng = mulberry32(seed);
  const late = lane === 'snare' || lane === 'clap' ? st.late : undefined;
  return w.flatMap((x, step) => {
    // every step draws the same numbers whether it plays or not: the knobs do not reshuffle the beat
    const [play, soft, rolls, kind] = [rng(), rng(), rng(), rng()];
    if (!x || (x < 9 && play >= (x / 9) * 2 * density)) return [];
    const main = x === 9 || (lane === 'closed' && step % 4 === 2);
    const vel = main ? 0.95 - soft * 0.06 : lane === 'snare' ? 0.25 + soft * 0.3 : 0.38 + soft * 0.32;
    const h: GenHit = { step, notes: [], vel: level(vel, m.accent), len: 1 };
    if (x < 9 && rolls < m.rolls * ROLLS[lane]) h.ratchet = lane === 'closed' && kind > 0.6 ? 3 : 2;
    if (late) h.nudge = late;
    return [h];
  });
}

/** The groove's lane: as it was fixed, else rolled. */
const lane = (m: Machine, l: KitPart): GenHit[] => copy(m.fixed[l] ?? roll(m, l, m.seeds[l], weights(styleOf(m.style).lanes[l])));

/** Some steps from another roll of the lane; at least one of them differs when the style has a place for it. */
function other(m: Machine, l: KitPart, base: GenHit[], seed: number, share: number, lift = 0): GenHit[] {
  const w = weights(styleOf(m.style).lanes[l]).map((x) => (x === 9 || !x ? x : Math.min(8, x + lift)));
  if (m.amount[l] <= 0.02) return base;
  const rng = mulberry32(seed);
  const alt = roll(m, l, seed + 1, w);
  const take = w.map(() => rng() < share);
  const out = [...base.filter((h) => !take[h.step] || w[h.step] === 9), ...alt.filter((h) => take[h.step] && w[h.step] !== 9)].sort(byStep);
  const same = out.map((h) => h.step).join() === base.map((h) => h.step).join();
  const free = w.flatMap((x, step) => (x && x < 9 ? [step] : []));
  if (!same || !free.length) return out;
  const step = free[Math.floor(rng() * free.length)];
  return out.some((h) => h.step === step) ? out.filter((h) => h.step !== step)
    : [...out, { step, notes: [], vel: level(0.55, m.accent), len: 1 }].sort(byStep);
}

/** The last beats run into the next bar: snares, toms and claps close up and get louder, the kick and the hats step back. */
function fill(m: Machine, beat: Beat, seed: number): Beat {
  const rng = mulberry32(seed);
  const from = m.vary < 0.34 ? 12 : m.vary < 0.8 ? 8 : 4;
  const out = each((l) => beat[l].filter((h) => h.step < from));
  const plan = Math.floor(rng() * 3); // snare roll, snare against toms, broken
  const n = 16 - from;
  out.kick.push(...beat.kick.filter((h) => h.step === from || (h.step > from && rng() < 0.3)));
  for (let i = 0; i < n; i++) {
    const step = from + i;
    const t = i / (n - 1);
    const play = plan === 0 ? rng() < 0.45 + t * 0.6 : plan === 1 ? i % 2 === 0 || rng() < 0.3 + t * 0.4 : [0, 3, 6, 7, 10].includes(i % 11) || t > 0.8;
    if (!play) continue;
    const h: GenHit = { step, notes: [], vel: level(0.45 + t * 0.5, m.accent), len: 1 };
    if (rng() < m.rolls * (0.3 + t)) h.ratchet = t > 0.7 && rng() < 0.4 ? 4 : 2;
    const tom = m.amount.tom > 0.02 && (plan === 1 ? Math.floor(i / 2) % 2 === 1 : plan === 2 && t > 0.5);
    const snare = m.amount.snare > 0.02 ? 'snare' : m.amount.clap > 0.02 ? 'clap' : 'tom';
    out[tom ? 'tom' : snare].push(h);
  }
  if (m.amount.open > 0.02) out.open.push({ step: 14, notes: [], vel: level(0.8, m.accent), len: 1 });
  return out;
}

/** One bar of the machine. */
export function beatOf(m: Machine, bar: Bar): Beat {
  const a = each((l) => lane(m, l));
  const seed = m.turns[bar];
  let b = a;
  if (bar === 'B') b = { ...a, closed: other(m, 'closed', a.closed, seed, 0.3 + 0.6 * m.vary), open: other(m, 'open', a.open, seed + 7, 0.2 + 0.6 * m.vary), tom: other(m, 'tom', a.tom, seed + 13, m.vary) };
  else if (bar === 'C') b = { ...a, kick: other(m, 'kick', a.kick, seed, 0.6 + 0.4 * m.vary, Math.round(1 + m.vary * 3)), snare: other(m, 'snare', a.snare, seed + 5, 0.3 + 0.6 * m.vary) };
  else if (bar === 'D') {
    // the floor goes away: the first kick stays unless the variations go far
    const rng = mulberry32(seed);
    b = { ...a, kick: m.vary < 0.7 ? a.kick.filter((h) => h.step === 0) : [], closed: a.closed.filter((h) => h.step % 4 === 2 || rng() > 0.3 + m.vary * 0.6), tom: other(m, 'tom', a.tom, seed + 3, 0.6, 3) };
  } else if (bar === 'F') b = fill(m, a, seed);
  const own = m.own[bar];
  return own ? { ...b, ...Object.fromEntries(Object.entries(own).map(([l, h]) => [l, copy(h!)])) } as Beat : b;
}

/** A tap on a step: off, loud, quiet, off again. The lane is by hand from then on. */
export function tapStep(m: Machine, bar: Bar, l: KitPart, step: number): Machine {
  const hits = beatOf(m, bar)[l];
  const had = hits.find((h) => h.step === step);
  const rest = hits.filter((h) => h.step !== step);
  const next = !had ? [...rest, { step, notes: [], vel: 0.95, len: 1 }] : had.vel > 0.6 ? [...rest, { ...had, vel: 0.4, ratchet: undefined }] : rest;
  return keep(m, bar, l, next.sort(byStep));
}
const keep = (m: Machine, bar: Bar, l: KitPart, hits: GenHit[]): Machine =>
  bar === 'A' ? { ...m, fixed: { ...m.fixed, [l]: hits } } : { ...m, own: { ...m.own, [bar]: { ...m.own[bar], [l]: hits } } };

const without = (m: Machine, l: KitPart) => ({
  own: Object.fromEntries(Object.entries(m.own).map(([b, o]) => [b, Object.fromEntries(Object.entries(o!).filter(([k]) => k !== l))])) as Machine['own'],
  fixed: Object.fromEntries(Object.entries(m.fixed).filter(([k]) => k !== l)) as Partial<Beat>,
});
/** A lane that is locked stays when everything is rolled; unlocked it goes back to its roll. */
export const lockLane = (m: Machine, l: KitPart): Machine => (m.fixed[l] ? { ...m, ...without(m, l) } : { ...m, fixed: { ...m.fixed, [l]: lane(m, l) } });
/** This drum again; what was set by hand in it goes. */
export const rollLane = (m: Machine, l: KitPart, seed = newSeed()): Machine => ({ ...m, ...without(m, l), seeds: { ...m.seeds, [l]: seed } });
/** Another take of one variation; the groove itself is rolled lane by lane. */
export const rollBar = (m: Machine, bar: Bar, seed: () => number = newSeed): Machine =>
  bar === 'A' ? rollAll(m, seed) : { ...m, own: { ...m.own, [bar]: undefined }, turns: { ...m.turns, [bar]: seed() } };
/** Everything that is not locked. */
export const rollAll = (m: Machine, seed: () => number = newSeed): Machine => ({
  ...m, own: {}, seeds: each((l) => (m.fixed[l] ? m.seeds[l] : seed())), turns: { A: 0, B: seed(), C: seed(), D: seed(), F: seed() },
});

/** Bars one after another as what they write on the project's kit; drums it lacks are left out, silent ones get no clip. */
export function writesOf(p: Pick<Project, 'tracks'>, m: Machine, chain: Bar[] = m.chain): DrumWrite[] {
  const kit = kitParts(p.tracks);
  const bars = Object.fromEntries([...new Set(chain)].map((b) => [b, beatOf(m, b)])) as Record<Bar, Beat>;
  return LANES.flatMap((l) => {
    if (kit[l] === undefined) return [];
    const hits = chain.flatMap((b, i) => bars[b][l].map((h) => ({ ...h, step: h.step + i * 16 })));
    return hits.length ? [{ track: kit[l]!, hits }] : [];
  }).sort((a, b) => a.track - b.track);
}
/** The lanes the project has a drum for. */
export const lanesOf = (p: Pick<Project, 'tracks'>): KitPart[] => { const kit = kitParts(p.tracks); return LANES.filter((l) => kit[l] !== undefined); };

/** Where each variation goes as a clip of its own: scenes from `from` on with room for all the drums; null when there are too few. */
export function scenesFor(p: Pick<Project, 'patterns'>, tracks: number[], from: number, count: number): number[] | null {
  const n = p.patterns.length;
  const free = Array.from({ length: n }, (_, k) => (from + k) % n).filter((s) => tracks.every((t) => !(p.patterns[s].has[t] && p.patterns[s].steps[t].some((x) => x.on))));
  return free.length >= count ? free.slice(0, count).sort((a, b) => a - b) : null;
}
