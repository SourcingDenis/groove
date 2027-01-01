import { findParam, denorm, norm, storedValue } from './automation';
import { trackLength } from './engine/sequencer';
import { hitsOf, roleOf, sceneContext, tiled } from './lab/build';
import { develop } from './lab/develop';
import { mulberry32 } from './lab/generate';
import { gatherBeat } from './lab/kit';
import { denserRow, sparserRow } from './live/change';
import { blend, freeScene, GAP, type Place, placesOf, sceneState } from './map';
import { emptyStep, isMelodic, type Pattern, type Project, type Step, type Track } from './model';
import { guessKey } from './notes';
import { freeName } from './place';
import { beatTracks } from './tracks';

/**
 * Four places around one: a loop becomes a map to walk on. Bare to the left and fuller to the right, darker below, and above it
 * the same notes as a new part. Pure and seeded; the store writes them into empty scenes.
 */
export type Neighbour = 'bare' | 'denser' | 'darker' | 'contrast';
export const NEIGHBOURS: Neighbour[] = ['bare', 'denser', 'darker', 'contrast'];

const clear = (pt: Pattern, t: number) => {
  pt.steps[t] = pt.steps[t].map(emptyStep);
  pt.has[t] = false;
  if (pt.auto) pt.auto = pt.auto.filter((e) => e.track !== t);
};
const put = (pt: Pattern, t: number, row: Step[]) => { pt.steps[t] = [...row, ...pt.steps[t].slice(row.length)]; };

/** A knob moved for the whole scene: its curve as it is, further up or down, or one point where it had none. */
function turn(pt: Pattern, track: Track, t: number, param: string, to: (v: number) => number) {
  const d = findParam(track, param);
  const own = storedValue(track, param);
  if (!d || own === undefined) return;
  const e = pt.auto?.find((x) => x.track === t && x.param === param);
  const v = (x: number) => denorm(d, norm(d, to(x)));
  if (e) for (const q of e.points) q.v = v(q.v);
  else if (v(own) !== denorm(d, norm(d, own))) pt.auto = [...(pt.auto ?? []), { track: t, param, points: [{ t: 0, v: v(own) }] }];
}

/** What is left when most is taken away: the kick, a hat and the bass, or the chords where there is no bass. */
function bare(p: Project, pt: Pattern): boolean {
  const own = p.tracks.flatMap((_, t) => (pt.has[t] ? [t] : []));
  const first = (kind: Track['kind']) => own.find((t) => p.tracks[t].kind === kind);
  const keep = [first('kick'), first('hat'), first('bass') ?? first('chord')].filter((t) => t !== undefined);
  if (!keep.length) keep.push(own[0]);
  const thin = keep.length === own.length ? own : keep.filter((t) => p.tracks[t].kind === 'hat');
  let changed = keep.length < own.length;
  for (const t of own) {
    if (!keep.includes(t)) { clear(pt, t); continue; }
    const row = thin.includes(t) ? sparserRow(pt.steps[t], trackLength(pt, t), p.tracks[t].kind) : null;
    if (row) { put(pt, t, row); changed = true; }
  }
  return changed;
}

function denser(p: Project, pt: Pattern, rng: () => number): boolean {
  let changed = false;
  p.tracks.forEach((track, t) => {
    const row = pt.has[t] ? denserRow(pt.steps[t], trackLength(pt, t), track.kind, rng) : null;
    if (row) { put(pt, t, row); changed = true; }
  });
  return changed;
}

/** The same notes behind a curtain: less top, quieter hats, more room. */
function darker(p: Project, pt: Pattern): boolean {
  p.tracks.forEach((track, t) => {
    if (!pt.has[t] || track.kind === 'kick') return;
    turn(pt, track, t, 'tone', (v) => v * 0.35);
    if (track.kind === 'hat') turn(pt, track, t, 'vol', (v) => v - 6);
    if (track.kind !== 'bass' && track.kind !== 'hat') turn(pt, track, t, 'sendB', (v) => v + 0.18);
  });
  return !!pt.auto?.length;
}

