import { isMelodic, type Key, type Step, type TrackKind } from '../model';
import { contrasts, difference, mutate } from '../variation';
import { roleOf, type SceneContext } from './build';
import { tonalKey } from './corpus/phrase';
import { partFeatures, scorePart, type Part, type PartTaste } from './critic';
import { mulberry32, type DrumHits, type GenHit } from './generate';
import { hitsFromRow, rowFromHits } from './muse';
import { applyTechnique, techniquesFor, type TechContext, type Technique, type Voice } from './techniques';

/**
 * Develop: a clip taken further. Techniques are tried on it, alone and one after another, hundreds of times; what comes
 * out has to be new and still let the clip's idea be heard, and the critic, who hears the rest of the scene, keeps the
 * best that are unlike each other. Pure and seeded.
 */
export type Distance = 'near' | 'develop' | 'contrast';
export const DISTANCES: { id: Distance; label: string }[] = [
  { id: 'near', label: 'A detail' },
  { id: 'develop', label: 'Develop it' },
  { id: 'contrast', label: 'Contrast' },
];

export interface DevelopOptions {
  row: Step[];
  /** steps in the clip */
  n: number;
  kind: TrackKind;
  key: Key;
  /** the parts around it */
  ctx: SceneContext;
  /** for a drum: what the other drums play, so that it is heard as part of the beat */
  beat?: DrumHits;
  distance: Distance;
  count: number;
  seed: number;
  /** each from the one before, not from the clip */
  chain?: boolean;
  taste?: PartTaste | null;
}
/** `moves`: labels (English sources) of what was done. */
export interface Developed { row: Step[]; moves: string[] }

/** How far from the clip a variation may be (`difference`), and how much of its idea has to be left. */
const WINDOW: Record<Exclude<Distance, 'contrast'>, { least: number; most: number; kin: number }> = {
  near: { least: 0.01, most: 0.3, kin: 0.5 },
  develop: { least: 0.12, most: 0.7, kin: 0.35 },
};
const TRIES = 220;
const MIND = 'nostalgic' as const;

const voiceOf = (kind: TrackKind): Voice | null =>
  kind === 'bass' ? 'bass' : kind === 'chord' ? 'chords' : kind === 'lead' || kind === 'bell' ? 'line' : kind === 'sampler' ? null : kind;
const pick = <T>(rng: () => number, xs: T[]): T => xs[Math.floor(rng() * xs.length) % xs.length];
const pc = (n: number) => ((n % 12) + 12) % 12;

/**
 * How much of the idea of `a` is heard in `b`, 0..1, wherever it moved to: the pairs of neighbouring notes (how far apart
 * in time, which way and how far in pitch) that come back.
 */
export function kinship(a: GenHit[], b: GenHit[]): number {
  const cells = (hits: GenHit[]) => hits.slice(1).map((h, i) => {
    const d = h.notes.length ? Math.max(...h.notes) - Math.max(...hits[i].notes) : 0;
    return `${h.step - hits[i].step}:${Math.sign(d) * Math.ceil(Math.abs(d) / 2)}`;
  });
  const have = new Set(cells(b));
  const want = [...new Set(cells(a))];
  return want.length ? want.filter((x) => have.has(x)).length / want.length : 1;
}

/** The score of a row where it stands: 0..1, the same critic that picks generated parts. */
export function judgeRow(o: Pick<DevelopOptions, 'n' | 'kind' | 'key' | 'ctx' | 'beat' | 'taste' | 'row'>): (row: Step[]) => number {
  const role = roleOf(o.kind);
  if (!role) return () => 0.5;
  const bars = Math.max(1, Math.ceil(o.n / 16));
  const key = tonalKey(o.key);
  // the clip's own busyness is the one to aim at
  const own = o.row.slice(0, o.n).filter((s) => s.on).length / Math.max(1, o.n);
  const density = Math.min(1, Math.max(0, 0.6 + (own - 0.3) / 0.25));
  return (row) => {
    const hits = hitsFromRow(row, o.n);
    let part: Part = hits;
    if (role === 'beat') {
      const v = o.kind as keyof DrumHits;
      const taken = new Set(hits.map((h) => h.step));
      part = { kick: [], snare: [], hat: [], ...o.beat, [v]: [...hits, ...(o.beat?.[v] ?? []).filter((h) => !taken.has(h.step))].sort((a, b) => a.step - b.step) };
    }
    return scorePart({ role, ctx: o.ctx, key, mood: MIND, bars, density }, partFeatures(role, part, o.ctx, key, bars), o.taste).score;
  };
}

