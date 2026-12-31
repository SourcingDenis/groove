import type { Key, Project } from '../model';
import { buildPart, type PartOptions, type Role, type SceneContext } from './build';
import { mulberry32, type DrumHits, type GenHit, type MoodId } from './generate';
import { beatEar, chordEar, EAR_BEAT, EAR_CHORDS, EAR_LINE, earScore, lineEar, type EarTable } from './ear';
import { gatherBeat, plainHits } from './kit';
import { seededPart } from './seeds';
import { walkPart } from './walk';

/**
 * A critic for every part of a track (beat, bass, chords, lead, bells), in the spirit of the acid critic: many
 * candidates are generated, each is measured (features), scored by a prior that knows what usually works for the
 * part, the mood and the scene around it, and blended with the user's taste, a small logistic model per part that
 * learns from what happens to written parts (kept, edited, removed, replaced) and from takes rolled past.
 * Pure, so it is tested; storage is passed in.
 */

// ---------------------------------------------------------------- helpers

const pc = (n: number) => ((n % 12) + 12) % 12;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const stdev = (a: number[]) => {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(mean(a.map((x) => (x - m) ** 2)));
};
/** 0 below `a`, up to 1 at `b`, 1 until `c`, back to 0 at `d`. */
const sweet = (x: number, a: number, b: number, c: number, d: number) => (x <= a || x >= d ? 0 : x < b ? (x - a) / (b - a) : x <= c ? 1 : (d - x) / (d - c));
const sorted = (h: GenHit[]) => [...h].sort((a, b) => a.step - b.step);
const strong = (s: number) => s % 4 === 0;

/** A part as the critic sees it: one line, or the three drums. */
export type Part = GenHit[] | DrumHits;
const isDrums = (p: Part): p is DrumHits => !Array.isArray(p);

/** The pitch classes of the chord heard in a bar: the chord clip, else a triad on the bass root, else none. */
function chordPcs(ctx: SceneContext, key: Key, bar: number): number[] | null {
  const notes = ctx.chords?.[bar % Math.max(1, ctx.chords.length)];
  if (notes?.length) return [...new Set(notes.map(pc))];
  const r = ctx.bassRoots?.[bar % Math.max(1, ctx.bassRoots.length)];
  if (r === null || r === undefined) return null;
  // the chord's quality over the root is unknown here: both thirds count, and the fifth
  void key;
  return [pc(r), pc(r + 3), pc(r + 4), pc(r + 7)];
}

/** The melody's notes that count for harmony (long ones and those on a beat), with a weight each. */
function melodyWeights(melody: GenHit[]): { step: number; pc: number; w: number }[] {
  return melody.filter((h) => h.notes.length && (h.prob ?? 1) > 0.3).flatMap((h) => {
    const w = Math.max(1, h.len) * (strong(h.step) ? 1.6 : 1) * (h.step % 16 === 0 ? 1.5 : 1);
    return h.len >= 2 || strong(h.step) ? h.notes.map((n) => ({ step: h.step, pc: pc(n), w })) : [];
  });
}

/** The hit sounding at `step`: the last one that starts at or before it (the first, before any starts). */
const soundingAt = (hits: GenHit[], step: number) => [...hits].reverse().find((h) => h.step <= step) ?? hits[0];

/** Chords under a melody: the weighted share of its notes that are tones of the chord sounding under them. */
function chordsUnderMelody(chords: GenHit[], melody: GenHit[] | undefined): number {
  if (!melody?.length || !chords.length) return 0.5;
  const ws = melodyWeights(melody);
  const tot = ws.reduce((a, x) => a + x.w, 0);
  if (!tot) return 0.5;
  return ws.reduce((a, x) => a + (soundingAt(chords, x.step).notes.some((n) => pc(n) === x.pc) ? x.w : 0), 0) / tot;
}

/** A bass under a melody: how consonant the melody's notes are over the bass note sounding under them. */
function bassUnderMelody(bass: GenHit[], melody: GenHit[] | undefined): number {
  if (!melody?.length || !bass.length) return 0.5;
  const ws = melodyWeights(melody);
  const tot = ws.reduce((a, x) => a + x.w, 0);
  if (!tot) return 0.5;
  // thirds, fifths, sixths and the octave are at rest; ninths, sevenths and the fourth are colours; a minor second or a tritone grinds
  const sound = (i: number) => ([0, 3, 4, 7, 8, 9].includes(i) ? 1 : [2, 5, 10, 11].includes(i) ? 0.6 : 0);
  return ws.reduce((a, x) => a + sound(pc(x.pc - Math.min(...soundingAt(bass, x.step).notes))) * x.w, 0) / tot;
}

/**
 * A line in its own slot of the spectrum: 1 for notes on or above the top of the chord sounding in their bar,
 * down to 0 for a fifth or more inside the voicing.
 */
function aboveChords(hits: GenHit[], chords: number[][] | undefined): number {
  const s = hits.flatMap((h) => {
    const notes = chords?.[Math.floor(h.step / 16) % chords.length];
    return notes?.length ? [clamp((Math.min(...h.notes) - Math.max(...notes) + 7) / 7, 0, 1)] : [];
  });
  return s.length ? mean(s) : 0.5;
}

