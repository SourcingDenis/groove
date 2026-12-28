import type { Key } from '../model';
import { transposeInScale } from '../notes';
import { FILL_BARS, fitMono, toward } from './corpus/phrase';
import type { GenHit } from './generate';
import { played } from './played';

/**
 * Ways a musician takes an idea further, each a small rule: it changes some of the notes and leaves the idea to be heard
 * in the rest. A technique says null where it has nothing to work on. Pure and seeded, so they are tested; which of
 * them made something worth keeping is for the critic to say (develop.ts).
 */
export type Voice = 'line' | 'bass' | 'chords' | 'kick' | 'snare' | 'hat';
export interface TechContext {
  key: Key;
  /** steps in the clip */
  total: number;
  rng: () => number;
  /** the pitch classes of the chord in each bar, where one is known */
  chords?: number[][] | null;
}
export interface Technique {
  id: string;
  /** English source of the text under a variation */
  label: string;
  for: Voice[];
  /** changes a detail, not the shape */
  small?: boolean;
  apply: (hits: GenHit[], c: TechContext) => GenHit[] | null;
}

const pick = <T>(rng: () => number, xs: T[]): T => xs[Math.floor(rng() * xs.length) % xs.length];
const r2 = (x: number) => Math.round(Math.min(1, Math.max(0.1, x)) * 100) / 100;
const pc = (n: number) => ((n % 12) + 12) % 12;
const endOf = (hits: GenHit[], i: number, total: number) => hits[i + 1]?.step ?? total;
const inRange = (n: number) => n >= 24 && n <= 100;
const up = (notes: number[], d: number, key: Key) => notes.map((n) => transposeInScale(n, d, key));
/** a new note beside an old one: its sound, without what belonged to that step alone */
const beside = (h: GenHit, step: number, notes: number[], len: number, vel: number): GenHit => ({ step, notes, len, vel: r2(vel) });
const chordAt = (c: TechContext, step: number) => c.chords?.[Math.floor(step / 16) % c.chords.length] ?? null;
/** the notes that carry a line, moved onto the chord they now sound over */
const settle = (h: GenHit, c: TechContext): GenHit => {
  const pcs = chordAt(c, h.step);
  return pcs?.length && h.notes.length === 1 && (h.step % 4 === 0 || h.len >= 3) ? { ...h, notes: [toward(h.notes[0], pcs)] } : h;
};
const within = (hits: GenHit[], a: number, b: number) => hits.filter((h) => h.step >= a && h.step < b);
const moved = (hits: GenHit[], by: number, d: number, c: TechContext) => hits.map((h) => settle({ ...h, step: h.step + by, notes: d ? up(h.notes, d, c.key) : [...h.notes] }, c));
/** Half the clip, when it is long enough to have halves. */
const halfOf = (total: number) => (total >= 16 && total % 2 === 0 ? total / 2 : 0);
/** Where the last bar begins (the last half of a one-bar clip). */
const lastBar = (total: number) => (total > 16 ? Math.floor((total - 1) / 16) * 16 : Math.floor(total / 2));
const LINES: Voice[] = ['line', 'bass'];

