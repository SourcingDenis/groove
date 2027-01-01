import { PUMP_SHAPES, shapeId } from './pump';
import { DEVICE_DEFS, formatParam } from './devices';
import { setTimbre } from './timbre';
import { EFFECTS, MIX, same, SOUND } from './history';
import { emptyPattern, ensureRows, MACROS, migrate, STEPS, type Pattern, type Project, type Step, type Track } from './model';
import { compact, expand, type CompactProject } from './projects';
import { RIDES } from './map';
import { getPreset } from './presets';
import { moveTrack, removeTrack } from './tracks';

/**
 * Versions of a beat that stay: named points one can go back to, go on from in two directions, compare and join.
 * A beat is compared by its parts (a clip of a track, a sound, a mix, the song…), so two versions made from the same one
 * come together by themselves wherever only one of them was changed. Pure; `store/persist.ts` keeps them.
 */

export interface Version {
  id: string;
  name: string;
  /** ms since epoch */
  at: number;
  /** what it was made from; two when it joined two versions */
  parents: string[];
  data: CompactProject;
}
/** Versions in the order they were made (a parent always comes before its children) and the one the open beat goes on from. */
export interface VersionLog { head: string | null; list: Version[] }

export const emptyLog = (): VersionLog => ({ head: null, list: [] });
export const versionOf = (log: VersionLog, id: string | null): Version | undefined => log.list.find((v) => v.id === id);

/** The beat of a version, a copy of its own. */
export function projectOf(v: Version): Project {
  const p = expand(JSON.parse(JSON.stringify(v.data)) as CompactProject);
  // a version may be older than the app
  return migrate(p) ?? p;
}

export function commit(log: VersionLog, v: { id: string; name: string; at: number; project: Project; parents?: string[]; stay?: boolean }): VersionLog {
  const parents = v.parents ?? (log.head ? [log.head] : []);
  const made: Version = { id: v.id, name: v.name, at: v.at, parents, data: JSON.parse(JSON.stringify(compact(v.project))) as CompactProject };
  return { head: v.stay ? log.head : v.id, list: [...log.list, made] };
}

/**
 * Makes sure `project` is a version and the one to go on from: the one that is the same already, or a new one.
 * Undo may have led to a version made earlier, so the head is looked at first and then all of them, the last made first.
 */
export function keep(log: VersionLog, v: { id: string; name: string; at: number; project: Project }): VersionLog {
  const at = findSame(log, v.project);
  return at ? { ...log, head: at.id } : commit(log, v);
}
export function findSame(log: VersionLog, project: Project): Version | undefined {
  const head = versionOf(log, log.head);
  return [...(head ? [head] : []), ...[...log.list].reverse()].find((x) => sameBeat(projectOf(x), project));
}

export const renameVersion = (log: VersionLog, id: string, name: string): VersionLog =>
  ({ ...log, list: log.list.map((v) => (v.id === id && name.trim() ? { ...v, name: name.trim().slice(0, 60) } : v)) });

/** Takes a version out; what was made from it goes on from what it was made from. */
export function dropVersion(log: VersionLog, id: string): VersionLog {
  const gone = versionOf(log, id);
  if (!gone) return log;
  const list = log.list.filter((v) => v.id !== id)
    .map((v) => (v.parents.includes(id) ? { ...v, parents: [...new Set(v.parents.flatMap((x) => (x === id ? gone.parents : [x])))] } : v));
  return { head: log.head === id ? gone.parents[0] ?? null : log.head, list };
}

function ancestors(log: VersionLog, id: string): Set<string> {
  const out = new Set<string>();
  const todo = [id];
  while (todo.length) {
    const x = todo.pop()!;
    const v = out.has(x) ? undefined : versionOf(log, x);
    if (!v) continue;
    out.add(x);
    todo.push(...v.parents);
  }
  return out;
}

/** The last version both come from (one of the two when the other was made from it); undefined when they have nothing in common. */
export function commonAncestor(log: VersionLog, a: string, b: string): Version | undefined {
  const x = ancestors(log, a);
  const y = ancestors(log, b);
  // made later than any other common one, so it cannot be behind another of them
  return [...log.list].reverse().find((v) => x.has(v.id) && y.has(v.id));
}