/** How much the bars of a line repeat each other: the share of onsets (with pitch class) that come back. */
function selfSimilarity(hits: GenHit[], bars: number): number {
  const span = bars > 1 ? 16 : 8;
  const parts = bars > 1 ? bars : 2;
  const sig = (i: number) => new Set(hits.filter((h) => Math.floor(h.step / span) === i).map((h) => `${h.step % span}:${pc(h.notes[0] ?? 0)}`));
  const first = sig(0);
  if (!first.size) return 0;
  const shares = Array.from({ length: parts - 1 }, (_, i) => {
    const b = sig(i + 1);
    const inter = [...b].filter((x) => first.has(x)).length;
    return inter / Math.max(first.size, b.size, 1);
  });
  return mean(shares);
}

// --------------------------------------------------------------- features

/** The measures of ear.ts, named apart from the ones here. New ones go at the end of a role's list: saved tastes are read by place. */
const heard = (k: string) => `ear.${k}`;
const named = (f: Record<string, number>) => Object.fromEntries(Object.entries(f).map(([k, v]) => [heard(k), v]));

export const FEATURES: Record<Role, readonly string[]> = {
  beat: ['kickDensity', 'fourFloor', 'backbeat', 'hatDensity', 'kickSync', 'ghosts', 'turn', 'bassLock', 'uncertain', ...EAR_BEAT.map(heard)],
  bass: ['density', 'rests', 'sync', 'kickLock', 'downbeat', 'tonic', 'chordFit', 'movement', 'range', 'repeat', 'slides', 'uncertain', 'melodyFit', ...EAR_LINE.map(heard)],
  chords: ['hitsPerBar', 'rests', 'smooth', 'rootFit', 'spread', 'low', 'leadRoom', 'changes', 'repeat', 'uncertain', 'melodyFit', ...EAR_CHORDS.map(heard)],
  lead: ['density', 'rests', 'sync', 'chordFit', 'movement', 'leaps', 'range', 'repeat', 'motif', 'ending', 'bassRoom', 'lenVar', 'uncertain', 'register', ...EAR_LINE.map(heard)],
  bells: ['density', 'rests', 'chordFit', 'leadClash', 'above', 'movement', 'range', 'motif', 'uncertain', 'register', ...EAR_LINE.map(heard)],
};
export type Features = Record<string, number>;

/** What a part is measured on. Features are roughly 0..1; missing context gives a neutral 0.5. */
export function partFeatures(role: Role, part: Part, ctx: SceneContext, key: Key, bars: number, table?: EarTable): Features {
  const f = measured(role, part, ctx, key, bars);
  if (role === 'beat') return { ...f, ...named(beatEar(isDrums(part) ? part : { kick: part, snare: [], hat: [] }, Math.max(1, bars), table)) };
  const hits = sorted(isDrums(part) ? [] : part).filter((h) => h.notes.length);
  return { ...f, ...named(role === 'chords' ? chordEar(hits, table) : lineEar(hits, role === 'bass', ctx, key, Math.max(1, bars), table)) };
}

