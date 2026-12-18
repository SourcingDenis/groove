import type { Key, Step } from '../model';
import { mulberry32, type GenHit } from './generate';
import { foldInto, RANGE } from './phrase';

/**
 * Acid lines, and a critic that picks the ones worth keeping.
 *
 * Generating a line costs nothing, so the generator here is deliberately plain: a handful of notes (tonic, an
 * octave, two or three colours, sometimes a flat second), placed on the 16-step grid against the kick, with
 * accent, slide and a cutoff/decay lock on every step. The value is in `rankAcid`: it makes hundreds of lines,
 * measures each one (`acidFeatures`), scores it for a context (`scoreAcid`: tempo, kit, place in the set) and
 * adjusts that score to the user's own taste (`Taste`, learned from what they kept and what they skipped).
 *
 * Everything is pure and seeded; only `loadTaste` and `saveTaste` touch storage.
 */

// ------------------------------------------------------------------ types

export type AcidMode = 'minor' | 'phrygian' | 'dorian';
export type AcidLoop = 16 | 3 | 5 | 7;
/** Where in a set the line will sit. */
export type Position = 'intro' | 'build' | 'peak' | 'break';
export const POSITIONS: Position[] = ['intro', 'build', 'peak', 'break'];

export interface AcidOptions {
  key: Key;
  seed: number;
  /** length of a 16-step line in bars; a polymetric loop (3, 5, 7) is always one cycle */
  bars: number;
  loop: AcidLoop | 'auto';
  /** 0..1 */
  density: number;
  /** MIDI range of the line; default: the bass range */
  range?: [number, number];
  /** steps of the kick in the bar (the line plays against them); default four on the floor */
  kickSteps?: number[];
  mode?: AcidMode | 'auto';
  /** write a cutoff and decay lock on every step (default true) */
  modulate?: boolean;
}

export interface AcidLine {
  hits: GenHit[];
  /** steps before the line starts again: 16 × bars, or the polymetric cycle (3, 5, 7) */
  total: number;
  loop: AcidLoop;
  bars: number;
  mode: AcidMode;
  /** the tonic the line is built on (MIDI) */
  root: number;
  /** the swing that suits it, in the units of the project's swing control */
  swing: number;
  /** the same swing as a ratio of the beat's first half: 0.54–0.58 */
  swingPct: number;
  seed: number;
}

/** What the line has to live with. Every field is optional: no context scores the line on its own. */
export interface AcidContext {
  bpm?: number;
  position?: Position;
  /** steps of the kick in the bar */
  kickSteps?: number[];
  /** how busy the hats are, 0..1 (onsets per step in the first bar) */
  hatDensity?: number;
  /** another low line that plays with this one (the bass, when the line is a lead) */
  bass?: GenHit[];
  /** a vocal or a stab will need the middle of the spectrum */
  vocal?: boolean;
}

// ----------------------------------------------------------------- helpers

type Rng = () => number;
const pick = <T>(rng: Rng, items: T[]): T => items[Math.floor(rng() * items.length) % items.length];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const pc = (n: number) => ((n % 12) + 12) % 12;
const r2 = (x: number) => Math.round(x * 100) / 100;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const stdev = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

function weighted<T>(rng: Rng, items: { v: T; w: number }[]): T {
  let r = rng() * items.reduce((a, b) => a + b.w, 0);
  for (const it of items) if ((r -= it.w) < 0) return it.v;
  return items[items.length - 1].v;
}

const modeOf = (key: Key): AcidMode => (key.scale === 'phrygian' ? 'phrygian' : key.scale === 'dorian' ? 'dorian' : 'minor');

/** Intervals above the tonic a line may colour itself with, and how willingly. The tonic and its octave come separately. */
const DEGREES: Record<AcidMode, { v: number; w: number }[]> = {
  minor: [{ v: 3, w: 1.4 }, { v: 5, w: 1.2 }, { v: 7, w: 1.6 }, { v: 10, w: 1.3 }],
  phrygian: [{ v: 1, w: 2.2 }, { v: 3, w: 1.2 }, { v: 5, w: 1.2 }, { v: 7, w: 1.4 }, { v: 10, w: 1.2 }],
  dorian: [{ v: 3, w: 1.3 }, { v: 5, w: 1.2 }, { v: 7, w: 1.5 }, { v: 9, w: 0.8 }, { v: 10, w: 1.2 }],
};

const KICK_DEFAULT = [0, 4, 8, 12];
const cleanKick = (k?: number[]) => (k?.length ? [...new Set(k.map((s) => ((s % 16) + 16) % 16))].sort((a, b) => a - b) : KICK_DEFAULT);

/**
 * A mono line: a note never runs into the next, a slide needs its predecessor to end exactly where it starts
 * (the engine holds the previous note into a step marked slide) and a different pitch to glide to.
 */
