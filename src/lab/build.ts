import type { Key, Project, Step, TrackKind } from '../model';
import {
  chordsFromSteps, generateBass, harmonizeMelody, generateChords, generateDrums, generateMelody, harmonyOverBass, mulberry32, type BarChord, type DrumHits,
  type GenHit, type MoodId,
} from './generate';
import { RANGE } from './phrase';

/**
 * Building a track part by part, the way one usually does: the beat first, then the bass that locks to its
 * kick, chords on the bass line, a lead over the chords, and bells that answer the lead. Each part is
 * generated to fit the parts already in the scene, whatever order they were made in. Pure, so it is tested.
 */
export type Role = 'beat' | 'bass' | 'chords' | 'lead' | 'bells';
export const ORDER: Role[] = ['beat', 'bass', 'chords', 'lead', 'bells'];
export const ROLE_LABEL: Record<Role, string> = { beat: 'Beat', bass: 'Bass', chords: 'Chords', lead: 'Lead', bells: 'Bells' };
/** the track kind that plays a role ('beat' is the kick, snare and hat together) */
export const ROLE_KIND: Record<Role, TrackKind | 'beat'> = { beat: 'beat', bass: 'bass', chords: 'chord', lead: 'lead', bells: 'bell' };

const DRUMS = ['kick', 'snare', 'hat'] as const;
export const roleOf = (kind: TrackKind | 'beat'): Role | null =>
  kind === 'beat' || (DRUMS as readonly string[]).includes(kind) ? 'beat'
  : kind === 'bass' ? 'bass' : kind === 'chord' ? 'chords' : kind === 'lead' ? 'lead' : kind === 'bell' ? 'bells' : null;

/** The tracks a generated part for `track` is written to: the first kick, snare and hat together, or the track itself. */
export const genTracks = (p: Project, track: number): number[] =>
  roleOf(p.tracks[track]?.kind) === 'beat' ? DRUMS.flatMap((k) => { const t = p.tracks.findIndex((x) => x.kind === k); return t >= 0 ? [t] : []; }) : [track];

/** Clip length in steps → the bars a generated part spans (1, 2, 4 or 8). */
export type Bars = 1 | 2 | 4 | 8;
export const BARS: Bars[] = [1, 2, 4, 8];
export const barsFor = (steps: number): Bars => (steps >= 128 ? 8 : steps >= 64 ? 4 : steps >= 32 ? 2 : 1);

/** A track's clip in a scene, repeated to fill `bars` (a one-bar beat under a two-bar part plays twice). */
export function tiled(p: Project, scene: number, track: number, bars: number): Step[] | null {
  const pt = p.patterns[scene];
  if (!pt?.has[track]) return null;
  const len = Math.max(1, Math.min(pt.trackLen[track] ?? pt.length, pt.length));
  const row = pt.steps[track];
  return Array.from({ length: bars * 16 }, (_, i) => row[i % len]);
}

/** Steps as generated hits: what the preview plays and what the next part listens to. */
export const hitsOf = (row: Step[]): GenHit[] =>
  row.flatMap((s, step) => {
    if (!s?.on) return [];
    const h: GenHit = { step, notes: [...s.notes], vel: s.vel, len: s.len ?? 1 };
    if (s.slide) h.slide = true;
    if (s.prob < 1) h.prob = s.prob;
    if (s.ratchet > 1) h.ratchet = s.ratchet;
    if (s.nudge) h.nudge = s.nudge;
    if (s.every) h.every = [...s.every];
    return [h];
  });

/** What the parts already in a scene give the next one to fit. */
export interface SceneContext {
  /** kick steps of the first bar (sure hits only) */
  kick?: number[];
  /** the chord clip's notes per bar */
  chords?: number[][];
  /** the bass's root pitch class per bar (null where it is silent) */
  bassRoots?: (number | null)[];
  /** the bass's hits, for the critic to hear clashes */
  bass?: GenHit[];
  /** the melody chords and bass can be built under: the lead, else the bells */
  melody?: GenHit[];
  /** the lead's hits, for the bells to answer */
  lead?: GenHit[];
  /** roles the context came from */
  from: Role[];
}