function measured(role: Role, part: Part, ctx: SceneContext, key: Key, bars: number): Features {
  const N = Math.max(16, bars * 16);
  if (role === 'beat') return beatFeatures(isDrums(part) ? part : { kick: part, snare: [], hat: [] }, ctx, N);
  const hits = sorted(isDrums(part) ? [] : part).filter((h) => h.notes.length);
  const cnt = Math.max(1, hits.length);
  const covered = new Set<number>();
  for (const h of hits) for (let i = 0; i < h.len; i++) covered.add((h.step + i) % N);
  const top = hits.map((h) => Math.max(...h.notes));
  const low = hits.map((h) => Math.min(...h.notes));
  const jumps = top.slice(1).map((n, i) => Math.abs(n - top[i]));
  const kick = new Set((ctx.kick ?? []).map((s) => s % 16));
  const fitAt = (h: GenHit): number | null => {
    const pcs = chordPcs(ctx, key, Math.floor(h.step / 16));
    return pcs ? (h.notes.every((n) => pcs.includes(pc(n))) ? 1 : 0) : null;
  };
  const weighed = hits.filter((h) => strong(h.step) || h.len >= 2).map(fitAt).filter((x): x is number => x !== null);
  const chordFit = weighed.length ? mean(weighed) : 0.5;
  const uncertain = hits.filter((h) => (h.prob ?? 1) < 1 || h.every).length / cnt;
  const repeat = jumps.length ? jumps.filter((j) => j === 0).length / jumps.length : 0;
  const base = {
    density: hits.length / N,
    rests: 1 - covered.size / N,
    sync: mean(hits.map((h) => (strong(h.step) ? 0 : h.step % 2 === 0 ? 0.6 : 1))),
    movement: clamp(mean(jumps) / 7, 0, 1),
    range: hits.length ? clamp((Math.max(...top) - Math.min(...low)) / 24, 0, 1) : 0,
    repeat,
    uncertain,
    chordFit,
  };
  if (role === 'bass') {
    const firstBar = hits.filter((h) => h.step < 16);
    const tonic = hits.filter((h) => pc(h.notes[0]) === pc(key.root)).length / cnt;
    return {
      ...base,
      kickLock: kick.size ? firstBar.filter((h) => kick.has(h.step)).length / Math.max(1, firstBar.length) : 0.5,
      downbeat: Array.from({ length: bars }, (_, b) => hits.some((h) => h.step === b * 16) ? 1 : 0).reduce((a: number, x) => a + x, 0) / Math.max(1, bars),
      tonic,
      slides: hits.filter((h) => h.slide).length / cnt,
      melodyFit: bassUnderMelody(hits, ctx.melody),
    };
  }
  if (role === 'chords') {
    const voicings = hits.map((h) => [...h.notes].sort((a, b) => a - b));
    const moves = voicings.slice(1).map((v, i) => mean(v.map((n) => Math.min(...voicings[i].map((p) => Math.abs(p - n))))));
    const rootFit = ctx.bassRoots
      ? mean(hits.map((h) => { const r = ctx.bassRoots![Math.floor(h.step / 16) % ctx.bassRoots!.length]; return r === null || r === undefined ? 0.5 : h.notes.some((n) => pc(n) === r) ? 1 : 0; }))
      : 0.5;
    const leadLow = ctx.lead?.length ? Math.min(...ctx.lead.flatMap((h) => h.notes)) : null;
    const tops = voicings.map((v) => v[v.length - 1]);
    const distinct = new Set(voicings.map((v) => v.map(pc).sort().join())).size;
    return {
      hitsPerBar: clamp(hits.length / Math.max(1, bars) / 8, 0, 1),
      rests: base.rests,
      smooth: moves.length ? 1 - clamp(mean(moves) / 5, 0, 1) : 1,
      rootFit,
      spread: voicings.length ? clamp(mean(voicings.map((v) => v[v.length - 1] - v[0])) / 24, 0, 1) : 0,
      low: low.length ? clamp((52 - Math.min(...low)) / 12, 0, 1) : 0,
      leadRoom: leadLow === null ? 0.5 : mean(tops.map((t) => (t < leadLow ? 1 : t - leadLow <= 2 ? 0.5 : 0))),
      changes: clamp((distinct - 1) / Math.max(1, bars), 0, 1),
      repeat,
      uncertain,
      melodyFit: chordsUnderMelody(hits, ctx.melody),
    };
  }
  const motif = selfSimilarity(hits, bars);
  if (role === 'lead') {
    const last = hits[hits.length - 1];
    const lastPcs = last ? chordPcs(ctx, key, Math.floor(last.step / 16)) : null;
    const ending = !last ? 0 : pc(last.notes[0]) === pc(key.root) ? 1 : lastPcs?.includes(pc(last.notes[0])) ? 0.7 : 0.2;
    return {
      ...base,
      leaps: jumps.length ? jumps.filter((j) => j > 7).length / jumps.length : 0,
      motif,
      ending,
      bassRoom: hits.length ? hits.filter((h) => Math.min(...h.notes) < 52).length / cnt : 0,
      lenVar: clamp(stdev(hits.map((h) => h.len)) / 2, 0, 1),
      register: aboveChords(hits, ctx.chords),
    };
  }
  // bells
  const leadAt = new Set((ctx.lead ?? []).map((h) => h.step % N));
  const leadMean = ctx.lead?.length ? mean(ctx.lead.flatMap((h) => h.notes)) : null;
  return {
    density: base.density,
    rests: base.rests,
    chordFit,
    leadClash: ctx.lead?.length ? hits.filter((h) => leadAt.has(h.step % N)).length / cnt : 0.5,
    above: leadMean === null ? 0.5 : clamp((mean(top) - leadMean) / 12 + 0.5, 0, 1),
    movement: base.movement,
    range: base.range,
    motif,
    uncertain,
    register: aboveChords(hits, ctx.chords),
  };
}

function beatFeatures(d: DrumHits, ctx: SceneContext, N: number): Features {
  const bars = N / 16;
  const kick = sorted(d.kick), snare = sorted(d.snare), hat = sorted(d.hat);
  const sure = (h: GenHit) => (h.prob ?? 1) >= 1 && !h.every;
  const kb = (s: number) => s % 16;
  const fourFloor = mean(Array.from({ length: bars }, (_, b) => [0, 4, 8, 12].filter((s) => kick.some((h) => h.step === b * 16 + s)).length / 4));
  const backbeat = mean(Array.from({ length: bars }, (_, b) => [4, 12].filter((s) => snare.some((h) => h.step === b * 16 + s && sure(h))).length / 2));
  const ghosts = [...snare, ...hat].filter((h) => h.vel < 0.5 || !sure(h)).length / Math.max(1, snare.length + hat.length);
  // the last bar of a longer phrase turns: it differs from the first
  const bar = (h: GenHit[], b: number) => new Set(h.filter((x) => Math.floor(x.step / 16) === b).map((x) => x.step % 16));
  let turn = 0.5;
  if (bars > 1) {
    const a = [...bar(kick, 0), ...[...bar(snare, 0)].map((s) => s + 16)];
    const z = new Set([...bar(kick, bars - 1), ...[...bar(snare, bars - 1)].map((s) => s + 16)]);
    const same = a.filter((x) => z.has(x)).length / Math.max(1, a.length, z.size);
    turn = 1 - same;
  }
  let bassLock = 0.5;
  if (ctx.bass?.length) {
    const bassOn = new Set(ctx.bass.filter((h) => h.step < 16).map((h) => h.step));
    const k1 = kick.filter((h) => h.step < 16 && sure(h));
    bassLock = k1.length ? k1.filter((h) => bassOn.has(kb(h.step))).length / k1.length : 0;
  }
  const all = [...kick, ...snare, ...hat];
  return {
    kickDensity: clamp(kick.length / bars / 8, 0, 1),
    fourFloor,
    backbeat,
    hatDensity: clamp(hat.length / bars / 16, 0, 1),
    kickSync: kick.length ? kick.filter((h) => !strong(h.step)).length / kick.length : 0,
    ghosts,
    turn,
    bassLock,
    uncertain: all.length ? all.filter((h) => !sure(h)).length / all.length : 0,
  };
}