/** The clip's steps with new hits: a step that stays keeps everything it had, and what is past the clip is left alone. */
function written(src: Step[], hits: GenHit[], n: number): Step[] {
  const fresh = rowFromHits(hits, n);
  return src.map((s, i) => {
    if (i >= n) return { ...s, notes: [...s.notes] };
    const f = fresh[i];
    return s.on && f.on ? { ...s, notes: f.notes, vel: f.vel, len: f.len, ratchet: f.ratchet } : f;
  });
}

export function develop(o: DevelopOptions): Developed[] {
  const n = Math.min(o.n, o.row.length);
  const voice = voiceOf(o.kind);
  const melodic = isMelodic(o.kind);
  const rng = mulberry32(o.seed);
  const key = tonalKey(o.key);
  const far = (src: Step[], count: number, chain = false): Developed[] =>
    contrasts(src, n, count, rng, o.key, o.kind, chain, voice ? judgeRow({ ...o, n }) : undefined).map((row) => ({ row, moves: ['the same notes, a new part'] }));
  if (!voice || o.distance === 'contrast' || !o.row.slice(0, n).some((s) => s.on)) return far(o.row, o.count, o.chain);

  const judge = judgeRow({ ...o, n });
  const win = WINDOW[o.distance];
  const small = o.distance === 'near';
  const bars = Math.max(1, Math.ceil(n / 16));
  const all = techniquesFor(voice, small);
  const out: Developed[] = [];
  const used = new Map<string, number>();
  while (out.length < o.count) {
    const src = o.chain && out.length ? out[out.length - 1].row : o.row;
    const hits = hitsFromRow(src, n);
    const chords = o.ctx.chords?.some((c) => c.length) ? o.ctx.chords.map((c) => c.map(pc))
      : voice === 'chords' ? Array.from({ length: bars }, (_, b) => ([...hits].reverse().find((h) => h.step <= b * 16) ?? hits[0]).notes.map(pc)) : null;
    const c: TechContext = { key, total: n, rng, chords };
    let best: { d: Developed; ids: string[]; v: number } | null = null;
    for (let t = 0; t < TRIES; t++) {
      const times = small ? 1 : 1 + Math.floor(rng() * 3);
      let now = hits;
      const did: Technique[] = [];
      for (let k = 0; k < times; k++) {
        const tech = pick(rng, all);
        if (did.includes(tech)) continue;
        const next = applyTechnique(tech, voice, now, c);
        if (next) { now = next; did.push(tech); }
      }
      let row = written(src, now, n);
      const moves = did.map((x) => x.label);
      // a clip too short for a technique still gets its one small change
      if (!did.length) {
        if (!small && t < TRIES / 2) continue;
        if (!small && best) break;
        row = mutate(src, n, 'any', rng, key, melodic).row;
        moves.push('one small change');
      }
      const d = difference(src, row, n, melodic);
      const played = small && d < win.least && now.some((h, i) => h.vel !== hits[i]?.vel || h.ratchet !== hits[i]?.ratchet);
      if ((d < win.least && !played) || d > win.most || kinship(hits, hitsFromRow(row, n)) < win.kin) continue;
      const apart = Math.min(...[o.row, ...out.map((x) => x.row)].map((x) => difference(x, row, n, melodic)), 1);
      const same = [o.row, ...out.map((x) => x.row)].some((x) => JSON.stringify(x) === JSON.stringify(row));
      if (same) continue;
      // unlike what is already there, and by other means
      const ids = did.length ? did.map((x) => x.id) : ['small'];
      const v = judge(row) + 0.25 * Math.min(0.3, apart) - 0.05 * ids.reduce((a, id) => a + (used.get(id) ?? 0), 0);
      if (!best || v > best.v) best = { d: { row, moves }, ids, v };
    }
    if (!best) { out.push(...far(src, 1)); continue; }
    out.push(best.d);
    for (const id of best.ids) used.set(id, (used.get(id) ?? 0) + 1);
  }
  return out.slice(0, o.count);
}