export function tidyLine(hits: GenHit[], total: number): GenHit[] {
  const byStep = new Map<number, GenHit>();
  for (const h of hits) if (h.step >= 0 && h.step < total) byStep.set(h.step, { ...h, notes: [...h.notes] });
  const out = [...byStep.values()].sort((a, b) => a.step - b.step);
  out.forEach((h, i) => {
    const next = out[i + 1]?.step ?? total;
    h.len = Math.max(1, Math.min(Math.round(h.len), next - h.step));
    const prev = out[i - 1];
    if (h.slide && !(prev && prev.step + prev.len === h.step && prev.notes[0] !== h.notes[0])) delete h.slide;
    if (!h.slide) delete h.slide;
    if (!h.accent) delete h.accent;
  });
  // a slide holds the note before it to the end of its step
  out.forEach((h, i) => { if (out[i + 1]?.slide) h.len = out[i + 1].step - h.step; });
  return out;
}

// --------------------------------------------------------------- generator

/**
 * One acid line. Seeded: the same options always give the same notes.
 * No cadence on purpose: the last notes never lead into the tonic from the fifth, the seventh or the flat second.
 */
export function generateAcid(o: AcidOptions): AcidLine {
  const rng = mulberry32(o.seed ^ 0xac1d);
  const range = o.range ?? RANGE.bass;
  const mode: AcidMode = o.mode && o.mode !== 'auto' ? o.mode : rng() < 0.75 ? modeOf(o.key) : pick(rng, ['minor', 'phrygian', 'dorian'] as AcidMode[]);
  const loop: AcidLoop = o.loop === 'auto' ? weighted(rng, [{ v: 16 as AcidLoop, w: 6 }, { v: 5 as AcidLoop, w: 1.5 }, { v: 7 as AcidLoop, w: 1.5 }, { v: 3 as AcidLoop, w: 1 }]) : o.loop;
  const bars = loop === 16 ? clamp(Math.round(o.bars) || 1, 1, 4) : 1;
  const total = loop === 16 ? bars * 16 : loop;
  const cycle = loop === 16 ? 16 : loop;
  const density = clamp(o.density, 0, 1);
  const kick = new Set(cleanKick(o.kickSteps));

  // ---- the few notes the line lives on
  const root = foldInto(o.key.root + 36, range[0], range[0] + 11);
  const octave = root + 12 <= range[1] ? root + 12 : root;
  const pool = [...DEGREES[mode]];
  const colours: number[] = [];
  const nColours = 1 + Math.floor(rng() * 3);
  while (colours.length < nColours && pool.length) {
    const c = weighted(rng, pool.map((p) => ({ v: p, w: p.w })));
    pool.splice(pool.indexOf(c), 1);
    colours.push(c.v);
  }
  // the flat second is the tension: certain in phrygian, now and then elsewhere
  if (!colours.includes(1) && rng() < (mode === 'phrygian' ? 0.7 : 0.25)) colours.push(1);
  const notes: { v: number; w: number }[] = [
    { v: root, w: 5 },
    { v: octave, w: octave === root ? 0 : 1.2 + rng() * 1.6 },
    ...colours.map((iv) => ({ v: root + iv, w: iv === 1 ? (mode === 'phrygian' ? 2.4 : 0.9) : 1.4 })),
  ].filter((n) => n.w > 0 && n.v <= range[1]);

  // ---- where it plays: against the kick, a little away from it
  const n = clamp(Math.round(cycle * (0.28 + 0.5 * density)), 2, cycle);
  const wStep = (s: number) => {
    const ph = s % 16;
    if (s === 0) return 1.1;
    let w = ph % 4 === 0 ? 0.5 : ph % 4 === 2 ? 0.9 : 0.55;
    if (kick.has(ph)) w *= 0.45;
    if (kick.has((ph + 1) % 16)) w *= 1.35; // a hit just before the kick pushes into it
    return w;
  };
  const free = Array.from({ length: cycle }, (_, s) => s);
  const onsets: number[] = [];
  while (onsets.length < n && free.length) {
    const s = weighted(rng, free.map((v) => ({ v, w: wStep(v) })));
    free.splice(free.indexOf(s), 1);
    onsets.push(s);
  }
  onsets.sort((a, b) => a - b);

  // ---- pitch, accent, length, slide
  const modulate = o.modulate !== false;
  const cutoff0 = 0.35 + rng() * 0.25;
  let walk = 0;
  const cyc: GenHit[] = [];
  onsets.forEach((s, i) => {
    const gap = (onsets[i + 1] ?? cycle) - s;
    const off = s % 4 !== 0;
    const note = i === 0 && s === 0 && rng() < 0.7 ? root : rng() < 0.4 ? root : weighted(rng, notes.map((x) => ({ v: x.v, w: x.w })));
    const accent = rng() < 0.2 + (off ? 0.14 : 0);
    const len = gap === 1 ? 1 : weighted(rng, [{ v: 1, w: 3 }, { v: 2, w: 1.6 }, { v: Math.min(3, gap), w: 0.8 }, { v: gap, w: 1.1 }]);
    const h: GenHit = { step: s, notes: [note], vel: 0, len: Math.min(len, gap), ...(accent ? { accent: true } : {}) };
    h.vel = r2(clamp(accent ? 0.92 + rng() * 0.08 : (s % 4 === 0 ? 0.7 : 0.6) + (rng() - 0.5) * 0.2, 0.3, 1));
    cyc.push(h);
  });
  // slides: into a note that follows on directly and sits at another pitch
  cyc.forEach((h, i) => {
    const prev = cyc[i - 1];
    if (prev && prev.step + prev.len === h.step && prev.notes[0] !== h.notes[0] && rng() < 0.3) h.slide = true;
    else if (prev && prev.step + prev.len < h.step && prev.notes[0] !== h.notes[0] && h.step - prev.step <= 2 && rng() < 0.18) {
      prev.len = h.step - prev.step;
      h.slide = true;
    }
  });
  // ---- no cadence: the last note must not come home from the fifth, the seventh or the flat second
  const last = cyc[cyc.length - 1];
  const before = cyc[cyc.length - 2];
  if (last && before && pc(last.notes[0]) === pc(root) && [7, 11, 1].includes(pc(before.notes[0] - root))) {
    before.notes = [pick(rng, notes.filter((x) => ![7, 11, 1].includes(pc(x.v - root)) && x.v !== root).map((x) => x.v).concat(root))];
  }
  // ---- cutoff and decay: the filter is half the line
  if (modulate) {
    cyc.forEach((h) => {
      walk = clamp(walk + (rng() - 0.5) * 0.18, -0.2, 0.2);
      const tone = clamp(cutoff0 + walk + (h.accent ? 0.22 : 0) + (h.slide ? 0.1 : 0), 0.08, 1);
      const decay = clamp((h.accent ? 0.58 : h.slide ? 0.62 : 0.3) + (rng() - 0.5) * 0.14, 0.1, 0.9);
      h.locks = { tone: r2(tone), decay: r2(decay) };
    });
  }

  let hits = tidyLine(cyc, cycle);
  if (loop === 16 && bars > 1) {
    // the later bars answer the first: the same line, a little different each time
    const base = hits;
    const out: GenHit[] = [...base];
    for (let b = 1; b < bars; b++) {
      const v = varyLine(base, { rng, p: b % 2 ? 0.3 : 0.2, total: 16, notes: notes.map((x) => x.v), root });
      out.push(...v.map((h) => ({ ...h, step: h.step + b * 16 })));
    }
    hits = tidyLine(out, total);
  }
  // 54–58% (an MPC-style ratio, 50% straight, 67% triplet) in the units of the project's swing control
  const swingPct = r2(0.54 + rng() * 0.04);
  return { hits, total, loop, bars, mode, root, swing: r2((swingPct - 0.5) * 6), swingPct, seed: o.seed };
}