// ------------------------------------------------------------------- prior

/** What each term rewards, in words for the line under the take. */
export const TERM_LABELS: Record<string, string> = {
  pulse: 'a steady pulse',
  backbeat: 'a clear backbeat',
  hats: 'hats that move',
  turn: 'a turn at the end',
  ghosts: 'ghost notes',
  withBass: 'kick with the bass',
  density: 'the right density',
  air: 'room between the notes',
  groove: 'a groove off the beat',
  kick: 'locked to the kick',
  ground: 'lands on the one',
  tonic: 'comes home to the tonic',
  harmony: 'on the chord',
  flow: 'moves by steps',
  span: 'a good range',
  variety: 'not one note over and over',
  slides: 'slides',
  doubt: 'a little uncertainty',
  smooth: 'smooth voice leading',
  bassRoot: 'on the bass notes',
  open: 'an open voicing',
  mud: 'clear of the bass',
  leadRoom: 'room for the lead',
  moving: 'chords that move',
  rhythm: 'a light comp',
  leaps: 'few big leaps',
  motif: 'an idea that comes back',
  ending: 'an ending that resolves',
  lengths: 'varied note lengths',
  answer: 'answers the lead',
  above: 'above the lead',
  underMelody: 'under the melody',
  register: 'its own register',
  withMelody: 'consonant with the melody',
  phrase: 'flows like a real phrase',
  written: 'a groove that hangs together',
  settle: 'leaps that settle',
  peak: 'one clear high point',
  rhyme: 'bars that rhyme',
  tuned: 'in tune',
  touch: 'a played touch',
  chordMove: 'chords that lead on',
  topline: 'a top line you can sing',
};

type Terms = Record<string, [score: number, weight: number]>;

/**
 * What the ear adds to the hand-set terms. How the whole line flows weighs a little more than all of them together: they
 * say whether a part fits the scene and the settings, the ear says whether it is a phrase at all.
 */
function earTerms(role: Role, f: Features, mood: MoodId): Terms {
  const ear = earScore(role, f);
  const e = (k: string) => f[heard(k)] ?? 0.5;
  if (role === 'chords') return { chordMove: [e('expect'), 8], topline: [e('topline'), 5], touch: [e('touch'), 2] };
  if (role === 'beat') return { written: [ear ?? 0.5, 40], touch: [e('touch'), 4] };
  return {
    phrase: [ear ?? 0.5, role === 'bells' ? 50 : 65],
    settle: [e('settle'), 3],
    peak: [e('peak'), role === 'bass' ? 0 : 3],
    // a lead's and the bells' bars that rhyme are their motif (`ideaBack`)
    rhyme: [e('rhyme'), role === 'bass' ? 3 : 0],
    touch: [e('touch'), 4],
    // notes from outside the key are what the dark moods are made of
    tuned: [e('tuned'), mood === 'obscure' || mood === 'anxious' ? 5 : 16],
  };
}

/**
 * An idea that comes back at any height: its rhythm and contour (`ear.rhyme`), not only the same notes on the same steps.
 * The same bar over and over is no development, unless the mood is made of it.
 */
const ideaBack = (f: Features, loops: boolean) => {
  const copied = f.motif ?? 0;
  return Math.min(sweet(f[heard('rhyme')] ?? 0.5, 0.1, 0.45, 1, 1.01), loops ? 1 : 1 - clamp((copied - 0.8) / 0.2, 0, 1));
};

/** How busy a mood likes a part, as a shift of the density target. */
const BUSY: Record<string, number> = { anxious: 0.06, hypnotic: 0.02, nostalgic: 0, melancholy: -0.05, obscure: -0.03 };

/**
 * The terms that hold a part to the rest of the scene (the kick, the chords, the lead, the register) weigh about twice
 * the others, so a line that sings by itself does not win over one that belongs.
 */