/** For the drawing: which column each version stands in (the first child goes on in its parent's column). */
export function lanes(log: VersionLog): Map<string, number> {
  const out = new Map<string, number>();
  const tips: (string | null)[] = [];
  for (const v of log.list) {
    let lane = tips.findIndex((t) => t !== null && t === v.parents[0]);
    if (lane < 0) lane = tips.length;
    tips[lane] = v.id;
    out.set(v.id, lane);
  }
  return out;
}

// --- the parts of a beat ---

export type Part =
  | { kind: 'clip'; track: number; scene: number }
  | { kind: 'sound' | 'effects' | 'mix' | 'name' | 'track'; track: number }
  | { kind: 'scene'; scene: number }
  | { kind: 'song' | 'tempo' | 'swing' | 'key' | 'master' };

export const partId = (x: Part) => [x.kind, 'track' in x ? x.track : '', 'scene' in x ? x.scene : ''].join(':');

const pick = (o: object, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, (o as Record<string, unknown>)[k]]));
const KEYS = {
  sound: [...SOUND, 'sampleName'],
  effects: EFFECTS,
  mix: [...MIX, 'pin'],
  name: ['name', 'color'],
  scene: ['name', 'length', 'at', 'between'],
  song: ['arr', 'marks', 'arrLoop'],
  tempo: ['bpm'],
  swing: ['swing'],
  key: ['key'],
  master: ['master', 'glue', 'pump', 'duckRelease'],
} as const;

const loopOf = (pt: Pattern, t: number) => Math.max(1, Math.min(pt.trackLen[t] ?? pt.length, pt.length));
const played = (pt: Pattern, t: number): [number, Step][] =>
  pt.steps[t].slice(0, loopOf(pt, t)).flatMap((s, i) => (s.on ? [[i, s] as [number, Step]] : []));

/** What is compared; null = nothing there (an empty slot is the same whatever its length). */
function valueOf(p: Project, x: Part): unknown {
  switch (x.kind) {
    case 'clip': {
      const pt = p.patterns[x.scene];
      const steps = played(pt, x.track);
      if (!pt.has[x.track] && !steps.length) return null;
      const auto = (pt.auto ?? []).filter((e) => e.track === x.track).map(({ param, points }) => ({ param, points })).sort((a, b) => (a.param < b.param ? -1 : 1));
      return { has: pt.has[x.track], len: loopOf(pt, x.track), steps, auto, follow: pt.follow?.[x.track] ?? null, timbre: pt.timbre?.[x.track] ?? null };
    }
    case 'scene': return pick(p.patterns[x.scene], KEYS.scene);
    case 'song': return { arr: [...p.arr].sort((a, b) => a.track - b.track || a.start - b.start), marks: p.marks ?? [], arrLoop: p.arrLoop ?? null };
    case 'sound': case 'effects': case 'mix': case 'name': return pick(p.tracks[x.track], KEYS[x.kind]);
    case 'track': return null;
    default: return pick(p, KEYS[x.kind]);
  }
}