// ------------------------------------------------------------ variations

interface VaryOptions {
  rng: Rng;
  /** chance a free step changes */
  p: number;
  total: number;
  /** the pitches the line may move to */
  notes: number[];
  root: number;
}

/** Pitches a line already uses, plus its tonic and octave: what a mutation may move to. */
export const notesOfLine = (hits: GenHit[], root: number): number[] => [...new Set([root, root + 12, ...hits.flatMap((h) => h.notes)])].sort((a, b) => a - b);

/**
 * Mutate: each step that is not an anchor (the downbeat note) changes with chance `p`: another pitch of the line,
 * accent or slide switched, the note moved a step, a ghost note added in a gap, or the note dropped.
 */
export function varyLine(hits: GenHit[], o: VaryOptions): GenHit[] {
  const { rng, p, total } = o;
  const out = hits.map((h) => ({ ...h, notes: [...h.notes], ...(h.locks ? { locks: { ...h.locks } } : {}) }));
  const taken = () => new Set(out.map((h) => h.step));
  for (const h of [...out]) {
    if (h.step === 0 || rng() >= p) continue;
    const r = rng();
    if (r < 0.34) {
      const others = o.notes.filter((x) => x !== h.notes[0]);
      if (others.length) h.notes = [pick(rng, others)];
    } else if (r < 0.52) {
      h.accent = !h.accent;
      h.vel = r2(h.accent ? Math.max(h.vel, 0.92) : Math.min(h.vel, 0.75));
    } else if (r < 0.68) {
      h.slide = !h.slide;
    } else if (r < 0.84) {
      const to = h.step + (rng() < 0.5 ? -1 : 1);
      if (to > 0 && to < total && !taken().has(to)) h.step = to;
    } else if (out.length > 3) {
      out.splice(out.indexOf(h), 1);
    }
  }
  // a ghost note in a gap now and then
  if (rng() < p * 1.2) {
    const empty = Array.from({ length: total }, (_, s) => s).filter((s) => s > 0 && !taken().has(s));
    if (empty.length) {
      const s = pick(rng, empty);
      out.push({ step: s, notes: [pick(rng, o.notes)], vel: r2(0.4 + rng() * 0.15), len: 1, ...(out[0]?.locks ? { locks: { tone: out[0].locks.tone, decay: 0.25 } } : {}) });
    }
  }
  return tidyLine(out, total);
}