function priorTerms(role: Role, f: Features, ctx: SceneContext, mood: MoodId, density: number): Terms {
  // the density the user asked for moves the target, so Sparse and Busy still win on their own terms
  const ask = (density - 0.6) * 0.25 + (BUSY[mood] ?? 0);
  const hyp = mood === 'hypnotic';
  const dark = mood === 'obscure' || mood === 'anxious';
  switch (role) {
    case 'beat':
      return {
        pulse: [sweet(f.kickDensity, 0.15, 0.4, 0.75, 1.01), 8],
        backbeat: [mood === 'obscure' ? 0.6 + 0.4 * f.backbeat : f.backbeat, 10],
        hats: [sweet(f.hatDensity, 0.15 + ask, 0.3 + ask, 0.7 + ask, 0.95 + ask), 6],
        turn: [f.turn === 0.5 ? 0.5 : sweet(f.turn, 0.02, 0.15, 0.5, 0.8), 4],
        ghosts: [sweet(f.ghosts, -0.01, 0.1, 0.4, 0.7), 4],
        withBass: [f.bassLock, ctx.bass ? 12 : 0],
        groove: [sweet(f.kickSync, -0.01, 0, dark ? 0.5 : 0.35, 0.7), 4],
        doubt: [sweet(f.uncertain, -0.01, 0.05, 0.3, 0.55), 2],
      };
    case 'bass': {
      const t = 0.3 + ask;
      return {
        density: [sweet(f.density, t - 0.22, t - 0.1, t + 0.1, t + 0.25), 8],
        air: [sweet(f.rests, -0.01, 0.1, 0.55, 0.85), 3],
        groove: [sweet(f.sync, 0.05, 0.2, 0.6, 0.9), 4],
        kick: [f.kickLock, ctx.kick ? 18 : 0],
        ground: [f.downbeat, 9],
        tonic: [sweet(f.tonic, 0.1, 0.3, 0.75, 0.95), ctx.chords ? 3 : 7],
        harmony: [f.chordFit, ctx.chords ? 18 : 0],
        flow: [1 - clamp((f.movement - 0.8) / 0.5, 0, 1), 4],
        span: [sweet(f.range, -0.01, 0.2, 0.6, 0.9), 3],
        variety: [hyp ? 1 - clamp((f.repeat - 0.85) / 0.15, 0, 1) : sweet(f.repeat, -0.01, 0.1, 0.65, 0.95), 4],
        slides: [sweet(f.slides, -0.01, 0.05, 0.3, 0.5), 2],
        withMelody: [f.melodyFit, ctx.melody ? 18 : 0],
        doubt: [sweet(f.uncertain, -0.01, 0.03, 0.25, 0.5), 2],
      };
    }
    case 'chords':
      return {
        smooth: [f.smooth, 10],
        underMelody: [f.melodyFit, ctx.melody ? 14 : 0],
        bassRoot: [f.rootFit, ctx.bassRoots ? 12 : 0],
        open: [sweet(f.spread, 0.2, 0.35, 0.7, 0.95), 4],
        mud: [1 - f.low, 8],
        leadRoom: [f.leadRoom, ctx.lead ? 8 : 0],
        moving: [hyp ? sweet(f.changes, -0.01, 0, 0.5, 1.01) : sweet(f.changes, 0, 0.25, 1, 1.01), 4],
        rhythm: [sweet(f.hitsPerBar, -0.01, 0.1 + ask, 0.45 + ask, 0.8 + ask), 4],
        air: [sweet(f.rests, -0.01, 0, 0.5, 0.8), 3],
        doubt: [sweet(f.uncertain, -0.01, 0.05, 0.35, 0.6), 1],
      };
    case 'lead': {
      const t = 0.3 + ask;
      return {
        density: [sweet(f.density, t - 0.22, t - 0.1, t + 0.1, t + 0.25), 8],
        air: [sweet(f.rests, 0.1, 0.25, 0.65, 0.9), 6],
        groove: [sweet(f.sync, 0.1, 0.25, 0.7, 0.95), 3],
        harmony: [f.chordFit, ctx.chords || ctx.bassRoots ? 18 : 2],
        flow: [sweet(f.movement, 0.05, 0.2, 0.55, 0.9), 6],
        leaps: [1 - clamp((f.leaps - (dark ? 0.25 : 0.15)) / 0.3, 0, 1), 5],
        span: [sweet(f.range, 0.1, 0.25, 0.6, 0.9), 4],
        variety: [hyp ? sweet(f.repeat, -0.01, 0.1, 0.7, 0.95) : sweet(f.repeat, -0.01, 0.05, 0.4, 0.7), 4],
        motif: [ideaBack(f, hyp), 10],
        ending: [f.ending, 5],
        mud: [1 - f.bassRoom, 5],
        lengths: [sweet(f.lenVar, 0.05, 0.2, 0.7, 1.01), 3],
        register: [f.register, ctx.chords ? 18 : 0],
        doubt: [sweet(f.uncertain, -0.01, 0.03, 0.3, 0.55), 2],
      };
    }
    case 'bells': {
      const t = 0.18 + ask * 0.6;
      return {
        density: [sweet(f.density, t - 0.15, t - 0.07, t + 0.07, t + 0.18), 8],
        air: [sweet(f.rests, 0.25, 0.45, 0.9, 1.01), 5],
        harmony: [f.chordFit, ctx.chords || ctx.bassRoots ? 15 : 2],
        answer: [1 - f.leadClash, ctx.lead ? 20 : 0],
        above: [f.above, ctx.lead ? 10 : 0],
        register: [f.register, ctx.chords ? 10 : 0],
        flow: [sweet(f.movement, 0.05, 0.15, 0.6, 0.9), 3],
        span: [sweet(f.range, 0.05, 0.15, 0.55, 0.85), 3],
        motif: [ideaBack(f, true), 7],
        doubt: [sweet(f.uncertain, -0.01, 0.05, 0.4, 0.7), 2],
      };
    }
  }
}