export const TECHNIQUES: Technique[] = [
  // ---------------------------------------------------------- the shape of a phrase
  {
    id: 'sentence', label: 'idea, idea again, on to an ending', for: LINES,
    apply(hits, c) {
      const q = c.total / 4;
      if (q < 8 || q % 4) return null;
      const idea = within(hits, 0, q);
      if (idea.length < 2) return null;
      const head = idea.filter((h) => h.step < q / 2);
      const d = pick(c.rng, [1, -1, 2]);
      return [...idea, ...moved(idea, q, d, c), ...moved(head, 2 * q, d, c), ...moved(head, 2.5 * q, d * 2, c), ...within(hits, 3 * q, c.total)];
    },
  },
  {
    id: 'fragment', label: 'the head of the idea, repeated', for: [...LINES, 'chords'],
    apply(hits, c) {
      const half = halfOf(c.total);
      const unit = half >= 16 ? 8 : 4;
      const head = within(hits, 0, unit);
      if (!half || head.length < 2) return null;
      const d = c.chords ? 0 : pick(c.rng, [0, 1, -1]);
      const from = c.total - unit * 2;
      return [...within(hits, 0, from), ...moved(head, from, 0, c), ...moved(head, from + unit, d, c)];
    },
  },
  {
    id: 'answer', label: 'a question and its answer', for: LINES,
    apply(hits, c) {
      const half = halfOf(c.total);
      const ask = within(hits, 0, half);
      if (!half || ask.length < 3) return null;
      const reply = moved(ask, half, 0, c);
      const last = reply[reply.length - 1];
      const home = chordAt(c, last.step) ?? [c.key.root];
      // the end turns the other way and rests at home
      const before = reply[reply.length - 2];
      reply[reply.length - 2] = { ...before, notes: up(before.notes, pick(c.rng, [1, -1]), c.key) };
      reply[reply.length - 1] = { ...last, notes: [toward(last.notes[0], home)], len: Math.max(last.len, 4) };
      return [...ask, ...reply];
    },
  },
  {
    id: 'sequence', label: 'the idea a step along', for: LINES,
    apply(hits, c) {
      const half = halfOf(c.total);
      const ask = within(hits, 0, half);
      if (!half || ask.length < 2) return null;
      return [...ask, ...moved(ask, half, pick(c.rng, [1, -1, 2, -2]), c)];
    },
  },
  {
    id: 'displace', label: 'the idea off its beat', for: LINES,
    apply(hits, c) {
      const half = halfOf(c.total);
      const ask = within(hits, 0, half);
      if (!half || ask.length < 2) return null;
      const by = pick(c.rng, [2, 2, 3]);
      return [...ask, ...ask.filter((h) => h.step + by < half).map((h) => ({ ...h, step: h.step + half + by }))];
    },
  },
  {
    id: 'hemiola', label: 'threes against the beat', for: [...LINES, 'chords'],
    apply(hits, c) {
      const from = lastBar(c.total);
      const own = within(hits, from, c.total);
      const src = own.length >= 2 ? own : within(hits, 0, 16);
      if (src.length < 2 || c.total - from < 8) return null;
      const steps = Array.from({ length: Math.ceil((c.total - from) / 3) }, (_, i) => from + i * 3).filter((s) => s < c.total - 1);
      return [...within(hits, 0, from), ...steps.map((s, i) => settle({ ...src[i % src.length], step: s, len: 2, vel: r2(src[i % src.length].vel * (i ? 0.9 : 1)) }, c))];
    },
  },
  {
    id: 'climax', label: 'a higher summit', for: ['line'],
    apply(hits, c) {
      const from = halfOf(c.total);
      const late = within(hits, from, c.total);
      if (late.length < 2) return null;
      const top = late.reduce((a, b) => (Math.max(...b.notes) > Math.max(...a.notes) ? b : a));
      const out = up(top.notes, pick(c.rng, [2, 3, 4]), c.key);
      if (!out.every(inRange)) return null;
      return hits.map((h) => (h === top ? { ...settle({ ...h, notes: out }, c), vel: r2(h.vel + 0.1) } : h));
    },
  },
  {
    id: 'register', label: 'the answer an octave away', for: ['line'],
    apply(hits, c) {
      const from = halfOf(c.total);
      const late = within(hits, from, c.total);
      if (!from || late.length < 2) return null;
      const by = Math.max(...late.flatMap((h) => h.notes)) + 12 <= 88 ? 12 : -12;
      return hits.map((h) => (h.step >= from ? { ...h, notes: h.notes.map((n) => n + by) } : h));
    },
  },
  {
    id: 'breath', label: 'room to breathe', for: [...LINES, 'chords'], small: true,
    apply(hits, c) {
      const from = c.total - (c.total >= 32 ? 6 : 4);
      const keep = hits.filter((h) => h.step < from);
      if (keep.length === hits.length || keep.length < 2) return null;
      return keep.map((h, i) => (i === keep.length - 1 ? { ...h, len: Math.max(h.len, 4) } : h));
    },
  },
  {
    id: 'echo', label: 'an echo in the gap', for: ['line'], small: true,
    apply(hits, c) {
      const gaps = hits.flatMap((h, i) => (i > 0 && endOf(hits, i, c.total) - h.step >= 6 ? [i] : []));
      if (!gaps.length) return null;
      const i = pick(c.rng, gaps);
      const a = hits[i - 1], b = hits[i];
      const at = b.step + 4;
      const next = endOf(hits, i, c.total) - b.step >= 7 ? 2 : 1;
      return [...hits.map((h) => (h === b ? { ...h, len: Math.min(h.len, 3) } : h)), beside(a, at, [...a.notes], 1, a.vel * 0.55), beside(b, at + next, [...b.notes], 1, b.vel * 0.45)];
    },
  },
  // ---------------------------------------------------------------- notes between notes
  {
    id: 'fill-leap', label: 'a leap filled in', for: LINES, small: true,
    apply(hits, c) {
      const at = hits.flatMap((h, i) => (hits[i + 1] && h.notes.length === 1 && Math.abs(hits[i + 1].notes[0] - h.notes[0]) >= 5 && hits[i + 1].step - h.step >= 3 ? [i] : []));
      if (!at.length) return null;
      const i = pick(c.rng, at);
      const a = hits[i], b = hits[i + 1];
      const dir = Math.sign(b.notes[0] - a.notes[0]);
      const two = b.step - a.step >= 4 && c.rng() < 0.5;
      return [...hits, beside(a, b.step - 1, up(b.notes, -dir, c.key), 1, a.vel * 0.75), ...(two ? [beside(a, b.step - 2, up(b.notes, -2 * dir, c.key), 1, a.vel * 0.7)] : [])];
    },
  },
  {
    id: 'passing', label: 'passing notes', for: LINES, small: true,
    apply(hits, c) {
      const at = hits.flatMap((h, i) => { const n = hits[i + 1]; const d = n ? Math.abs(n.notes[0] - h.notes[0]) : 0; return n && h.notes.length === 1 && (d === 3 || d === 4) && n.step - h.step >= 2 ? [i] : []; });
      if (!at.length) return null;
      const some = at.filter(() => c.rng() < 0.6);
      return [...hits, ...(some.length ? some : [at[0]]).map((i) => {
        const a = hits[i], b = hits[i + 1];
        return beside(a, a.step + Math.max(1, Math.floor((b.step - a.step) / 2)), up(a.notes, Math.sign(b.notes[0] - a.notes[0]), c.key), 1, a.vel * 0.78);
      })];
    },
  },
  {
    id: 'neighbour', label: 'a long note that turns', for: ['line'], small: true,
    apply(hits, c) {
      const at = hits.filter((h) => h.len >= 4 && h.notes.length === 1);
      if (!at.length) return null;
      const h = pick(c.rng, at);
      const on = h.len >= 6 ? 4 : 2;
      return [...hits, beside(h, h.step + on, up(h.notes, pick(c.rng, [1, -1]), c.key), 1, h.vel * 0.8), beside(h, h.step + on + 1, [...h.notes], h.len - on - 1, h.vel * 0.85)];
    },
  },
  {
    id: 'enclosure', label: 'a note circled before it lands', for: LINES, small: true,
    apply(hits, c) {
      const at = hits.flatMap((h, i) => (i > 0 && h.step % 4 === 0 && h.notes.length === 1 && h.step - hits[i - 1].step >= 3 ? [i] : []));
      if (!at.length) return null;
      const h = hits[pick(c.rng, at)];
      const first = pick(c.rng, [1, -1]);
      return [...hits, beside(h, h.step - 2, up(h.notes, first, c.key), 1, h.vel * 0.7), beside(h, h.step - 1, up(h.notes, -first, c.key), 1, h.vel * 0.75)];
    },
  },
  {
    id: 'suspend', label: 'a note held over, then resolved', for: ['line'], small: true,
    apply(hits, c) {
      const at = hits.flatMap((h, i) => (i > 0 && h.step % 4 === 0 && h.len >= 3 && h.notes.length === 1 ? [i] : []));
      if (!at.length) return null;
      const h = hits[pick(c.rng, at)];
      return [...hits.map((x) => (x === h ? { ...x, notes: up(x.notes, 1, c.key), len: 2 } : x)), beside(h, h.step + 2, [...h.notes], h.len - 2, h.vel * 0.85)];
    },
  },
  // -------------------------------------------------------------------------- bass
  {
    id: 'approach', label: 'steps that lead into the next bar', for: ['bass'], small: true,
    apply(hits, c) {
      const downs = hits.filter((h) => h.step % 16 === 0 && h.step > 0);
      if (!downs.length) return null;
      const dir = pick(c.rng, [1, -1]);
      const lead = downs.flatMap((h) => [beside(h, h.step - 2, up(h.notes, 2 * dir, c.key), 1, h.vel * 0.8), beside(h, h.step - 1, up(h.notes, dir, c.key), 1, h.vel * 0.85)]);
      const own = new Set(lead.map((h) => h.step));
      return [...hits.filter((h) => !own.has(h.step)), ...lead];
    },
  },
  {
    id: 'octaves', label: 'jumps of an octave', for: ['bass'], small: true,
    apply(hits, c) {
      const weak = hits.filter((h) => h.step % 8 !== 0 && h.notes[0] + 12 <= 55);
      if (!weak.length) return null;
      const some = new Set(weak.filter(() => c.rng() < 0.4));
      if (!some.size) some.add(pick(c.rng, weak));
      return hits.map((h) => (some.has(h) ? { ...h, notes: h.notes.map((n) => n + 12), len: 1 } : h));
    },
  },
  {
    id: 'pedal', label: 'one note held under it all', for: ['bass'],
    apply(hits, c) {
      const from = lastBar(c.total);
      const root = within(hits, 0, from)[0];
      const own = within(hits, from, c.total);
      if (!root || own.length < 2 || own.every((h) => h.notes[0] === own[0].notes[0])) return null;
      return hits.map((h) => (h.step >= from && h.step < c.total - 4 ? { ...h, notes: [...own[0].notes] } : h));
    },
  },
  {
    id: 'gap', label: 'silence before the one', for: ['bass', 'kick'], small: true,
    apply(hits, c) {
      const from = c.total >= 16 ? c.total - 3 : c.total;
      const keep = hits.filter((h) => h.step < from).map((h) => ({ ...h, len: Math.min(h.len, from - h.step) }));
      return keep.length === hits.length || !keep.length ? null : keep;
    },
  },
  // ------------------------------------------------------------------------- chords
  {
    id: 'push', label: 'chords ahead of the beat', for: ['chords'], small: true,
    apply(hits) {
      if (!hits.some((h) => h.step >= 8 && h.step % 8 === 0)) return null;
      return hits.map((h) => (h.step >= 8 && h.step % 8 === 0 ? { ...h, step: h.step - 2, len: h.len + 2 } : h));
    },
  },
  {
    id: 'stabs', label: 'held chords cut into stabs', for: ['chords'],
    apply(hits, c) {
      const cell = pick(c.rng, [[0, 3, 6], [0, 6, 10], [0, 3, 8, 11], [0, 7, 10]]);
      const long = hits.filter((h, i) => endOf(hits, i, c.total) - h.step >= 8);
      if (!long.length) return null;
      return hits.flatMap((h, i) => {
        const room = endOf(hits, i, c.total) - h.step;
        if (room < 8) return [h];
        return Array.from({ length: Math.ceil(room / 16) }, (_, b) => cell.map((s) => b * 16 + s)).flat().filter((s) => s < room)
          .map((s, k) => (k ? beside(h, h.step + s, [...h.notes], 2, h.vel * (s % 4 ? 0.75 : 0.88)) : { ...h, len: 2 }));
      });
    },
  },
  {
    id: 'invert', label: 'the same chord turned over', for: ['chords'], small: true,
    apply(hits, c) {
      const at = hits.filter((h) => h.notes.length >= 3 && h.len >= 6);
      if (!at.length) return null;
      const some = new Set(at.filter(() => c.rng() < 0.6));
      if (!some.size) some.add(at[0]);
      return hits.flatMap((h) => {
        if (!some.has(h)) return [h];
        const half = Math.floor(h.len / 4) * 2;
        const s = [...h.notes].sort((a, b) => a - b);
        const turned = s[0] + 12 <= 79 ? [...s.slice(1), s[0] + 12] : [s[s.length - 1] - 12, ...s.slice(0, -1)];
        return [{ ...h, len: half }, beside(h, h.step + half, turned.sort((a, b) => a - b), h.len - half, h.vel * 0.9)];
      });
    },
  },
  {
    id: 'sus', label: 'a fourth that falls to the third', for: ['chords'], small: true,
    apply(hits, c) {
      const third = (h: GenHit) => { const low = Math.min(...h.notes); return h.notes.findIndex((n) => [3, 4].includes(pc(n - low))); };
      const at = hits.filter((h) => h.notes.length >= 3 && h.len >= 6 && third(h) >= 0);
      if (!at.length) return null;
      const h = pick(c.rng, at);
      const i = third(h);
      const held = h.notes.map((n, k) => (k === i ? transposeInScale(n, 1, c.key) : n));
      return hits.flatMap((x) => (x === h ? [{ ...x, notes: [...new Set(held)].sort((a, b) => a - b), len: 4 }, beside(h, h.step + 4, [...h.notes], h.len - 4, h.vel * 0.88)] : [x]));
    },
  },
  {
    id: 'broken', label: 'a chord broken into notes', for: ['chords'],
    apply(hits, c) {
      const from = lastBar(c.total);
      const src = [...hits].reverse().find((h) => h.step <= from) ?? hits[0];
      const notes = [...src.notes].sort((a, b) => a - b);
      if (notes.length < 3) return null;
      const order = pick(c.rng, [[0, 1, 2, 1], [0, 2, 1, 2], [2, 1, 0, 1]]);
      const own = within(hits, from, c.total);
      const steps = Array.from({ length: Math.floor((c.total - from) / 2) }, (_, i) => from + i * 2);
      return [...within(hits, 0, from), ...steps.map((s, i) => { const ch = [...(own.filter((h) => h.step <= s).pop() ?? src).notes].sort((a, b) => a - b); return beside(src, s, [ch[order[i % 4] % ch.length]], 2, src.vel * (i % 4 ? 0.75 : 0.95)); })];
    },
  },
  // -------------------------------------------------------------------------- drums
  {
    id: 'ghosts', label: 'ghost notes', for: ['snare'], small: true,
    apply(hits, c) {
      const on = new Set(hits.map((h) => h.step));
      const free = Array.from({ length: c.total }, (_, i) => i).filter((s) => !on.has(s) && [7, 9, 15, 2, 10].includes(s % 16));
      if (!free.length || !hits.length) return null;
      const base = Math.max(...hits.map((h) => h.vel));
      const spots = pick(c.rng, [[7, 9], [7], [9, 15], [7, 10], [2, 7]]);
      const add = free.filter((s) => spots.includes(s % 16));
      return add.length ? [...hits, ...add.map((s) => beside(hits[0], s, [...hits[0].notes], 1, base * 0.35))] : null;
    },
  },
  {
    id: 'fill', label: 'a fill at the end', for: ['kick', 'snare', 'hat'],
    // which drum it is matters here, so applyTechnique hands it to fillFor
    apply: () => null,
  },
  {
    id: 'drop', label: 'the kick drops out', for: ['kick'],
    apply(hits, c) {
      const from = c.total - 8;
      const keep = hits.filter((h) => h.step < from);
      return c.total < 16 || keep.length === hits.length || !keep.length ? null : keep;
    },
  },
  {
    id: 'pickup', label: 'extra kicks that lead on', for: ['kick'], small: true,
    apply(hits, c) {
      const on = new Set(hits.map((h) => h.step));
      const spot = pick(c.rng, [[14], [10], [7], [6, 14], [3], [11, 14]]);
      const bars = Math.max(1, Math.floor(c.total / 16));
      const add = Array.from({ length: bars }, (_, b) => b).filter((b) => bars < 2 || b % 2 === 1).flatMap((b) => spot.map((s) => b * 16 + s)).filter((s) => s < c.total && !on.has(s));
      return add.length && hits.length ? [...hits, ...add.map((s) => beside(hits[0], s, [...hits[0].notes], 1, 0.68))] : null;
    },
  },
  {
    id: 'halftime', label: 'half-time', for: ['kick', 'snare'],
    apply(hits, c) {
      if (c.total < 16 || !hits.length) return null;
      const at = hits.filter((h) => h.step % 16 === 4);
      if (at.length) return [...hits.filter((h) => ![4, 12].includes(h.step % 16)), ...at.map((h) => ({ ...h, step: h.step + 4 }))];
      const keep = hits.filter((h) => h.step % 16 !== 4 && h.step % 16 !== 8 && h.step % 16 !== 12);
      return keep.length === hits.length || !keep.length ? null : keep;
    },
  },
  {
    id: 'turn', label: 'a turn in the last bar', for: ['kick', 'snare'], small: true,
    apply(hits, c) {
      const from = lastBar(c.total);
      const late = within(hits, from + 6, c.total);
      if (!late.length) return null;
      const h = pick(c.rng, late);
      const to = h.step + pick(c.rng, [-2, 2, -1, 3]);
      if (to < from || to >= c.total || hits.some((x) => x.step === to)) return null;
      return hits.map((x) => (x === h ? { ...x, step: to } : x));
    },
  },
  {
    id: 'swell', label: 'accents that move', for: ['hat'], small: true,
    apply(hits, c) {
      if (hits.length < 4) return null;
      const by = pick(c.rng, [3, 2, 4]);
      const at = pick(c.rng, [0, 2, 1]);
      return hits.map((h) => ({ ...h, vel: r2((h.step + at) % by === 0 ? 0.8 : 0.45) }));
    },
  },
  {
    id: 'rolls', label: 'a roll of hats', for: ['hat'], small: true,
    apply(hits, c) {
      const late = hits.filter((h) => h.step % 16 >= 10 && !h.ratchet);
      if (!late.length) return null;
      const some = new Set(late.filter((h) => Math.floor(h.step / 16) % 2 === 1 || c.total <= 16).filter(() => c.rng() < 0.4));
      if (!some.size) some.add(pick(c.rng, late));
      return hits.map((h) => (some.has(h) ? { ...h, ratchet: pick(c.rng, [2, 3]) } : h));
    },
  },
  {
    id: 'thin', label: 'fewer hats', for: ['hat'],
    apply(hits) {
      const keep = hits.filter((h) => h.step % 4 === 2);
      return keep.length < 2 || keep.length === hits.length ? null : keep;
    },
  },
  {
    id: 'double', label: 'twice the hats', for: ['hat'],
    apply(hits, c) {
      const on = new Set(hits.map((h) => h.step));
      const add = hits.map((h) => ({ ...beside(h, h.step + 1, [...h.notes], 1, h.vel * 0.5) })).filter((h) => h.step < c.total && !on.has(h.step));
      return add.length ? [...hits, ...add] : null;
    },
  },
];