/** The line one step later (or earlier): every accent moves with it, the downbeat is left empty or taken by the wrap. */
export function shiftLine(hits: GenHit[], total: number, by = 1): GenHit[] {
  const moved = hits.map((h) => ({ ...h, notes: [...h.notes], step: (((h.step + by) % total) + total) % total }));
  return tidyLine(moved, total);
}

/** A fill: the last four steps become a short run that climbs and ends on an accent. */
export function fillLine(hits: GenHit[], total: number, rng: Rng, root: number, notes: number[] = notesOfLine(hits, root)): GenHit[] {
  const from = total - 4;
  const kept = hits.filter((h) => h.step < from);
  const run = [...notes].sort((a, b) => a - b);
  const start = Math.floor(rng() * Math.max(1, run.length - 2));
  const steps = rng() < 0.5 ? [from, from + 1, from + 2, from + 3] : [from + 1, from + 2, from + 3];
  const tone = hits.find((h) => h.locks)?.locks;
  const fill: GenHit[] = steps.map((s, i) => ({
    step: s,
    notes: [run[Math.min(run.length - 1, start + i)]],
    vel: r2(i === steps.length - 1 ? 1 : 0.68 + i * 0.07),
    len: 1,
    ...(i === steps.length - 1 ? { accent: true } : {}),
    ...(tone ? { locks: { tone: r2(clamp((tone.tone ?? 0.5) + 0.05 * (i + 1), 0.1, 1)), decay: 0.3 } } : {}),
  }));
  return tidyLine([...kept, ...fill], total);
}

/** Call and answer: the first half stays, the second is the first mutated, sometimes an octave up. */
export function answerLine(hits: GenHit[], total: number, rng: Rng, root: number): GenHit[] {
  const half = Math.floor(total / 2);
  const call = hits.filter((h) => h.step < half);
  if (call.length < 2) return hits.map((h) => ({ ...h }));
  const up = rng() < 0.4;
  const answer = varyLine(call, { rng, p: 0.35, total: half, notes: notesOfLine(hits, root), root }).map((h) => ({
    ...h,
    step: h.step + half,
    notes: h.notes.map((n) => (up && n < root + 12 ? n + 12 : n)),
  }));
  return tidyLine([...call, ...answer], total);
}

/** A line for the intro: one note (its commonest) on the rhythm of the original, with only the first accent. */
export function reduceToOne(hits: GenHit[]): GenHit[] {
  if (!hits.length) return [];
  const count = new Map<number, number>();
  for (const h of hits) count.set(h.notes[0], (count.get(h.notes[0]) ?? 0) + 1);
  const note = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  const total = Math.max(...hits.map((h) => h.step + h.len));
  let accented = false;
  const out = hits.map((h) => {
    const o: GenHit = { step: h.step, notes: [note], vel: r2(h.accent && !accented ? 0.95 : Math.min(0.72, h.vel)), len: h.len };
    if (h.accent && !accented) { o.accent = true; accented = true; }
    if (h.locks) o.locks = { ...h.locks };
    return o;
  });
  return tidyLine(out, total);
}

export type BarOp = 'base' | 'mutate' | 'shift' | 'fill' | 'answer' | 'reduced';

/**
 * What to do with the line in each bar of a long section: stay for two bars, change a little on every fourth,
 * answer on the fourth, shift once in a phrase, and a fill on the last bar of every eight (and a bigger one every sixteen).
 * `intro` bars at the start play the one-note version.
 */
export function variationPlan(bars: number, intro = 0): BarOp[] {
  return Array.from({ length: Math.max(0, Math.floor(bars)) }, (_, i) => {
    const b = i + 1;
    if (b <= intro) return 'reduced';
    if (b % 8 === 0) return 'fill';
    if (b % 8 === 5) return 'shift';
    if (b % 4 === 0) return 'answer';
    if (b % 2 === 0) return 'mutate';
    return 'base';
  });
}