/** Puts part `x` of `from` into `p`, which has the same tracks and scenes. `p` is changed; nothing is shared. */
function put(p: Project, from: Project, x: Part) {
  const take = (to: object, src: object, keys: readonly string[]) => {
    for (const k of keys) {
      const v = (src as Record<string, unknown>)[k];
      if (v === undefined) delete (to as Record<string, unknown>)[k];
      else (to as Record<string, unknown>)[k] = structuredClone(v);
    }
  };
  switch (x.kind) {
    case 'clip': {
      const a = p.patterns[x.scene];
      const b = from.patterns[x.scene];
      a.steps[x.track] = structuredClone(b.steps[x.track]);
      a.trackLen[x.track] = b.trackLen[x.track];
      a.has[x.track] = b.has[x.track];
      const auto = [...(a.auto ?? []).filter((e) => e.track !== x.track), ...structuredClone((b.auto ?? []).filter((e) => e.track === x.track))];
      if (auto.length) a.auto = auto; else delete a.auto;
      const follow = p.tracks.map((_, t) => (t === x.track ? b : a).follow?.[t] ?? null);
      if (follow.some(Boolean)) a.follow = structuredClone(follow); else delete a.follow;
      setTimbre(a, x.track, structuredClone(b.timbre?.[x.track] ?? null), p.tracks.length);
      return;
    }
    case 'scene': return take(p.patterns[x.scene], from.patterns[x.scene], KEYS.scene);
    case 'sound': case 'effects': case 'mix': case 'name': return take(p.tracks[x.track], from.tracks[x.track], KEYS[x.kind]);
    case 'track': {
      p.tracks[x.track] = structuredClone(from.tracks[x.track]);
      p.patterns.forEach((_, scene) => put(p, from, { kind: 'clip', track: x.track, scene }));
      p.arr = [...p.arr.filter((b) => b.track !== x.track), ...structuredClone(from.arr.filter((b) => b.track === x.track))];
      return;
    }
    default: take(p, from, KEYS[x.kind]);
  }
}

// --- the same tracks in the same places ---

interface Lined { p: Project; there: boolean[] }

/** Which of `have` is each of `want`: by kind and name, then what is left by kind. -1: none of them. */
function matchTracks(want: Track[], have: Track[]): number[] {
  const free = new Set(have.map((_, i) => i));
  const out = want.map(() => -1);
  for (const ok of [(a: Track, b: Track) => a.kind === b.kind && a.name === b.name, (a: Track, b: Track) => a.kind === b.kind]) {
    want.forEach((w, i) => {
      if (out[i] >= 0) return;
      const j = [...free].find((k) => ok(w, have[k]));
      if (j !== undefined) { out[i] = j; free.delete(j); }
    });
  }
  return out;
}

/** An empty place for a track this version does not have. */
function addAbsent(p: Project, t: Track) {
  p.tracks.push(structuredClone(t));
  for (const pt of p.patterns) {
    pt.steps.push(emptyPattern('', 1, Math.max(pt.length, STEPS)).steps[0]);
    pt.trackLen.push(pt.length);
    pt.has.push(false);
    pt.follow?.push(null);
    pt.timbre?.push(null);
  }
  for (const m of p.muteScenes) if (m) { m.muted.push(false); m.solo.push(false); }
}

/** The versions with their tracks lined up: the first one's order, then what only the others have. Copies. */
function lineUp(list: Project[]): Lined[] {
  const all = list.map((p) => structuredClone(p));
  const tracks: Track[] = [];
  const places = all.map((p) => {
    const at = matchTracks(tracks, p.tracks);
    p.tracks.forEach((t, i) => { if (!at.includes(i)) { tracks.push(t); at.push(i); } });
    return at;
  });
  const scenes = Math.max(...all.map((p) => p.patterns.length));
  return all.map((p, k) => {
    while (p.patterns.length < scenes) p.patterns.push(emptyPattern(all.find((q) => q.patterns[p.patterns.length])!.patterns[p.patterns.length].name, p.tracks.length));
    const there = tracks.map((_, i) => (places[k][i] ?? -1) >= 0);
    const kept = places[k].filter((i) => i >= 0);
    // the tracks it has, in the common order; then the empty places, each moved to where it belongs
    const now = p.tracks.map((_, i) => i);
    kept.forEach((old, to) => {
      const from = now.indexOf(old);
      if (from !== to) { moveTrack(p, from, to); now.splice(to, 0, now.splice(from, 1)[0]); }
    });
    there.forEach((has, i) => { if (!has) { addAbsent(p, tracks[i]); moveTrack(p, p.tracks.length - 1, i); } });
    return { p, there };
  });
}