/** The last bar played as one of the library's fills; null where that fill leaves this drum alone. */
export function fillFor(voice: 'kick' | 'snare' | 'hat', hits: GenHit[], c: TechContext, id = pick(c.rng, FILL_BARS).id): GenHit[] | null {
  if (c.total < 16 || c.total % 16 || !hits.length) return null;
  const bar = FILL_BARS.find((f) => f.id === id)?.drums[voice];
  if (!bar) return null;
  const from = c.total - 16;
  const loud = Math.max(...hits.map((h) => h.vel));
  return [...within(hits, 0, from), ...played(voice, bar).map((h) => ({ ...h, step: h.step + from, notes: [...hits[0].notes], vel: r2(h.vel * loud) }))];
}

export const techniquesFor = (v: Voice, small = false): Technique[] => TECHNIQUES.filter((t) => t.for.includes(v) && (!small || t.small));

/** One technique on a part: null when it has nothing to do there, or would leave the clip's range. */
export function applyTechnique(t: Technique, voice: Voice, hits: GenHit[], c: TechContext): GenHit[] | null {
  const src = [...hits].sort((a, b) => a.step - b.step);
  if (!src.length) return null;
  const out = t.id === 'fill' ? fillFor(voice as 'kick', src, c) : t.apply(src, c);
  if (!out?.length) return null;
  const done = fitMono(out.map((h) => ({ ...h, notes: [...h.notes] })), c.total);
  return done.length && done.every((h) => h.notes.every((n) => n >= 0 && n <= 127)) ? done : null;
}
export const FILL_IDS = FILL_BARS.map((f) => f.id);