/** The hits of each bar of a section, following `variationPlan`. Pure and seeded. */
export function renderSection(line: AcidLine, bars: number, seed: number, intro = 0): GenHit[][] {
  const rng = mulberry32(seed ^ 0x5ec7);
  const total = 16;
  const base = line.hits.filter((h) => h.step < total);
  const notes = notesOfLine(line.hits, line.root);
  let drift = base;
  return variationPlan(bars, intro).map((op) => {
    switch (op) {
      case 'reduced': return reduceToOne(base);
      case 'mutate': drift = varyLine(drift, { rng, p: 0.12, total, notes, root: line.root }); return drift;
      case 'shift': return shiftLine(drift, total, 1);
      case 'answer': return answerLine(drift, total, rng, line.root);
      case 'fill': return fillLine(drift, total, rng, line.root, notes);
      default: return base;
    }
  });
}

/** Repeat a polymetric cycle over `span` steps, so a preview plays it the way the track will loop. */
export function tileLine(hits: GenHit[], loop: number, span: number): GenHit[] {
  if (loop >= span) return hits;
  const out: GenHit[] = [];
  for (let off = 0; off < span; off += loop) {
    for (const h of hits) if (h.step + off < span) out.push({ ...h, step: h.step + off, notes: [...h.notes] });
  }
  return out;
}

// ---------------------------------------------------------------- features

/** The measurements the critic works from. All roughly 0..1 (reach may exceed 1). */
export const FEATURES = [
  'sync', 'kickClash', 'holes', 'density', 'rests', 'lenVar',
  'tonic', 'reach', 'colours', 'octaves', 'flat2', 'cadence',
  'accent', 'slide', 'accentOff', 'velSpread', 'movement', 'modDepth',
  'poly', 'bassClash', 'vocalRoom', 'reducible', 'headroom',
] as const;
export type FeatureKey = (typeof FEATURES)[number];
export type AcidFeatures = Record<FeatureKey, number>;

/** The pitch the line is built on: the lowest tonic it plays, or its lowest note when it never plays the tonic. */
function tonicOf(hits: GenHit[], root: number): number {
  const t = hits.map((h) => h.notes[0]).filter((n) => pc(n) === pc(root));
  return t.length ? Math.min(...t) : Math.min(...hits.map((h) => h.notes[0]));
}

export function acidFeatures(line: Pick<AcidLine, 'hits' | 'total' | 'loop' | 'root'>, ctx: AcidContext = {}): AcidFeatures {
  const hits = [...line.hits].sort((a, b) => a.step - b.step);
  const N = Math.max(1, line.total);
  const cnt = Math.max(1, hits.length);
  const kick = new Set(cleanKick(ctx.kickSteps));
  const phase = (s: number) => s % 16;
  const onKick = (s: number) => kick.has(phase(s));
  const tonicPc = pc(line.root);
  const low = hits.length ? tonicOf(hits, line.root) : line.root;

  const sync = mean(hits.map((h) => (h.step % 4 === 0 ? 0 : h.step % 4 === 2 ? 0.7 : 1)));
  const kickClash = hits.filter((h) => onKick(h.step)).length / cnt;
  const strong = Array.from({ length: N }, (_, s) => s).filter((s) => s % 4 === 0 || onKick(s)).filter((s) => N >= 16 || s < N);
  const played = new Set(hits.map((h) => h.step));
  const holes = strong.length ? strong.filter((s) => !played.has(s)).length / strong.length : 0;
  const covered = new Set<number>();
  for (const h of hits) for (let i = 0; i < h.len; i++) covered.add(h.step + i);
  const lens = hits.map((h) => h.len);
  const pitches = hits.map((h) => h.notes[0]);
  const jumps = pitches.slice(1).map((n, i) => Math.abs(n - pitches[i]));
  const tonicShare = hits.filter((h) => pc(h.notes[0]) === tonicPc).length / cnt;
  const lastTwo = hits.slice(-2);
  const cadence = lastTwo.length === 2 && pc(lastTwo[1].notes[0]) === tonicPc && [7, 11, 1].includes(pc(lastTwo[0].notes[0] - line.root)) ? 1 : 0;
  const accents = hits.filter((h) => h.accent);
  const mods = hits.flatMap((h) => (h.locks?.tone !== undefined ? [h.locks.tone] : []));

  // frequency room: the band a vocal or a stab needs is ~ A3..A5 (MIDI 57..81); what the line holds there is taken from them
  const inBand = hits.filter((h) => h.notes[0] >= 57 && h.notes[0] <= 81).reduce((a, h) => a + h.len, 0);
  // a bass that plays at the same time in the same low octaves fights the line for the same frequencies
  let bassClash = 0;
  if (ctx.bass?.length) {
    const bassAt = new Set<number>();
    for (const b of ctx.bass) for (let i = 0; i < b.len; i++) bassAt.add((b.step + i) % N);
    const lowHits = hits.filter((h) => h.notes[0] < 55);
    bassClash = lowHits.length ? lowHits.filter((h) => bassAt.has(h.step % N)).length / lowHits.length : 0;
    // unison with the bass is no clash; a different low pitch at the same time is
    const same = lowHits.filter((h) => ctx.bass!.some((b) => b.step % N === h.step % N && pc(b.notes[0]) === pc(h.notes[0]))).length / Math.max(1, lowHits.length);
    bassClash = clamp(bassClash - same, 0, 1);
  }
  const tonicHits = hits.filter((h) => pc(h.notes[0]) === tonicPc).length;
  const free = hits.filter((h) => h.step !== 0).length;

  return {
    sync,
    kickClash,
    holes,
    density: hits.length / N,
    rests: 1 - covered.size / N,
    lenVar: clamp(stdev(lens) / 1.5, 0, 1),
    tonic: tonicShare,
    reach: hits.length ? Math.max(...pitches.map((n) => Math.abs(n - low))) / 12 : 0,
    colours: new Set(pitches.map(pc)).size,
    octaves: jumps.length ? jumps.filter((j) => j === 12).length / jumps.length : 0,
    flat2: pitches.some((n) => pc(n - line.root) === 1) ? 1 : 0,
    cadence,
    accent: accents.length / cnt,
    slide: hits.filter((h) => h.slide).length / cnt,
    accentOff: accents.length ? accents.filter((h) => !onKick(h.step)).length / accents.length : 0,
    velSpread: stdev(hits.map((h) => h.vel)),
    movement: clamp(mean(jumps) / 12, 0, 1),
    modDepth: mods.length > 1 ? Math.max(...mods) - Math.min(...mods) : 0,
    poly: line.loop === 16 ? 0 : 1,
    bassClash,
    vocalRoom: 1 - clamp(inBand / N, 0, 1),
    reducible: Math.min(1, tonicHits / 3) * Math.min(1, tonicShare / 0.35),
    headroom: clamp(free / 6, 0, 1),
  };
}