function partsOf(p: Project): Part[] {
  const tracks = p.tracks.map((_, track) => track);
  const scenes = p.patterns.map((_, scene) => scene);
  return [
    ...(['tempo', 'swing', 'key', 'song'] as const).map((kind) => ({ kind })),
    ...tracks.map((track) => ({ kind: 'track' as const, track })),
    ...scenes.map((scene) => ({ kind: 'scene' as const, scene })),
    ...tracks.flatMap((track) => scenes.map((scene) => ({ kind: 'clip' as const, track, scene }))),
    ...tracks.flatMap((track) => (['sound', 'effects', 'mix', 'name'] as const).map((kind) => ({ kind, track }))),
    { kind: 'master' as const },
  ];
}

/** Everything about one track, for a track that only one side has. */
const wholeTrack = (p: Project, track: number) => [
  ...(['sound', 'effects', 'mix'] as const).map((kind) => valueOf(p, { kind, track })),
  ...p.patterns.map((_, scene) => valueOf(p, { kind: 'clip', track, scene })),
];

// --- comparing ---

/** Notes that came, went, changed (louder, longer…) or moved to another step or pitch. */
export interface NoteDelta { added: number; removed: number; changed: number; moved: number }
export interface ValueChange { label: string; /** which of several alike bands */ band?: number; from: string; to: string }
export interface Difference {
  part: Part;
  /** the track or scene it is about, by name */
  track: string;
  scene: string;
  notes?: NoteDelta;
  values: ValueChange[];
  /** a track that only one side has */
  only?: 'a' | 'b';
}

/** How far a note may have gone (steps) and still be the same note. */
const MOVED = 4;

export function noteDelta(a: Pattern, b: Pattern, track: number): NoteDelta {
  const notes = (pt: Pattern) => new Map(played(pt, track).flatMap(([at, s]) => (s.notes.length ? s.notes : [0]).map((key) => [`${at}:${key}`, { at, key, s: { ...s, notes: [] } }] as const)));
  const x = notes(a);
  const y = notes(b);
  const changed = [...x].filter(([k, n]) => y.has(k) && !same(n.s, y.get(k)!.s)).length;
  const gone = [...x].filter(([k]) => !y.has(k)).map(([, n]) => n);
  const come = [...y].filter(([k]) => !x.has(k)).map(([, n]) => n);
  let moved = 0;
  for (const n of [...gone]) {
    const near = come.filter((m) => (m.key === n.key && Math.abs(m.at - n.at) <= MOVED) || m.at === n.at)
      .sort((p, q) => Math.abs(p.at - n.at) - Math.abs(q.at - n.at))[0];
    if (!near) continue;
    moved++;
    come.splice(come.indexOf(near), 1);
    gone.splice(gone.indexOf(n), 1);
  }
  return { added: come.length, removed: gone.length, changed, moved };
}

const n2 = (v: number) => String(Math.round(v * 100) / 100);
const db = (v: number) => (v <= -60 ? '−∞ dB' : `${n2(v)} dB`);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const spot = (pt: Pattern) => (pt.at ? pt.at.map(pct).join(' × ') : '—');
const ride = (pt: Pattern) => (pt.between ? RIDES[pt.between.shape].label : '—');