const firstWith = (p: Project, scene: number, kinds: TrackKind[], skip: number[]) =>
  p.tracks.findIndex((t, i) => kinds.includes(t.kind) && !skip.includes(i) && !!p.patterns[scene]?.has[i]);

/** The root of each bar of a bass line: the note on the downbeat, else the lowest note of the bar. */
export function bassRoots(row: Step[], bars: number): (number | null)[] {
  return Array.from({ length: bars }, (_, b) => {
    const bar = row.slice(b * 16, b * 16 + 16);
    const down = bar.slice(0, 2).find((s) => s?.on && s.notes.length);
    if (down) return Math.min(...down.notes) % 12;
    const all = bar.filter((s) => s?.on && s.notes.length).flatMap((s) => s.notes);
    return all.length ? Math.min(...all) % 12 : null;
  });
}

/** Reads the parts of `scene` other than `skip` (the tracks being generated). */
export function sceneContext(p: Project, scene: number, bars: number, skip: number[] = []): SceneContext {
  const ctx: SceneContext = { from: [] };
  const kick = firstWith(p, scene, ['kick'], skip);
  if (kick >= 0) {
    const row = tiled(p, scene, kick, 1)!;
    const sure = row.flatMap((s, i) => (s?.on && s.prob >= 1 && !s.every ? [i] : []));
    if (sure.length) ctx.kick = sure;
  }
  if (DRUMS.some((k) => firstWith(p, scene, [k], skip) >= 0)) ctx.from.push('beat');
  const bass = firstWith(p, scene, ['bass'], skip);
  if (bass >= 0) {
    const row = tiled(p, scene, bass, bars)!;
    const roots = bassRoots(row, bars);
    if (roots.some((r) => r !== null)) { ctx.bassRoots = roots; ctx.bass = hitsOf(row); ctx.from.push('bass'); }
  }
  const chord = firstWith(p, scene, ['chord'], skip);
  if (chord >= 0) {
    const per = chordsFromSteps(tiled(p, scene, chord, bars)!, bars);
    if (per.some((x) => x.length)) { ctx.chords = per; ctx.from.push('chords'); }
  }
  const lead = firstWith(p, scene, ['lead'], skip);
  if (lead >= 0) {
    const hits = hitsOf(tiled(p, scene, lead, bars)!);
    if (hits.length) { ctx.lead = hits; ctx.melody = hits; ctx.from.push('lead'); }
  }
  if (!ctx.melody) {
    const bell = firstWith(p, scene, ['bell'], skip);
    const hits = bell >= 0 ? hitsOf(tiled(p, scene, bell, bars)!) : [];
    if (hits.length) { ctx.melody = hits; ctx.from.push('bells'); }
  }
  return ctx;
}

export interface PartOptions {
  key: Key;
  mood: MoodId;
  bars: number;
  density: number;
  seed: number;
  /** a shape of the role's generator, or 'auto' */
  style: string;
}

const BELL_SHAPES = ['arp', 'echo', 'fragments', 'ostinato'];

/**
 * The progression of the scene when there is no chord clip: chords found under the melody (on the bass's roots,
 * when there is a bass), else chords built on the bass, else none (the mood's own).
 */
export function sceneHarmony(o: Pick<PartOptions, 'key' | 'mood' | 'bars' | 'seed'>, ctx: SceneContext): BarChord[] | undefined {
  if (ctx.melody) return harmonizeMelody(o.key, o.mood, ctx.melody, o.bars, o.seed, ctx.bassRoots);
  if (ctx.bassRoots) return harmonyOverBass(o.key, o.mood, ctx.bassRoots, o.seed);
  return undefined;
}

/** The progression a melodic part leans on: the chord clip, else the scene's harmony, else the mood's own. */
function leanOn(o: PartOptions, ctx: SceneContext): { chords?: number[][]; harmony?: BarChord[] } {
  if (ctx.chords) return { chords: ctx.chords };
  const h = sceneHarmony(o, ctx);
  return h ? { harmony: h } : {};
}