// ------------------------------------------------------------------- taste

/** The user's taste for one part: a logistic model over its features, with the examples it learnt from. */
export interface PartTaste { v: 1; n: number; b: number; w: number[]; ex: { x: number[]; y: 0 | 1; k: number }[] }
export type Tastes = Record<Role, PartTaste>;

const ROLES: Role[] = ['beat', 'bass', 'chords', 'lead', 'bells'];
export const emptyTaste = (role: Role): PartTaste => ({ v: 1, n: 0, b: 0, w: FEATURES[role].map(() => 0), ex: [] });
export const emptyTastes = (): Tastes => Object.fromEntries(ROLES.map((r) => [r, emptyTaste(r)])) as Tastes;
export const vecOf = (role: Role, f: Features) => FEATURES[role].map((k) => f[k] ?? 0.5);
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const MAX_EX = 300;

export function tasteProbability(t: PartTaste, x: number[]): number {
  return sigmoid(t.b + t.w.reduce((a, w, i) => a + w * (x[i] ?? 0), 0));
}

/** Learn one verdict: `k` is how sure it is (a written part counts fully, a take rolled past a little). */
export function learn(t: PartTaste, x: number[], kept: boolean, k = 1): PartTaste {
  const ex = [...t.ex, { x, y: (kept ? 1 : 0) as 0 | 1, k }].slice(-MAX_EX);
  const w = [...t.w];
  let b = t.b;
  const lr = 0.25, l2 = 0.01;
  for (let epoch = 0; epoch < 12; epoch++) {
    for (const e of ex) {
      const err = (e.y - sigmoid(b + w.reduce((a, wi, i) => a + wi * e.x[i], 0))) * e.k;
      b += lr * err;
      for (let i = 0; i < w.length; i++) w[i] += lr * (err * e.x[i] - l2 * w[i]);
    }
  }
  return { v: 1, n: t.n + 1, b, w, ex };
}

const TASTE_KEY = 'groove.critic.tastes.v1';
const local = (): Storage | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage);

/** A vector saved before measures were added at the end of a role's list, filled up to the length of today's. */
const grown = (x: number[], dim: number, fill: number) => (x.length >= OLD_DIM_MIN && x.length < dim ? [...x, ...Array<number>(dim - x.length).fill(fill)] : x);
const OLD_DIM_MIN = 9;

export function loadTastes(storage: Pick<Storage, 'getItem'> | undefined = local()): Tastes {
  const out = emptyTastes();
  try {
    const raw = storage?.getItem(TASTE_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Tastes>) : {};
    for (const r of ROLES) {
      const t = saved[r];
      const dim = FEATURES[r].length;
      if (t && t.v === 1 && Array.isArray(t.w) && Array.isArray(t.ex) && grown(t.w, dim, 0).length === dim && t.w.every(Number.isFinite) && Number.isFinite(t.b) && Number.isFinite(t.n)) {
        const ex = t.ex.flatMap((e) => (Array.isArray(e.x) && (e.y === 0 || e.y === 1) && grown(e.x, dim, 0.5).length === dim ? [{ ...e, x: grown(e.x, dim, 0.5) }] : []));
        out[r] = { ...t, w: grown(t.w, dim, 0), ex: ex.slice(-MAX_EX) };
      }
    }
  } catch { /* a broken entry starts over */ }
  return out;
}
export function saveTastes(t: Tastes, storage: Pick<Storage, 'setItem'> | undefined = local()): void {
  try { storage?.setItem(TASTE_KEY, JSON.stringify(t)); } catch { /* private mode */ }
}

// ----------------------------------------------------------------- scoring

export interface Scored {
  /** 0..1 */
  score: number;
  prior: number;
  taste?: number;
  /** terms that helped and hurt most, keys of TERM_LABELS */
  good: string[];
  bad: string[];
}

export interface CriticContext { role: Role; ctx: SceneContext; key: Key; mood: MoodId; bars: number; density: number }

export function scorePart(c: CriticContext, f: Features, taste?: PartTaste | null): Scored {
  const terms = { ...priorTerms(c.role, f, c.ctx, c.mood, c.density), ...earTerms(c.role, f, c.mood) };
  let sw = 0, w = 0;
  for (const [s, wt] of Object.values(terms)) { sw += s * wt; w += wt; }
  const prior = w ? sw / w : 0;
  const ranked = Object.entries(terms).filter(([, [, wt]]) => wt > 0).map(([k, [s, wt]]) => ({ k, gain: (s - 0.5) * wt }));
  ranked.sort((a, b) => b.gain - a.gain);
  const good = ranked.filter((r) => r.gain > 0).slice(0, 2).map((r) => r.k);
  const bad = ranked.filter((r) => r.gain < 0).slice(-2).reverse().map((r) => r.k);
  if (!taste?.n) return { score: prior, prior, good, bad };
  const p = tasteProbability(taste, vecOf(c.role, f));
  // the taste's say grows with the verdicts, up to 60%
  const lambda = Math.min(0.6, taste.n / (taste.n + 30));
  return { score: prior * (1 - lambda) + p * lambda, prior, taste: p, good, bad };
}