function values(a: Project, b: Project, x: Part): ValueChange[] {
  const out: ValueChange[] = [];
  const add = (label: string, from: string, to: string, band?: number) => { if (from !== to) out.push(band ? { label, band, from, to } : { label, from, to }); };
  if (x.kind === 'tempo') add('Tempo', `${n2(a.bpm)} BPM`, `${n2(b.bpm)} BPM`);
  if (x.kind === 'swing') add('Swing', pct(a.swing), pct(b.swing));
  if (x.kind === 'master') { add('Volume', db(a.master), db(b.master)); }
  if (x.kind === 'scene') {
    const [s, t] = [a.patterns[x.scene], b.patterns[x.scene]];
    add('Name', s.name, t.name);
    add('Length', String(s.length / STEPS), String(t.length / STEPS));
    add('On the map', spot(s), spot(t));
    add('Transition', ride(s), ride(t));
  }
  if (!('track' in x) || x.kind === 'clip' || x.kind === 'track') return out;
  const [s, t] = [a.tracks[x.track], b.tracks[x.track]];
  if (x.kind === 'name') add('Name', s.name, t.name);
  if (x.kind === 'mix') {
    add('Volume', db(s.vol), db(t.vol));
    add('Pan', n2(s.pan), n2(t.pan));
    add('Delay', pct(s.sendA), pct(t.sendA));
    add('Reverb', pct(s.sendB), pct(t.sendB));
    add('Sidechain', pct(s.duck), pct(t.duck));
    const pin = (p: Project, q: Track) => (q.pin === undefined ? '—' : p.patterns[q.pin]?.name ?? '');
    add('Pinned', pin(a, s), pin(b, t));
    const curve = (q: Track) => (q.pump ? PUMP_SHAPES.find((k) => k.id === shapeId(q.pump))?.label ?? 'Drawn' : '—');
    add('Curve', curve(s), curve(t));
  }
  if (x.kind === 'sound') {
    const plays = (q: Track) => (q.sample ? q.sampleName : getPreset(q.kind, q.preset).name);
    add('Preset', plays(s), plays(t));
    for (const m of MACROS[t.kind]) add(m.label, n2(s.params[m.key]), n2(t.params[m.key]));
  }
  if (x.kind === 'effects') {
    for (const d of t.devices) if (!s.devices.some((e) => e.id === d.id)) add(nameOf(d.kind), '—', '+');
    for (const d of s.devices) {
      const e = t.devices.find((q) => q.id === d.id);
      if (!e) { add(nameOf(d.kind), '+', '—'); continue; }
      const def = DEVICE_DEFS.find((q) => q.kind === d.kind)!;
      if (d.on !== e.on) add(def.name, d.on ? '✓' : '×', e.on ? '✓' : '×');
      for (const q of def.params) add(q.label, formatParam(q, d.params[q.key]), formatParam(q, e.params[q.key]), q.band);
    }
  }
  return out;
}
const nameOf = (kind: string) => DEVICE_DEFS.find((d) => d.kind === kind)!.name;

function describe(a: Lined, b: Lined, part: Part): Difference {
  const track = 'track' in part ? (b.there[part.track] ? b : a).p.tracks[part.track].name : '';
  const scene = 'scene' in part ? b.p.patterns[part.scene].name : '';
  const d: Difference = { part, track, scene, values: values(a.p, b.p, part) };
  if (part.kind === 'clip') d.notes = noteDelta(a.p.patterns[part.scene], b.p.patterns[part.scene], part.track);
  if (part.kind === 'track') d.only = a.there[part.track] ? 'a' : 'b';
  return d;
}

/** The parts in which two lined-up versions are not the same. A track that one of them lacks is one part. */
function differing(a: Lined, b: Lined): Part[] {
  return partsOf(a.p).filter((x) => {
    if ('track' in x) {
      const both = a.there[x.track] && b.there[x.track];
      if (x.kind === 'track') return a.there[x.track] !== b.there[x.track];
      if (!both) return false;
    }
    return !same(valueOf(a.p, x), valueOf(b.p, x));
  });
}

/** What makes `b` another beat than `a`. Which scene is open, the mutes and what plays do not count. */
export function diff(a: Project, b: Project): Difference[] {
  const [x, y] = lineUp([a, b]);
  return differing(x, y).map((part) => describe(x, y, part));
}
export const sameBeat = (a: Project, b: Project): boolean => a === b || !diff(a, b).length;

// --- joining ---

export type Side = 'mine' | 'theirs';
export interface MergeItem extends Difference {
  id: string;
  /** where the result takes it from unless told otherwise */
  side: Side;
  /** both changed it, or it is not known who did: worth a look */
  conflict: boolean;
}
export interface MergePlan { items: MergeItem[]; mine: Lined; theirs: Lined }

/**
 * What differs between the two and who changed it since `base`, the version both come from. What one side changed is
 * taken from it; what both changed stays as in `mine` until one picks. Without a base every difference is a question.
 */