// ----------------------------------------------------------------- critic

/** 0 below `a`, up to 1 at `b`, 1 until `c`, back to 0 at `d`. */
const sweet = (x: number, a: number, b: number, c: number, d: number) => (x <= a || x >= d ? 0 : x < b ? (x - a) / (b - a) : x <= c ? 1 : (d - x) / (d - c));

/** What each term of the prior rewards, for the one-line reason the UI shows. */
export const TERM_LABELS: Record<string, string> = {
  groove: 'sits against the kick',
  holes: 'leaves strong beats empty',
  density: 'the right density',
  rests: 'room between the notes',
  length: 'varied note lengths',
  tonic: 'holds the tonic',
  reach: 'stays close to the bass',
  colours: 'two to four notes',
  octaves: 'octave jumps',
  tension: 'flat second',
  cadence: 'no cadence',
  accent: 'accents',
  slide: 'slides',
  dynamics: 'living velocity',
  filter: 'moving filter',
  poly: 'polymeter',
  bass: 'clear of the bass',
  vocal: 'room for a vocal',
  intro: 'cuts down to one note',
  variation: 'room to mutate',
};

type Terms = Record<string, [score: number, weight: number]>;

function priorTerms(f: AcidFeatures, ctx: AcidContext): Terms {
  const pos = ctx.position ?? 'build';
  // how many of the steps should be busy: the place in the set, the tempo and the hats decide
  let target = { intro: 0.3, build: 0.45, peak: 0.62, break: 0.34 }[pos];
  if (ctx.bpm !== undefined) target += ctx.bpm > 135 ? -0.08 : ctx.bpm < 120 ? 0.05 : 0;
  if (ctx.hatDensity !== undefined && ctx.hatDensity > 0.6) target -= 0.08;
  const peak = pos === 'peak';
  return {
    groove: [(sweet(f.sync, 0.25, 0.5, 0.85, 1.05) * 2 + sweet(f.kickClash, -0.01, 0.05, 0.3, 0.6)) / 3, 18],
    holes: [sweet(f.holes, 0.1, 0.25, 0.6, 0.85), 8],
    density: [sweet(f.density, target - 0.22, target - 0.08, target + 0.08, target + 0.22), 10],
    rests: [sweet(f.rests, 0.1, 0.25, 0.6, 0.85), 5],
    length: [sweet(f.lenVar, 0, 0.15, 0.6, 1.05), 3],
    tonic: [sweet(f.tonic, 0.25, 0.42, 0.7, 0.92), 10],
    reach: [1 - clamp((f.reach - 1) / 0.5, 0, 1), 8],
    colours: [sweet(f.colours, 1.2, 2, 4, 6), 6],
    octaves: [sweet(f.octaves, -0.01, 0.1, 0.4, 0.8), 3],
    tension: [f.flat2 ? 1 : 0.4, 2],
    cadence: [1 - f.cadence, 8],
    accent: [sweet(f.accent, 0.06, 0.16, 0.38, 0.6), peak ? 8 : 6],
    slide: [sweet(f.slide, -0.01, 0.1, 0.35, 0.6), 6],
    dynamics: [sweet(f.velSpread, 0.02, 0.07, 0.2, 0.32), 4],
    filter: [f.modDepth === 0 ? 0.5 : sweet(f.modDepth, 0.08, 0.25, 0.7, 1.05), 4],
    poly: [pos === 'intro' ? 1 - f.poly * 0.5 : 0.6 + 0.4 * f.poly, pos === 'peak' || pos === 'break' ? 3 : 1],
    bass: [1 - sweet(f.bassClash, 0.1, 0.4, 1, 1.1), ctx.bass?.length ? 8 : 0],
    vocal: [f.vocalRoom, ctx.vocal ? 8 : 2],
    intro: [f.reducible, pos === 'intro' ? 8 : 2],
    variation: [f.headroom, 3],
  };
}

