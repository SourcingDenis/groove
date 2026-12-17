import type { Key } from '../model';
import { fitLengths, moodScale, mulberry32, type GenHit, type PartKind } from './generate';

/**
 * Variations of a generated line: the same idea nudged a little (similar), with more notes in it (complicate)
 * or with the weaker notes taken out (simplify). Pure and seeded, and every note it makes comes from the pitch
 * classes the line already uses or the mood's own scale, so a variation never leaves the palette or the range.
 *
 * Lines are treated by kind: melody and bass move by scale steps and gain or lose passing notes; chords change
 * voicing and gain or lose re-strikes; drums move ghost notes, add or drop syncopated hits and hat 16ths.
 */
export type VaryKind = 'similar' | 'complicate' | 'simplify';

export interface VaryOptions {
  key: Key;
  mood: string;
  bars: number;
  seed: number;
  /** MIDI range the notes must stay in (melodic kinds) */
  range: [number, number];
  /** drums only: which drum this line is */
  role?: 'kick' | 'snare' | 'hat';
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const r2 = (x: number) => Math.round(x * 100) / 100;
const copy = (h: GenHit): GenHit => ({ ...h, notes: [...h.notes], every: h.every ? [...h.every] : undefined });

export function varyPart(kind: PartKind, hits: GenHit[], how: VaryKind, o: VaryOptions): GenHit[] {
  if (!hits.length) return hits;
  const rng = mulberry32((o.seed ^ 0x7a31c5e3) >>> 0);
  const total = o.bars * 16;
  const list = hits.map(copy).sort((a, b) => a.step - b.step);
  const out = kind === 'drums' ? drums(list, how, o, rng, total) : kind === 'chords' ? chords(list, how, o, rng, total) : line(list, how, o, rng, total);
  for (const h of out) { if (h.nudge === undefined) delete h.nudge; if (!h.prob) delete h.prob; if (!h.every) delete h.every; }
  return out;
}

type Rng = () => number;
const pickOf = <T,>(rng: Rng, xs: T[]): T => xs[Math.floor(rng() * xs.length) % xs.length];

// ----------------------------------------------------------- melody and bass

function line(list: GenHit[], how: VaryKind, o: VaryOptions, rng: Rng, total: number): GenHit[] {
  const pcs = new Set([...moodScale(o.mood, o.key), ...list.flatMap((h) => h.notes.map((n) => ((n % 12) + 12) % 12))]);
  const pool: number[] = [];
  for (let n = o.range[0]; n <= o.range[1]; n++) if (pcs.has(((n % 12) + 12) % 12)) pool.push(n);
  if (!pool.length) return list;
  const near = (n: number) => pool.reduce((b, x) => (Math.abs(x - n) < Math.abs(b - n) ? x : b), pool[0]);
  const move = (n: number, deg: number) => pool[clamp(pool.indexOf(near(n)) + deg, 0, pool.length - 1)];
  const last = list.length - 1;

  if (how === 'similar') {
    list.forEach((h, i) => {
      if (i === 0 || i === last || h.step % 16 === 0 || rng() > 0.3) return;
      const r = rng();
      const prev = list[i - 1], next = list[i + 1];
      if (r < 0.6) {
        h.notes = h.notes.map((n) => move(n, rng() < 0.5 ? 1 : -1));
      } else if (r < 0.8) {
        // slide the onset by a step, only inside a phrase (not across a long rest) and between its neighbours
        const to = h.step + (rng() < 0.5 ? 1 : -1);
        if (h.step - prev.step <= 7 && to > prev.step && to < next.step) h.step = to;
      } else if (h.len > 1) h.len = Math.max(1, h.len - 1);
      else h.vel = r2(clamp(h.vel + (rng() < 0.5 ? 0.12 : -0.12), 0.1, 1));
    });
    return fitLengths(list, total);
  }

  if (how === 'complicate') {
    const added: GenHit[] = [];
    list.forEach((h, i) => {
      const next = list[i + 1];
      // a long note splits: the second half is a neighbour of the first
      if (h.len >= 4 && rng() < 0.45) {
        const at = h.step + Math.floor(h.len / 2);
        if (!list.some((x) => x.step === at)) {
          added.push({ ...copy(h), step: at, notes: h.notes.map((n) => move(n, rng() < 0.5 ? 1 : -1)), vel: r2(clamp(h.vel * 0.8, 0.1, 1)), len: h.len - Math.floor(h.len / 2), slide: undefined, accent: undefined, prob: undefined, every: undefined });
          h.len = Math.floor(h.len / 2);
        }
      }
      // a gap of 3–7 steps gets an approach note into the next one
      if (next && next.step - (h.step + h.len) >= 2 && next.step - h.step <= 7 && rng() < 0.55) {
        const at = next.step - 1;
        if (!list.some((x) => x.step === at) && !added.some((x) => x.step === at)) {
          const from = move(next.notes[0], next.notes[0] >= h.notes[0] ? -1 : 1);
          added.push({ step: at, notes: [from], vel: r2(clamp(next.vel * 0.7, 0.1, 1)), len: 1, nudge: next.nudge });
        }
      }
    });
    return fitLengths([...list, ...added], total);
  }

  // simplify: the weak notes go (short, off the beat, soft), the previous note takes over their time
  const weak = list.map((h, i) => ({ h, i })).filter(({ h, i }) => i !== 0 && i !== last && h.step % 4 !== 0 && h.len <= 2);
  const drop = new Set<GenHit>();
  for (const { h } of weak) if (rng() < 0.2 + 0.5 * (1 - h.vel)) drop.add(h);
  if (!drop.size && weak.length) drop.add(weak.sort((a, b) => a.h.vel - b.h.vel)[0].h);
  const kept: GenHit[] = [];
  for (const h of list) {
    if (drop.has(h)) {
      const prev = kept[kept.length - 1];
      if (prev && prev.step + prev.len >= h.step) prev.len += h.len;
      continue;
    }
    // also less doubt: some uncertain notes become sure
    if ((h.prob || h.every) && rng() < 0.6) { delete h.prob; delete h.every; }
    kept.push(h);
  }
  return fitLengths(kept, total);
}

// -------------------------------------------------------------------- chords

function chords(list: GenHit[], how: VaryKind, o: VaryOptions, rng: Rng, total: number): GenHit[] {
  if (how === 'similar') {
    // a new voicing: the lowest note up an octave, or the highest down one, where it fits
    for (const h of list) {
      if (h.notes.length < 3 || rng() > 0.45) continue;
      const ns = [...h.notes].sort((a, b) => a - b);
      const up = [...ns.slice(1), ns[0] + 12], down = [ns[ns.length - 1] - 12, ...ns.slice(0, -1)];
      const pick = rng() < 0.5 ? up : down;
      const alt = pick === up ? down : up;
      const ok = (v: number[]) => v.every((n) => n >= o.range[0] && n <= o.range[1]);
      h.notes = ok(pick) ? pick : ok(alt) ? alt : h.notes;
    }
    return fitLengths(list, total);
  }
  if (how === 'complicate') {
    const added: GenHit[] = [];
    for (let bar = 0; bar < o.bars; bar++) {
      if (rng() > 0.6) continue;
      const at = bar * 16 + pickOf(rng, [6, 7, 10, 14]);
      if (list.some((x) => x.step === at)) continue;
      const src = [...list].reverse().find((x) => x.step < at);
      if (src) added.push({ step: at, notes: [...src.notes], vel: r2(clamp(src.vel * 0.7, 0.1, 1)), len: 2, nudge: src.nudge });
    }
    return fitLengths([...list, ...added], total);
  }
  // simplify: keep the downbeats and every change of chord, drop the re-strikes between; the chord before rings through
  const kept: GenHit[] = [];
  list.forEach((h, i) => {
    if (i === 0 || h.step % 16 === 0 || h.notes.join() !== list[i - 1].notes.join() || rng() > 0.7) { kept.push(h); return; }
    const prev = kept[kept.length - 1];
    if (prev && prev.step + prev.len >= h.step) prev.len += h.len;
  });
  return fitLengths(kept, total);
}

// --------------------------------------------------------------------- drums

function drums(list: GenHit[], how: VaryKind, o: VaryOptions, rng: Rng, total: number): GenHit[] {
  const role = o.role ?? 'hat';
  const essential = (h: GenHit) => (role === 'kick' && h.step % 16 === 0) || (role === 'snare' && h.vel >= 0.6 && h.step % 8 === 4) || (role === 'hat' && h.step % 4 === 0);
  const taken = (at: number, extra: GenHit[] = []) => list.some((x) => x.step === at) || extra.some((x) => x.step === at);

  if (how === 'similar') {
    const loose = list.filter((h) => !essential(h));
    const n = Math.max(1, Math.round(loose.length * 0.25));
    for (let k = 0; k < n && loose.length; k++) {
      const h = loose.splice(Math.floor(rng() * loose.length), 1)[0];
      const to = h.step + pickOf(rng, [-2, -1, 1, 2]);
      if (to >= 0 && to < total && !taken(to)) h.step = to;
      else h.vel = r2(clamp(h.vel + (rng() < 0.5 ? 0.1 : -0.1), 0.1, 1));
    }
    return fitLengths(list, total);
  }

  if (how === 'complicate') {
    const added: GenHit[] = [];
    for (let bar = 0; bar < o.bars; bar++) {
      const cand = role === 'kick' ? [3, 6, 7, 10, 11, 14, 15] : role === 'snare' ? [3, 7, 9, 10, 15] : Array.from({ length: 16 }, (_, s) => s).filter((s) => s % 4 !== 0);
      const p = role === 'hat' ? 0.4 : role === 'kick' ? 0.2 : 0.3;
      for (const s of cand) {
        const at = bar * 16 + s;
        if (taken(at, added) || rng() > p) continue;
        const h: GenHit = { step: at, notes: [], len: 1, vel: r2(role === 'kick' ? 0.7 : role === 'snare' ? 0.28 : s % 2 ? 0.3 : 0.45) };
        if (role !== 'kick' && rng() < 0.5) h.prob = r2(0.55 + rng() * 0.25);
        if (role === 'hat' && s % 2 && rng() < 0.15) h.ratchet = 2;
        added.push(h);
      }
    }
    return fitLengths([...list, ...added], total);
  }

  // simplify: the groove's backbone stays, the decoration goes
  const kept = list.filter((h) => essential(h) || rng() > (role === 'hat' && h.step % 2 ? 0.75 : 0.6));
  kept.forEach((h) => { delete h.ratchet; if (h.prob && rng() < 0.5) delete h.prob; });
  return fitLengths(kept.length ? kept : [list[0]], total);
}