export function planMerge(base: Project | null, mine: Project, theirs: Project): MergePlan {
  const [m, t, b] = lineUp(base ? [mine, theirs, base] : [mine, theirs]) as [Lined, Lined, Lined | undefined];
  const items = differing(m, t).map((part): MergeItem => {
    const about = { ...describe(m, t, part), id: partId(part) };
    if (!b) return { ...about, side: 'mine', conflict: true };
    if (part.kind === 'track') {
      const i = part.track;
      const [has, holder]: [Side, Lined] = m.there[i] ? ['mine', m] : ['theirs', t];
      const other: Side = has === 'mine' ? 'theirs' : 'mine';
      if (!b.there[i]) return { ...about, side: has, conflict: false };
      return same(wholeTrack(holder.p, i), wholeTrack(b.p, i)) ? { ...about, side: other, conflict: false } : { ...about, side: has, conflict: true };
    }
    if ('track' in part && !b.there[part.track]) return { ...about, side: 'mine', conflict: true };
    const was = valueOf(b.p, part);
    if (same(valueOf(m.p, part), was)) return { ...about, side: 'theirs', conflict: false };
    return { ...about, side: 'mine', conflict: !same(valueOf(t.p, part), was) };
  });
  return { items, mine: m, theirs: t };
}

/** The two as one beat. `picks`: by item id, where it differs from what the plan proposes. */
export function merged(plan: MergePlan, picks: Record<string, Side> = {}): Project {
  const p = structuredClone(plan.mine.p);
  const from = plan.theirs.p;
  const side = (x: MergeItem) => picks[x.id] ?? x.side;
  const theirs = plan.items.filter((x) => side(x) === 'theirs').map((x) => x.part);
  // the song as a whole first, then the tracks that come with blocks of their own
  for (const x of theirs) if (x.kind !== 'track') put(p, from, x);
  const gone = new Set<number>();
  for (const x of plan.items) {
    if (x.part.kind !== 'track') continue;
    const i = x.part.track;
    if (!(side(x) === 'mine' ? plan.mine : plan.theirs).there[i]) gone.add(i);
    else put(p, side(x) === 'mine' ? plan.mine.p : from, x.part);
  }
  for (const pt of p.patterns) {
    ensureRows(pt, pt.length);
    pt.trackLen = pt.trackLen.map((n, t) => (pt.has[t] || pt.steps[t].some((s) => s.on) ? Math.min(n, pt.length) : pt.length));
  }
  // a curve of a device that did not come along has nothing to move
  for (const pt of p.patterns) {
    if (!pt.auto) continue;
    pt.auto = pt.auto.filter((e) => !e.param.startsWith('d:') || p.tracks[e.track].devices.some((d) => e.param.startsWith(`d:${d.id}.`)));
    if (!pt.auto.length) delete pt.auto;
  }
  for (const i of [...gone].sort((x, y) => y - x)) removeTrack(p, i);
  if (!p.arr.length) p.mode = 'session';
  return p;
}

/** The kept version a beat from outside is closest to: most likely the one it was made from. Null: nothing alike. */
export function nearest(log: VersionLog, project: Project): Version | null {
  let best: { v: Version; n: number } | null = null;
  for (const v of log.list) {
    const [a, b] = lineUp([projectOf(v), project]);
    const other = differing(a, b);
    const ids = new Set(other.map(partId));
    const shared = partsOf(a.p).some((x) => x.kind === 'clip' && a.there[x.track] && b.there[x.track] && !ids.has(partId(x)) && valueOf(a.p, x) !== null);
    if (shared && (!best || other.length <= best.n)) best = { v, n: other.length };
  }
  return best?.v ?? null;
}

/** A link leaves samples behind: a track that names the same sample gets it back from the beat here. */
export function adoptSamples(theirs: Project, mine: Project): Project {
  const at = matchTracks(theirs.tracks, mine.tracks);
  theirs.tracks.forEach((t, i) => {
    const m = mine.tracks[at[i]];
    if (t.sample || !m?.sample || !t.sampleName || t.sampleName !== m.sampleName) return;
    t.sample = m.sample;
    if (m.root !== undefined) t.root = m.root;
    if (m.loop) t.loop = true;
  });
  return theirs;
}