export interface Scored {
  /** 0..1 */
  score: number;
  /** the prior alone, before the user's taste */
  prior: number;
  /** the taste's probability that the user keeps it, when there is a taste to ask */
  taste?: number;
  /** the terms that helped and hurt most, as keys of TERM_LABELS */
  good: string[];
  bad: string[];
}

/** The critic's score for a measured line in a context: the prior, blended with the user's taste as it learns. */
export function scoreAcid(f: AcidFeatures, ctx: AcidContext = {}, taste?: Taste | null): Scored {
  const terms = priorTerms(f, ctx);
  let sw = 0, w = 0;
  for (const [s, wt] of Object.values(terms)) { sw += s * wt; w += wt; }
  const prior = w ? sw / w : 0;
  const ranked = Object.entries(terms).filter(([, [, wt]]) => wt > 0).map(([k, [s, wt]]) => ({ k, gain: (s - 0.5) * wt }));
  ranked.sort((a, b) => b.gain - a.gain);
  const good = ranked.filter((r) => r.gain > 0).slice(0, 2).map((r) => r.k);
  const bad = ranked.filter((r) => r.gain < 0).slice(-2).reverse().map((r) => r.k);
  if (!taste || !taste.n) return { score: prior, prior, good, bad };
  const p = tasteProbability(taste, f);
  const lambda = Math.min(0.7, taste.n / (taste.n + 25));
  return { score: prior * (1 - lambda) + p * lambda, prior, taste: p, good, bad };
}

// ------------------------------------------------------------------- taste

/**
 * The user's taste: a logistic model over the features, trained on lines they kept (1) and lines they passed
 * over (0). The examples are stored with it so every update replays them: a few hundred at most.
 */
export interface Taste {
  v: 1;
  /** examples seen, kept ones and skipped ones */
  n: number;
  b: number;
  w: number[];
  ex: { x: number[]; y: 0 | 1; k: number }[];
}

export const emptyTaste = (): Taste => ({ v: 1, n: 0, b: 0, w: FEATURES.map(() => 0), ex: [] });
const vec = (f: AcidFeatures) => FEATURES.map((k) => f[k]);
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const MAX_EX = 400;

export function tasteProbability(t: Taste, f: AcidFeatures): number {
  const x = vec(f);
  return sigmoid(t.b + t.w.reduce((a, w, i) => a + w * (x[i] ?? 0), 0));
}

/**
 * Learn from a verdict. `k` is how sure it is: a line the user used counts fully, a line they only rolled past
 * a third. Returns a new taste; the old one is untouched.
 */
export function learn(t: Taste, f: AcidFeatures, kept: boolean, k = 1): Taste {
  const ex = [...t.ex, { x: vec(f), y: (kept ? 1 : 0) as 0 | 1, k }].slice(-MAX_EX);
  const w = [...t.w];
  let b = t.b;
  const lr = 0.25;
  const l2 = 0.01;
  for (let epoch = 0; epoch < 12; epoch++) {
    for (const e of ex) {
      const z = b + w.reduce((a, wi, i) => a + wi * e.x[i], 0);
      const err = (e.y - sigmoid(z)) * e.k;
      b += lr * err;
      for (let i = 0; i < w.length; i++) w[i] += lr * (err * e.x[i] - l2 * w[i]);
    }
  }
  return { v: 1, n: t.n + 1, b, w, ex };
}