/** The same notes as a new part, over a beat taken further; a little brighter. */
function contrast(p: Project, scene: number, pt: Pattern, seed: number): boolean {
  // every part is written to the ones that are there already
  const now: Project = { ...p, patterns: p.patterns.map((x, s) => (s === scene ? pt : x)) };
  const notes = (t: number) => (pt.has[t] ? pt.steps[t].slice(0, trackLength(pt, t)).flatMap((s) => (s.on ? s.notes : [])) : []);
  const tonal = p.tracks.flatMap((t, i) => (isMelodic(t.kind) ? [i] : [])).sort((a, b) => +(p.tracks[b].kind === 'bass') - +(p.tracks[a].kind === 'bass'));
  const key = p.key.scale === 'chromatic' ? guessKey(tonal.flatMap(notes), p.key) : p.key;
  let changed = false;
  p.tracks.forEach((track, t) => {
    if (!pt.has[t] || track.kind === 'kick' || track.kind === 'sampler') return;
    const n = trackLength(pt, t);
    const bars = Math.max(1, Math.ceil(n / 16));
    const others = beatTracks(p.tracks).filter((x) => x !== t && pt.has[x]);
    const beat = roleOf(track.kind) === 'beat' ? gatherBeat(now, others, (x) => hitsOf(tiled(now, scene, x, bars) ?? [])) : undefined;
    const [made] = develop({ row: pt.steps[t], n, kind: track.kind, key, ctx: sceneContext(now, scene, bars, [t]), beat, distance: isMelodic(track.kind) ? 'contrast' : 'develop', count: 1, seed: seed + t });
    if (made) { put(pt, t, made.row.slice(0, n)); changed = true; }
    if (isMelodic(track.kind) && track.kind !== 'bass') turn(pt, track, t, 'tone', (v) => v + (1 - v) * 0.5);
  });
  return changed;
}

const WAY: Record<Neighbour, number> = { bare: 180, denser: 0, darker: -90, contrast: 90 };
/** how far from it they lie */
const FAR = [0.27, 0.31];

/** The free spot nearest to where a neighbour belongs: around the place, or, in a crowd, wherever there is room. */
function spot(places: Pick<Place, 'x' | 'y'>[], from: Pick<Place, 'x' | 'y'>, way: number): [number, number] {
  const free = (x: number, y: number) => places.every((q) => Math.abs(q.x - x) >= GAP[0] || Math.abs(q.y - y) >= GAP[1]);
  let edge: [number, number] | null = null;
  for (const turned of [0, 25, -25, 50, -50, 75, -75, 100, -100, 130, -130, 160, -160, 180]) for (const by of [1, 0.75, 1.4]) {
    const a = ((way + turned) * Math.PI) / 180;
    const x = from.x + Math.cos(a) * FAR[0] * by, y = from.y + Math.sin(a) * FAR[1] * by;
    if (x < 0.06 || x > 0.94 || y < 0.06 || y > 0.94) continue;
    const at: [number, number] = [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
    if (free(x, y)) return at;
    edge ??= at;
  }
  const a = (way * Math.PI) / 180;
  const want = [from.x + Math.cos(a) * FAR[0], from.y + Math.sin(a) * FAR[1]];
  let best: [number, number] | null = null;
  let near = Infinity;
  for (let i = 0; i <= 44; i++) for (let j = 0; j <= 44; j++) {
    const at: [number, number] = [(6 + i * 2) / 100, (6 + j * 2) / 100];
    const d = Math.hypot(at[0] - want[0], at[1] - want[1]);
    if (d < near && free(...at)) { near = d; best = at; }
  }
  return best ?? edge ?? [from.x, from.y];
}

/** The places around `scene`, each written into an empty scene. A number: that many scenes have to be emptied first. */
export function neighbours(p: Project, scene: number, seed: number, names: Record<Neighbour, string>): { scene: number; pattern: Pattern }[] | number {
  const places = placesOf(p);
  const me = places.find((q) => q.scene === scene);
  if (!me) return [];
  const state = sceneState(p, scene);
  const make: Record<Neighbour, (pt: Pattern) => boolean> = {
    bare: (pt) => bare(p, pt),
    denser: (pt) => denser(p, pt, mulberry32(seed)),
    darker: (pt) => darker(p, pt),
    contrast: (pt) => contrast(p, scene, pt, seed),
  };
  const made = NEIGHBOURS.flatMap((id) => {
    const pattern = blend(p, [{ state, w: 1 }], state, names[id]);
    return make[id](pattern) ? [{ id, pattern }] : [];
  });
  const patterns = [...p.patterns];
  const out: { scene: number; pattern: Pattern }[] = [];
  for (const { id, pattern } of made) {
    const to = freeScene({ patterns, arr: p.arr });
    if (to < 0) continue;
    pattern.at = spot(places, me, WAY[id]);
    places.push({ ...me, x: pattern.at[0], y: pattern.at[1] });
    if (!pattern.auto?.length) delete pattern.auto;
    pattern.name = freeName(patterns, names[id]);
    patterns[to] = pattern;
    out.push({ scene: to, pattern });
  }
  return out.length < made.length ? made.length - out.length : out;
}

/** A project with one place as a map to walk on at once: its neighbours already stand around it. With more places, or none, it is left as it is. */
export function withNeighbours(p: Project, seed: number, names: Record<Neighbour, string>): Project {
  const places = placesOf(p);
  const made = places.length === 1 && places[0].scene >= 0 ? neighbours(p, places[0].scene, seed, names) : [];
  if (typeof made === 'number' || !made.length) return p;
  const patterns = [...p.patterns];
  for (const { scene, pattern } of made) patterns[scene] = pattern;
  return { ...p, patterns };
}