/** One part, fitted to the scene. The beat comes back as a drum set, every other role as one line. */
export function buildPart(role: Role, o: PartOptions, ctx: SceneContext): GenHit[] | DrumHits {
  const base = { key: o.key, bars: o.bars, mood: o.mood, density: o.density, seed: o.seed, style: o.style };
  switch (role) {
    case 'beat':
      return generateDrums(base);
    case 'bass':
      // the bass follows the chords when they are there (else the chords under the melody), and locks to the kick
      return generateBass({ ...base, range: RANGE.bass, kickSteps: ctx.kick, expressive: true, ...(ctx.chords ? { chords: ctx.chords } : ctx.melody ? { harmony: harmonizeMelody(o.key, o.mood, ctx.melody, o.bars, o.seed) } : {}) });
    case 'chords': {
      // under the melody (on the bass's roots), or on the bass alone
      const h = sceneHarmony(o, ctx);
      return generateChords({ ...base, range: RANGE.chord, ...(h ? { harmony: h } : {}) });
    }
    case 'lead':
      // a lead written over bells keeps to the harmony found under them
      return generateMelody({ ...base, range: RANGE.lead, expressive: true, ...leanOn(o, ctx) });
    case 'bells': {
      const rng = mulberry32(o.seed ^ 0xbe11);
      const style = o.style === 'auto' ? BELL_SHAPES[Math.floor(rng() * BELL_SHAPES.length) % BELL_SHAPES.length] : o.style;
      const hits = generateMelody({ ...base, seed: o.seed ^ 0xbe11, style, range: RANGE.bell, density: o.density * 0.7, expressive: false, ...leanOn(o, ctx) });
      return ctx.lead ? answer(hits, ctx.lead) : hits;
    }
  }
}

/**
 * Bells that answer the lead instead of doubling it: notes that start where the lead starts one are left out,
 * so the bells fill the lead's gaps. At least two notes stay, so a busy lead still gets an answer.
 */
export function answer(bells: GenHit[], lead: GenHit[]): GenHit[] {
  const busy = new Set(lead.map((h) => h.step));
  const free = bells.filter((h) => !busy.has(h.step));
  if (free.length >= 2) return free;
  return [...free, ...bells.filter((h) => busy.has(h.step))].sort((a, b) => a.step - b.step).slice(0, Math.max(2, free.length));
}

/** Melody first: the lead, then chords and bass found under it, then the beat and the bells. */
export const MELODY_FIRST: Role[] = ['lead', 'chords', 'bass', 'beat', 'bells'];

/** The order a scene is built in: melody first when asked, or when it has a melody and no beat yet. */
export function orderFor(filled: Record<Role, boolean>, melodyFirst = false): Role[] {
  return melodyFirst || ((filled.lead || filled.bells) && !filled.beat) ? MELODY_FIRST : ORDER;
}

/**
 * The role to make next in this scene: the first one after `after` that has no clip yet. A scene that has a
 * melody but no beat is being built melody first, so the chords and the bass come next.
 */
export function nextRole(filled: Record<Role, boolean>, after?: Role, melodyFirst = false): Role | null {
  const order = orderFor(filled, melodyFirst);
  const from = after ? order.indexOf(after) + 1 : 0;
  return [...order.slice(from), ...order.slice(0, from)].find((r) => !filled[r] && r !== after) ?? null;
}

/** The clips of `tracks` in a scene as one loop to preview: as long as the longest (or `bars`), shorter ones repeat. */
export function loopOf(p: Project, scene: number, tracks: number[], bars = 1): { bars: number; parts: { track: number; hits: GenHit[] }[] } {
  const pt = p.patterns[scene];
  const lens = tracks.flatMap((t) => (pt?.has[t] ? [barsFor(Math.min(pt.trackLen[t] ?? pt.length, pt.length))] : []));
  const n = Math.max(bars, ...lens);
  return { bars: n, parts: tracks.flatMap((track) => { const row = tiled(p, scene, track, n); return row ? [{ track, hits: hitsOf(row) }] : []; }) };
}

/** A take repeated to fill `to` bars, to be heard over a longer part. */
export const repeatHits = (hits: GenHit[], bars: number, to: number): GenHit[] =>
  Array.from({ length: Math.max(1, Math.floor(to / bars)) }, (_, k) => hits.map((h) => ({ ...h, step: h.step + k * bars * 16 }))).flat();