const TASTE_KEY = 'groove.acid.taste.v1';

/** A saved taste, or an empty one when none is stored or the stored one is not ours. */
export function loadTaste(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): Taste {
  try {
    const raw = storage?.getItem(TASTE_KEY);
    if (!raw) return emptyTaste();
    const t = JSON.parse(raw) as Taste;
    const ok = t && t.v === 1 && Array.isArray(t.w) && t.w.length === FEATURES.length && Array.isArray(t.ex) && t.w.every(Number.isFinite) && Number.isFinite(t.b) && Number.isFinite(t.n);
    if (!ok) return emptyTaste();
    return { ...t, ex: t.ex.filter((e) => Array.isArray(e.x) && e.x.length === FEATURES.length && (e.y === 0 || e.y === 1)).slice(-MAX_EX) };
  } catch { return emptyTaste(); }
}

export function saveTaste(t: Taste, storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  try { storage?.setItem(TASTE_KEY, JSON.stringify(t)); } catch { /* private mode */ }
}

// ------------------------------------------------------------------ ranking

export interface Ranked {
  line: AcidLine;
  features: AcidFeatures;
  scored: Scored;
}

/** How alike two lines are: the share of steps where they play the same pitch (or both rest). */
export function likeness(a: AcidLine, b: AcidLine): number {
  const span = Math.max(a.total, b.total);
  const at = (l: AcidLine) => {
    const m = new Map<number, number>();
    for (const h of l.hits) m.set(h.step % l.total, h.notes[0]);
    return (s: number) => m.get(s % l.total) ?? -1;
  };
  const fa = at(a), fb = at(b);
  let same = 0;
  for (let s = 0; s < span; s++) if (fa(s) === fb(s)) same++;
  return same / span;
}

/**
 * Make `count` lines, score each one in the context and return the best `keep` that are not alike.
 * With `count` = 500 this is what stands between a random pattern and the three worth hearing.
 */
export function rankAcid(o: AcidOptions, ctx: AcidContext = {}, taste?: Taste | null, count = 500, keep = 3): Ranked[] {
  const all: Ranked[] = [];
  for (let i = 0; i < count; i++) {
    const line = generateAcid({ ...o, seed: (o.seed + i * 7919) % 1_000_000 });
    const features = acidFeatures(line, ctx);
    all.push({ line, features, scored: scoreAcid(features, ctx, taste) });
  }
  all.sort((a, b) => b.scored.score - a.scored.score || a.line.seed - b.line.seed);
  const out: Ranked[] = [];
  for (const r of all) {
    if (out.length >= keep) break;
    if (out.every((x) => likeness(x.line, r.line) < 0.7)) out.push(r);
  }
  return out;
}

// ------------------------------------------------- learning from the project

/** The hits of one clip row (a bass or lead track) as a line, for measuring it. Null when it plays fewer than two notes. */
export function lineFromSteps(row: Step[], trackLen: number, root: number): AcidLine | null {
  const total = Math.max(1, Math.min(trackLen, row.length));
  const hits: GenHit[] = [];
  row.slice(0, total).forEach((s, i) => {
    if (!s.on || !s.notes.length) return;
    hits.push({
      step: i, notes: [s.notes[0]], vel: s.vel, len: Math.max(1, s.len ?? 1),
      ...(s.accent ? { accent: true } : {}), ...(s.slide ? { slide: true } : {}),
      ...(s.locks && (s.locks.tone !== undefined || s.locks.decay !== undefined) ? { locks: { tone: s.locks.tone, decay: s.locks.decay } } : {}),
    });
  });
  if (hits.length < 2) return null;
  const loop = total === 3 || total === 5 || total === 7 ? total : 16;
  return { hits, total, loop: loop as AcidLoop, bars: Math.max(1, Math.round(total / 16)), mode: 'minor', root, swing: 0, swingPct: 0.5, seed: 0 };
}

/**
 * Learn from lines that are already in the project: they are the ones that stayed. The project cannot say what was
 * deleted, so each kept line is set against a few random ones as weak "not kept" examples; those only teach the
 * model what an average line looks like, and count a fraction as much.
 */
export function learnFromLines(taste: Taste, kept: AcidLine[], o: AcidOptions, ctx: AcidContext = {}, randomPer = 2): Taste {
  let t = taste;
  kept.forEach((line, i) => {
    t = learn(t, acidFeatures(line, ctx), true, 0.6);
    for (let j = 0; j < randomPer; j++) {
      t = learn(t, acidFeatures(generateAcid({ ...o, seed: (o.seed + i * 131 + j * 17 + 1) % 1_000_000 }), ctx), false, 0.15);
    }
  });
  return t;
}