// ----------------------------------------------------------------- ranking

/** A part's steps as a set of "step:pitch" (drums: "drum:step"), to compare takes and to judge written parts. */
export function signature(part: Part): string[] {
  if (isDrums(part)) return (['kick', 'snare', 'hat'] as const).flatMap((k) => part[k].map((h) => `${k}:${h.step}`));
  return part.flatMap((h) => h.notes.map((n) => `${h.step}:${n}`));
}

/** How alike two parts are: shared steps over all steps of either. */
export function likeness(a: Part, b: Part): number {
  const A = new Set(signature(a)), B = new Set(signature(b));
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / Math.max(1, new Set([...A, ...B]).size);
}

/** Too alike to be offered as two takes. Drum sets share their skeleton more often: there only near copies count. */
export const alike = (role: Role, a: Part, b: Part) => likeness(a, b) >= (role === 'beat' ? 0.85 : 0.6);

/** Where a take comes from: the generator, the phrase library (seeds.ts), counted habits (walk.ts). */
export type Source = 'made' | 'library' | 'walked';
const SOURCES: Source[] = ['made', 'library', 'walked'];

export interface RankedPart { source?: Source; seed: number; part: Part; features: Features; scored: Scored }

/** How far behind the best a take may be and still be offered for the sake of where it comes from. */
const NEAR = 0.2;
/** Takes this close to the best are as good as it to the ear: which of them is offered is drawn, not ranked. */
export const CLOSE = 0.1;
/** How much the draw leans to the better of them: a take this far behind another comes up e times less often. */
const LEAN = 0.05;
/** How many different takes the draw is made from. */
const POOL = 24;

/**
 * Make `count` takes of a part (seeds from `o.seed` on), and as many from the phrase library (seeds.ts), score each in
 * the scene and return `keep` that are not alike. The library is small, so the very best take is nearly always the same
 * one: what comes first is drawn from the takes close to the best, the better ones more often. `recent` (takes shown
 * lately) come after those not heard yet. Of several takes each source has its share, a third of the places, as far as
 * it has takes that are not much worse. Deterministic: the same options give the same takes.
 */
export function rankPart(role: Role, o: PartOptions, ctx: SceneContext, taste?: PartTaste | null, count = 120, keep = 6, recent: Part[] = []): RankedPart[] {
  const c: CriticContext = { role, ctx, key: o.key, mood: o.mood, bars: o.bars, density: o.density };
  const all: RankedPart[] = [];
  for (let i = 0; i < count; i++) {
    const seed = (o.seed + i * 7919) % 1_000_000;
    const takes: (Part | null)[] = [buildPart(role, { ...o, seed }, ctx)];
    // a shape asked for by name is the generator's; otherwise as many takes start from the phrase library, and as many lines are walked from counted habits
    if (o.style === 'auto') takes.push(seededPart(role, { ...o, seed }, ctx), walkPart(role, { ...o, seed }, ctx));
    for (const [from, part] of takes.entries()) {
      if (!part || (isDrums(part) ? !part.kick.length && !part.snare.length && !part.hat.length : !part.length)) continue;
      const features = partFeatures(role, part, ctx, o.key, o.bars);
      all.push({ source: SOURCES[from], seed, part, features, scored: scorePart(c, features, taste) });
    }
  }
  if (!all.length) return [];
  all.sort((a, b) => b.scored.score - a.scored.score || a.seed - b.seed);
  const unlike = (r: RankedPart, from: RankedPart[]) => !from.some((x) => alike(role, x.part, r.part));
  const best = all[0].scored.score;
  const close = (r: RankedPart) => r.scored.score >= best - CLOSE;
  // the best of every different idea: all that are close to the best, and further down only when they are too few
  const pool: RankedPart[] = [];
  for (const r of all) {
    if (pool.length >= (close(r) ? Math.max(POOL, keep) : keep)) break;
    if (unlike(r, pool)) pool.push(r);
  }

  // a weighted draw without putting back: the score plus noise of the right shape, sorted
  const rng = mulberry32(o.seed ^ 0x1d872b41);
  const drawn = pool.map((r) => ({
    r,
    late: (close(r) ? 0 : 2) + (recent.some((x) => alike(role, x, r.part)) ? 1 : 0),
    v: r.scored.score - (close(r) ? LEAN * Math.log(-Math.log(rng() || 1e-9)) : 0),
  }));
  drawn.sort((a, b) => a.late - b.late || b.v - a.v);
  const picked = drawn.slice(0, keep).map((x) => x.r);
  // The library's phrases are the strongest by the ear and would take nearly every place. A source short of its share gets
  // one from a source that has more, at a place drawn too; the first take is left as the draw had it.
  const share = Math.floor(keep / SOURCES.length);
  const held = (s?: Source) => picked.filter((r) => r.source === s).length;
  for (const s of SOURCES) {
    while (held(s) < share) {
      const spare = picked.flatMap((r, i) => (i && held(r.source) > share ? [i] : []));
      const next = all.find((r) => r.source === s && r.scored.score >= best - NEAR && unlike(r, picked) && !recent.some((x) => alike(role, x, r.part)));
      if (!next || (!spare.length && picked.length >= keep)) break;
      if (picked.length < keep) picked.push(next);
      else picked[spare[Math.floor(rng() * spare.length)]] = next;
    }
  }
  return picked;
}

// -------------------------------------------------------------- verdicts

/**
 * Verdicts without buttons, as for the acid critic: a written part goes into a ledger; later its clip is looked at
 * again. Untouched for a while: kept; played with but recognisable: edited (kept, less sure); gone, cleared or
 * written over: removed or replaced. Each verdict teaches that part's taste. A part is judged only in the project it was
 * written in (`project` is its id): while another one is open its verdict waits.
 */
export interface Entry { id: string; project: string | null; role: Role; scene: number; tracks: number[]; sig: string[]; x: number[]; at: number }
export type Verdict = 'pending' | 'kept' | 'edited' | 'removed' | 'replaced';
export const SETTLE_MS = 3 * 60_000;
export const EDITED_SHARE = 0.6;
const MAX_ENTRIES = 30;

export function record(ledger: Entry[], project: string | null, role: Role, scene: number, tracks: number[], part: Part, f: Features, now: number): Entry[] {
  const e: Entry = { id: `${now}-${scene}-${tracks.join('.')}`, project, role, scene, tracks: [...tracks], sig: signature(part), x: vecOf(role, f), at: now };
  return [...ledger, e].slice(-MAX_ENTRIES);
}

/** The signature of what the entry's tracks hold now, read the same way the written part was. */
function current(e: Entry, p: Project): string[] | null {
  const pt = p.patterns[e.scene];
  if (!pt || e.tracks.some((t) => !p.tracks[t])) return null;
  if (!e.tracks.some((t) => pt.has[t])) return null;
  if (e.role === 'beat') {
    return signature(gatherBeat(p, e.tracks, (t) => (pt.has[t] ? plainHits(pt.steps[t], Math.min(pt.trackLen[t] ?? pt.length, pt.length)) : [])));
  }
  const t = e.tracks[0];
  return signature(plainHits(pt.steps[t], Math.min(pt.trackLen[t] ?? pt.length, pt.length)));
}

export function judge(e: Entry, p: Project, now: number): Verdict {
  const cur = current(e, p);
  if (!cur || !cur.length) return 'removed';
  const written = new Set(e.sig);
  if (cur.length === e.sig.length && cur.every((x) => written.has(x))) return now - e.at >= SETTLE_MS ? 'kept' : 'pending';
  const shared = cur.filter((x) => written.has(x)).length;
  return shared / Math.max(e.sig.length, cur.length) >= EDITED_SHARE ? 'edited' : 'replaced';
}

export function lesson(v: Verdict): { kept: boolean; k: number } | null {
  switch (v) {
    case 'kept': return { kept: true, k: 1 };
    case 'edited': return { kept: true, k: 0.6 };
    case 'removed': return { kept: false, k: 1 };
    case 'replaced': return { kept: false, k: 0.8 };
    default: return null;
  }
}

/** Judge every entry of the open project (`p`, by its id); decided ones teach their part's taste and leave the ledger. */
export function settle(tastes: Tastes, ledger: Entry[], project: string | null, p: Project, now: number): { tastes: Tastes; ledger: Entry[]; decided: number } {
  const t: Tastes = { ...tastes };
  const rest: Entry[] = [];
  let decided = 0;
  for (const e of ledger) {
    const l = e.project === project ? lesson(judge(e, p, now)) : null;
    if (!l) { rest.push(e); continue; }
    if (e.x.length === FEATURES[e.role]?.length) t[e.role] = learn(t[e.role], e.x, l.kept, l.k);
    decided++;
  }
  return { tastes: t, ledger: rest, decided };
}

const LEDGER_KEY = 'groove.critic.ledger.v1';
/** An entry that does not say which project it is of (saved before they did) cannot be judged and is dropped. */
export function loadLedger(storage: Pick<Storage, 'getItem'> | undefined = local()): Entry[] {
  try {
    const raw = storage?.getItem(LEDGER_KEY);
    const a = raw ? (JSON.parse(raw) as Entry[]) : [];
    return Array.isArray(a) ? a.filter((e) => e && typeof e.project === 'string' && ROLES.includes(e.role) && Array.isArray(e.sig) && Array.isArray(e.x) && Array.isArray(e.tracks) && Number.isFinite(e.at)).map((e) => ({ ...e, x: grown(e.x, FEATURES[e.role].length, 0.5) })).slice(-MAX_ENTRIES) : [];
  } catch { return []; }
}
export function saveLedger(l: Entry[], storage: Pick<Storage, 'setItem'> | undefined = local()): void {
  try { storage?.setItem(LEDGER_KEY, JSON.stringify(l)); } catch { /* private mode */ }
}
