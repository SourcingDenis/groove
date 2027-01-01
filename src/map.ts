import { BAR_STEPS, emptyScene } from './arrangement';
import { type AutoParam, denorm, envelopesOf, norm, paramList, storedValue, valueAt } from './automation';
import { holdsNotes, stepPlays, trackLength } from './engine/sequencer';
import { beatWeight } from './live/change';
import {
  emptyPattern, emptyStep, type End, type Envelope, isMelodic, LENGTHS, MAX_STEPS, type Pattern, type Project, type RideOrder, rideOrder, type RideShape, type State, type Step, type Timbre, type Track, type TrackKind,
} from './model';
import { setTimbre, Sounds } from './timbre';
import { type Part, parts } from './parts';
import { clipWeight } from './visual/board/data';

/**
 * The map: every scene is a place of the whole track, to the right the fuller, to the top the brighter. Between two places there
 * is music too, and it is worked out here from notes and knobs, not by mixing two sounds. A ride from one place to another is
 * the same thing written down bar by bar. Pure: the engine plays it (live/roam.ts), the store writes it.
 */
type Song = Pick<Project, 'patterns' | 'tracks'>;

// --- places ---

export interface Place {
  /** its scene; -1: a part of the song that plays a choice of its own from the clips */
  scene: number;
  state: State;
  name: string;
  /** 0..1, from empty to full */
  x: number;
  /** 0..1, from dark to bright */
  y: number;
}

const pinOf = (p: Song, t: number): number | null => {
  const s = p.tracks[t].pin;
  return s !== undefined && holdsNotes(p.patterns[s], t) ? s : null;
};
const clipsIn = (p: Song, scene: number): State => p.tracks.map((_, t) => (holdsNotes(p.patterns[scene], t) ? scene : null));

/** A scene as it sounds on the map: its own clips, and those of the tracks that are pinned. */
export const sceneState = (p: Song, scene: number): State => clipsIn(p, scene).map((s, t) => pinOf(p, t) ?? s);

export const stateOf = (p: Song, e: End): State =>
  typeof e === 'number' ? sceneState(p, e) : p.tracks.map((_, t) => (e[t] != null && holdsNotes(p.patterns[e[t]!], t) ? e[t] : null));

/** What a part of the song is an end of a ride as: a whole scene where it plays one, else its own choice of clips. */
export function endOf(p: Song, x: Part): End {
  const own = stateOf(p, x.clips).join();
  return x.scene >= 0 && (own === clipsIn(p, x.scene).join() || own === sceneState(p, x.scene).join()) ? x.scene : [...x.clips];
}

/** The ride a part of the song plays: its scene. Tracks that both ends play alike go on beside it. */
export const rideIn = (p: Song, x: Pick<Part, 'clips'>): number | null => x.clips.find((s) => s !== null && !!p.patterns[s]?.between) ?? null;

/** How bright each kind of track sounds beside the others. */
const BRIGHT: Record<TrackKind, number> = { kick: 0.05, bass: 0.12, chord: 0.45, sampler: 0.5, snare: 0.55, lead: 0.62, bell: 0.8, hat: 0.95 };

/** What a knob says at a place: its curve's middle, else what the track has. */
function level(p: Song, scene: number, t: number, param: string): number {
  const e = envelopesOf(p.patterns[scene], t).find((x) => x.param === param);
  return e ? e.points.reduce((n, q) => n + q.v, 0) / e.points.length : (storedValue(p.tracks[t], param) ?? 0);
}

/** Where a place stands by its sound: how much plays, and how bright it is. */
export function standing(p: Song, state: State): [number, number] {
  let full = 0;
  let bright = 0;
  state.forEach((s, t) => {
    if (s === null) return;
    const track = p.tracks[t];
    const bars = Math.max(1, Math.ceil(trackLength(p.patterns[s], t) / BAR_STEPS));
    let e = 0;
    for (let b = 0; b < bars; b++) e += clipWeight(p, { ...p.patterns[s], has: p.patterns[s].has.map(() => true) }, t, b * BAR_STEPS) / bars;
    e *= 10 ** ((level(p, s, t, 'vol') - track.vol) / 40);
    let light = 0.35 + 0.65 * level(p, s, t, 'tone');
    for (const d of track.devices) if (d.on && d.kind === 'filter' && Math.round(d.params.type) === 0) light *= Math.min(1, 0.3 + Math.log2(level(p, s, t, `d:${d.id}.cutoff`) / 100) / 9);
    full += e;
    bright += e * BRIGHT[track.kind] * light;
  });
  const y = full ? (bright / full - 0.05) / 0.7 : 0;
  return [0.06 + 0.88 * (1 - Math.exp(-full / 2.6)), 0.06 + 0.88 * Math.min(1, Math.max(0, y))];
}

/** Places nearer than this on both axes would lie on top of each other. */
export const GAP: readonly [number, number] = [0.15, 0.17];
const EDGE = 0.06;
const inside = (v: number) => Math.min(1 - EDGE, Math.max(EDGE, v));

/** Moves places that would cover each other apart, the shorter way; one that was put by hand stays. */
function apart(list: (Place & { fixed: boolean })[]): Place[] {
  for (let turn = 0; turn < 60; turn++) {
    let moved = false;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (a.fixed && b.fixed) continue;
      const over = [GAP[0] - Math.abs(b.x - a.x), GAP[1] - Math.abs(b.y - a.y)];
      if (over[0] <= 1e-6 || over[1] <= 1e-6) continue;
      // two against the edge get out the other way in the end
      const side = over[0] / GAP[0] <= over[1] / GAP[1] === turn < 40 ? 'x' : 'y';
      const by = over[side === 'x' ? 0 : 1] * (b[side] < a[side] ? -1 : 1);
      const share = a.fixed ? 0 : b.fixed ? 1 : 0.5;
      a[side] = a.fixed ? a[side] : inside(a[side] - by * share);
      b[side] = b.fixed ? b[side] : inside(b[side] + by * (1 - share));
      moved = true;
    }
    if (!moved) break;
  }
  return list.map(({ fixed: _, ...q }) => q);
}

/** Everything there is on the map: the scenes with notes in them, and the parts of the song that play their own choice of clips. */
export function placesOf(p: Pick<Project, 'patterns' | 'tracks' | 'arr' | 'marks'>): Place[] {
  const known = new Set<string>();
  const out = p.patterns.flatMap((pt, scene) => {
    const own = clipsIn(p, scene);
    if (pt.between || own.every((s) => s === null)) return [];
    const state = sceneState(p, scene);
    known.add(own.join()).add(state.join());
    const [x, y] = pt.at ?? standing(p, state);
    return [{ scene, state, name: pt.name, x, y, fixed: !!pt.at }];
  });
  for (const part of parts(p)) {
    if (part.scene < 0 || rideIn(p, part) !== null) continue;
    const state = stateOf(p, part.clips);
    if (known.has(state.join()) || state.every((s) => s === null)) continue;
    known.add(state.join());
    const [x, y] = standing(p, state);
    out.push({ scene: -1, state, name: part.label ?? p.patterns[part.scene].name, x, y, fixed: false });
  }
  return apart(out);
}

/** A scene to write a place or a ride into: an empty one, else that of a ride the song no longer plays. -1: there is none. */
export function freeScene(p: Pick<Project, 'patterns' | 'arr'>): number {
  const s = emptyScene(p.patterns);
  return s >= 0 ? s : p.patterns.findIndex((pt, i) => !!pt.between && !p.arr.some((b) => b.scene === i));
}

/** the height of a place's name under its picture, px */
const NAME = 16;
/** How large a place is drawn on a small screen of `w` × `h` px: as large as the closest two let it, so that none lies on another's picture or name. */
export function placeSize(places: Pick<Place, 'x' | 'y'>[], w: number, h: number): [number, number] {
  const most: [number, number] = [Math.min(104, Math.max(56, w * 0.22)), Math.min(72, Math.max(36, h * 0.16))];
  const least: [number, number] = [40, 24];
  const clear = (pw: number, ph: number) => places.every((a, i) => places.every((b, j) => j <= i || Math.abs(a.x - b.x) * w >= pw + 4 || Math.abs(a.y - b.y) * h >= ph + NAME));
  const step = (n: number, k: number) => Math.round(most[n] + ((least[n] - most[n]) * k) / 8);
  let best = least;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const size: [number, number] = [step(0, i), step(1, j)];
    if (size[0] * size[1] > best[0] * best[1] && clear(...size)) best = size;
  }
  return best;
}

/** The places that have a road between them: nobody else stands in the circle around the two. */
export function roadsOf(places: Pick<Place, 'x' | 'y'>[]): [number, number][] {
  const out: [number, number][] = [];
  places.forEach((a, i) => places.forEach((b, j) => {
    if (j <= i) return;
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, r = Math.hypot(a.x - b.x, a.y - b.y) / 2;
    if (places.every((c, k) => k === i || k === j || Math.hypot(c.x - x, c.y - y) >= r)) out.push([i, j]);
  }));
  return out;
}

// --- how much of each place is heard at a point ---

/** This much of the way to its neighbour still belongs to a place alone. */
const STAND = 0.14;
/** What is fainter than this is not worth a part in the music. */
const FAINT = 0.05;

/**
 * The share of every place at (x, y), 1 in all. On the way from one place to its neighbour it goes over from the one to the other
 * steadily; a third one is heard only where it is about as near. Without jumps anywhere, so a finger cannot fall through.
 */
export function sharesAt(places: Pick<Place, 'x' | 'y'>[], x: number, y: number): number[] {
  const near = places.map((a) => {
    let h = 1;
    for (const b of places) {
      const dx = a.x - b.x, dy = a.y - b.y, d = dx * dx + dy * dy;
      if (d) h = Math.min(h, (((x - b.x) * dx + (y - b.y) * dy) / d - STAND) / (1 - 2 * STAND));
    }
    return Math.max(0, h) ** 1.5;
  });
  const even = (list: number[]) => { const all = list.reduce((n, w) => n + w, 0); return all ? list.map((w) => w / all) : list; };
  const all = even(near);
  const clear = all.map((w) => Math.max(0, w - FAINT));
  return clear.some(Boolean) ? even(clear) : all;
}

/** What it plays has a pitch of its own, and so has to come from one place. */
const pitched = (kind: TrackKind) => isMelodic(kind) || kind === 'sampler';

/** A place and its share of what is heard. */
export interface Mixed { state: State; w: number }

export const mixOf = (places: Place[], shares: number[]): Mixed[] =>
  places.flatMap((q, i) => (shares[i] > 0 ? [{ state: q.state, w: shares[i] }] : [])).sort((a, b) => b.w - a.w);

/** Another place has to be heard this much more before the notes change to its own. */
const HOLD = 0.08;

/** Whose notes are played: those of the nearest place with a tune in it. `was` keeps them until another is clearly nearer. */
export function tuneOf(p: Song, mix: Mixed[], was: State | null = null): State {
  const can = mix.filter((m) => m.state.some((s, t) => s !== null && pitched(p.tracks[t].kind)));
  const best = (can.length ? can : mix)[0];
  if (!best) return [];
  const now = was && can.find((m) => m.state.join() === was.join());
  return now && now.w + HOLD >= best.w ? now.state : best.state;
}

// --- do two places agree in their harmony ---

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** The pitch classes a track plays in bar `bar` of its clip. */
function pitches(p: Song, scene: number, t: number, bar: number, into: Set<number>) {
  const row = p.patterns[scene].steps[t];
  const n = trackLength(p.patterns[scene], t);
  const add = (s: Step) => { for (const x of s.notes) into.add(mod(Math.round(x + p.tracks[t].params.tune), 12)); };
  for (let i = 0; i < BAR_STEPS; i++) {
    const s = row[mod(bar * BAR_STEPS + i, n)];
    if (s?.on) add(s);
    else if (!i) { const a = airAt(row, n, bar * BAR_STEPS); if (a && a.left > 0) add(a.step); }
  }
}

/** The harmony of a bar: its bass and chords, else everything with a pitch. */
function harmony(p: Song, state: State, bar: number): Set<number> {
  const out = new Set<number>();
  for (const only of [(k: TrackKind) => k === 'bass' || k === 'chord', isMelodic]) {
    state.forEach((s, t) => { if (s !== null && only(p.tracks[t].kind)) pitches(p, s, t, bar, out); });
    if (out.size) break;
  }
  return out;
}

const agreed = new WeakMap<Pattern[], Map<string, boolean>>();
/** The two places move through the same chords, so a voice of one can sound over the other. */
export function agrees(p: Song, a: State, b: State): boolean {
  const memo = agreed.get(p.patterns) ?? new Map<string, boolean>();
  agreed.set(p.patterns, memo);
  const key = `${a.join()}|${b.join()}`;
  const known = memo.get(key);
  if (known !== undefined) return known;
  const bars = Math.min(MAX_STEPS / BAR_STEPS, Math.max(1, ...[a, b].flatMap((s) => s.map((c, t) => (c === null ? 1 : Math.ceil(trackLength(p.patterns[c], t) / BAR_STEPS))))));
  let all = 0;
  let yes = 0;
  for (let k = 0; k < bars; k++) {
    const x = harmony(p, a, k), y = harmony(p, b, k);
    if (!x.size || !y.size) continue;
    all++;
    const both = [...x].filter((n) => y.has(n)).length;
    if (both === Math.min(x.size, y.size) || both * 2 >= x.size + y.size - both) yes++;
  }
  const ok = !all || yes >= all * 0.75;
  memo.set(key, ok);
  return ok;
}

// --- one bar of one track between places ---

interface Air { step: Step; left: number }
/** The note heard at step `at` of a loop that was struck earlier, and how many steps of it are left. */
function airAt(row: Step[], n: number, at: number): Air | null {
  for (let d = 0; d < n; d++) {
    const s = row[mod(at - d, n)];
    if (s?.on && s.notes.length) return { step: s, left: (s.len ?? 1) - d };
  }
  return null;
}

/** How far it is from step `at` of a loop to the next hit after it. */
function gapAt(row: Step[], n: number, at: number): number {
  for (let d = 1; d <= n; d++) if (row[mod(at + d, n)]?.on) return d;
  return n;
}

interface Voice {
  scene: number;
  w: number;
  /** what starts at each step of the bar */
  on: (Step | null)[];
  air: (i: number) => Air | null;
  /** steps from step `i` of the bar to the next note it strikes */
  until: (i: number) => number;
}

const copy = (s: Step): Step => ({ ...s, notes: [...s.notes], ...(s.locks && { locks: { ...s.locks } }) });
const round = (x: number, by = 100) => Math.round(x * by) / by;

/** The order places of equal weight are filled in: each time the one farthest from the others. */
const TURN = [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15];
/** How much a hit carries its bar: where it stands first, then how loud and how long it is. */
const strength = (s: Step, i: number) =>
  beatWeight(i) * 0.14 + Math.min(1, s.vel + (s.accent ? 0.3 : 0)) * 0.35 + Math.min(1, (s.len ?? 1) / 8) * 0.1 - TURN.indexOf(i % BAR_STEPS) * 0.001;

/**
 * A bar of a track between places. What all of them play stays. Everything else comes one hit at a time, the strong ones first,
 * and leaves with the weak ones first, so the number of hits goes over from the one place to the other without a jump. The pitches
 * are the `lead`'s alone; a melody or a sample is the lead's own line, only thinner.
 */
function mixBar(kind: TrackKind, voices: Voice[], lead: Voice | null, size: number): Step[] {
  const out = Array.from({ length: size }, emptyStep);
  const all = voices.reduce((n, v) => n + v.w, 0);
  const line = !!lead && (kind === 'lead' || kind === 'bell' || kind === 'sampler');
  const hits = Array.from({ length: size }, (_, i) => i).flatMap((i) => {
    const who = voices.filter((v) => v.on[i]);
    if (!who.length || (line && !lead!.on[i])) return [];
    const main = lead?.on[i] ? lead : who.reduce((a, b) => (b.w > a.w ? b : a));
    const w = who.reduce((n, v) => n + v.w, 0);
    return [{ i, who, main, w, shared: all > 1 - 1e-6 && w > all - 1e-6, strong: strength(main.on[i]!, i), spare: 1 }];
  });
  // the share at which a hit comes in: the strongest of its place at once, the weakest last
  for (const v of voices) {
    const own = hits.filter((h) => h.main === v && !h.shared).sort((a, b) => b.strong - a.strong);
    own.forEach((h, r) => { h.spare = h.w - (line ? r : r + 0.5) / own.length; });
  }
  const count = Math.round(voices.reduce((n, v) => n + v.w * v.on.filter(Boolean).length, 0));
  const keep = line ? hits.filter((h) => h.shared || h.spare > 0)
    : [...hits].sort((a, b) => +b.shared - +a.shared || b.spare - a.spare || b.strong - a.strong).slice(0, count);
  for (const { i, who, main, w } of keep) {
    const s = copy(main.on[i]!);
    if (lead && !lead.on[i]) {
      const a = lead.air(i);
      if (!a) continue;
      s.notes = [...a.step.notes];
      // the note brings its sound with its pitch
      if (a.step.of) s.of = a.step.of;
      else delete s.of;
      // its pitch holds only until the lead goes on to its next note
      if (s.len) s.len = Math.min(s.len, lead.until(i));
      if (s.locks) delete s.locks.tune;
    }
    const mean = (f: (x: Step) => number) => (w ? who.reduce((n, v) => n + v.w * f(v.on[i]!), 0) / w : f(s));
    // a hit that not everyone has is quieter
    s.vel = round(mean((x) => x.vel) * (0.65 + 0.35 * (all ? w / all : 1)));
    s.prob = round(mean((x) => x.prob));
    s.nudge = round(mean((x) => x.nudge), 1000);
    delete s.played;
    out[i] = s;
  }
  return out;
}

/**
 * The clip a track takes its pitches from. A place without this track lends its harmony to one that agrees with it, to another it
 * does not: then the track is silent (null, as on a drum).
 */
export function leadAt(p: Song, t: number, mix: Mixed[], tune: State): number | null {
  const kind = p.tracks[t].kind;
  if (!pitched(kind)) return null;
  if (tune[t] != null || kind === 'sampler') return tune[t] ?? null;
  return mix.find((m) => m.state[t] !== null && agrees(p, tune, m.state))?.state[t] ?? null;
}
function leadOf(p: Song, t: number, voices: Voice[], mix: Mixed[], tune: State): Voice | null | 'silent' {
  if (!pitched(p.tracks[t].kind)) return null;
  const scene = leadAt(p, t, mix, tune);
  return voices.find((v) => v.scene === scene) ?? 'silent';
}

/** The note held over step `at` is the same one in both clips: it goes on, and need not be struck again. */
export function holdsOver(p: Song, t: number, a: number | null, b: number | null, at: number): boolean {
  if (a === null || b === null) return false;
  const [x, y] = [a, b].map((s) => airAt(p.patterns[s].steps[t], trackLength(p.patterns[s], t), at));
  return !!x && !!y && x.left > 0 && y.left > 0 && x.step.notes.join() === y.step.notes.join();
}

/** The clips of a track that are heard, each once with all its share; the one the pitches come from even when it has none left. */
export function clipsHeard(p: Song, mix: Mixed[], tune: State, t: number): { scene: number; w: number }[] {
  const by = new Map<number, number>();
  if (tune[t] != null && pitched(p.tracks[t].kind)) by.set(tune[t]!, 0);
  for (const m of mix) if (m.state[t] !== null) by.set(m.state[t]!, (by.get(m.state[t]!) ?? 0) + m.w);
  return [...by].map(([scene, w]) => ({ scene, w })).sort((a, b) => b.w - a.w);
}

/** All of them play one clip here, or none: there is nothing to work out. */
export const plainly = (p: Song, mix: Mixed[], tune: State, t: number) =>
  mix.every((m) => m.state[t] === mix[0].state[t]) && (!pitched(p.tracks[t].kind) || tune[t] === mix[0].state[t]);

/** A kick that only some places have is there or not: half a kick is no beat. Null: it is not. */
function whole(kind: TrackKind, clips: { scene: number; w: number }[]) {
  const all = clips.reduce((n, c) => n + c.w, 0);
  if (kind !== 'kick' || all > 1 - 1e-6) return clips;
  return all < 0.5 ? null : clips.map((c) => ({ ...c, w: c.w / all }));
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** A clip going round until step `len`; conditions that count its passes are settled where the new loop has them all. */
function goRound(row: Step[], n: number, len: number): Step[] {
  const turns = len / n;
  return Array.from({ length: len }, (_, i) => {
    const s = copy(row[i % n] ?? emptyStep());
    if (!s.on || turns <= 1) return s;
    const turn = Math.floor(i / n);
    if (s.every && turns % s.every[1] === 0) {
      if (turn % s.every[1] !== s.every[0] - 1) return emptyStep();
      delete s.every;
    }
    if (turn && s.cond === 'first') return emptyStep();
    if (turn && s.cond === 'notfirst') delete s.cond;
    return s;
  });
}

export interface Loop { row: Step[]; n: number; /** the scene whose pitches it plays, null on a drum */ lead: number | null; /** the sounds its notes have (timbre.ts) */ timbre: (Timbre | null)[] | null }

/**
 * What a track plays at a point of the map, as a loop that starts where its clips start. Null: it is silent there.
 * `strike`: the bar, counted from its start, in which the notes went over to another place; what is held there already is struck again.
 */
export function loopAt(p: Song, t: number, mix: Mixed[], tune: State, strike = -1): Loop | null {
  const kind = p.tracks[t].kind;
  const clips = whole(kind, clipsHeard(p, mix, tune, t));
  if (!clips?.length) return null;
  const ns = clips.map((c) => trackLength(p.patterns[c.scene], t));
  const n = Math.min(MAX_STEPS, ns.reduce((a, b) => (a * b) / gcd(a, b)));
  const heard = new Sounds();
  const rows = clips.map((c, k) => goRound(heard.mark(p.patterns[c.scene].steps[t], p.patterns[c.scene], t), ns[k], n));
  const row: Step[] = [];
  let from: number | null = null;
  for (let b = 0; b * BAR_STEPS < n; b++) {
    const base = b * BAR_STEPS;
    const size = Math.min(BAR_STEPS, n - base);
    const voices = clips.map((c, k): Voice => ({ ...c, on: rows[k].slice(base, base + size).map((s) => (s.on ? s : null)), air: (i) => airAt(rows[k], n, base + i), until: (i) => gapAt(rows[k], n, base + i) }));
    const lead = leadOf(p, t, voices, mix, tune);
    if (lead === 'silent') return null;
    from = lead && lead.scene;
    const bar = mixBar(kind, voices, lead, size);
    if (lead && strike >= 0 && n % BAR_STEPS === 0 && b === strike % (n / BAR_STEPS)) hold(bar, lead);
    row.push(...bar);
  }
  return row.some((s) => s.on) ? { row, n, lead: from, timbre: heard.done(row) } : null;
}

/** A note of the new harmony that was struck before the bar goes on in it. */
function hold(bar: Step[], lead: Voice) {
  const a = bar[0].on || lead.on[0] ? null : lead.air(0);
  if (a && a.left > 0) bar[0] = { ...copy(a.step), len: a.left, nudge: 0, prob: 1, ratchet: 1, played: undefined, slide: undefined, cond: undefined, every: undefined };
}

// --- knobs ---

/** A track that not every place has is this many dB down when it comes in. */
export const QUIET = -12;

const defs = new WeakMap<Track, Map<string, AutoParam>>();
function defOf(track: Track, id: string): AutoParam | undefined {
  let list = defs.get(track);
  if (!list) defs.set(track, (list = new Map(paramList(track).map((d) => [d.id, d]))));
  return list.get(id);
}

/** Pitch goes with the notes; a choice has nothing between; a reverb's tail is built anew for every length. */
const stepped = (d: AutoParam) => !!d.options || d.id === 'tune' || d.id.endsWith('.decay');
const amp = (db: number) => (db <= -60 ? 0 : 10 ** (db / 20));
const dB = (a: number) => (a <= 0.001 ? -60 : 20 * Math.log10(a));

/** `jump`: it goes over at once, there is nothing between. */
export interface Knob { param: string; v: number; jump: boolean }

/**
 * Where the knobs of a track stand between places. `ends`: its clips with their shares and the step each is at. Only what some
 * clip has a curve for can differ. `lead`: whose notes it plays.
 */
export function knobsAt(p: Song, t: number, ends: { scene: number; w: number; at: number }[], lead: number | null): Knob[] {
  const track = p.tracks[t];
  const all = ends.reduce((n, e) => n + e.w, 0);
  if (!all) return [];
  const ids = new Set(ends.flatMap((e) => envelopesOf(p.patterns[e.scene], t).map((x) => x.param)));
  if (all < 1 - 1e-6) ids.add('vol');
  const out: Knob[] = [];
  for (const id of ids) {
    const d = defOf(track, id);
    const own = storedValue(track, id);
    if (!d || own === undefined) continue;
    const says = ends.map((e) => ({ ...e, v: valueAt(envelopesOf(p.patterns[e.scene], t).find((x) => x.param === id)?.points ?? [], e.at) ?? own }));
    let v: number;
    if (stepped(d)) v = (says.find((e) => e.scene === lead) ?? says.reduce((a, b) => (b.w > a.w ? b : a))).v;
    else if (says.every((e) => e.v === says[0].v)) v = says[0].v;
    else if (id === 'vol') v = dB(says.reduce((n, e) => n + e.w * amp(e.v), 0) / all);
    else {
      const x = says.reduce((n, e) => n + e.w * norm(d, e.v), 0) / all;
      v = d.log ? d.min * (d.max / d.min) ** x : d.min + x * (d.max - d.min);
    }
    if (id === 'vol') v = Math.max(d.min, v + QUIET * Math.max(0, 1 - all));
    out.push({ param: id, v, jump: stepped(d) });
  }
  return out;
}

/** Values step by step as a curve with as few points as nobody would hear the difference of. */
function curve(d: AutoParam, list: { t: number; v: number }[]): Envelope['points'] {
  const last = list.length - 1;
  const put = (q: { t: number; v: number }) => ({ t: q.t, v: denorm(d, norm(d, q.v)) });
  if (stepped(d)) {
    const out = [put(list[0])];
    for (let i = 1; i <= last; i++) if (list[i].v !== list[i - 1].v) out.push({ t: list[i].t - 0.5, v: out[out.length - 1].v }, put(list[i]));
    return out;
  }
  const keep = new Set([0, last]);
  const split = (a: number, b: number) => {
    let far = 0.012;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const straight = list[a].v + ((list[b].v - list[a].v) * (list[i].t - list[a].t)) / (list[b].t - list[a].t);
      const off = Math.abs(norm(d, straight) - norm(d, list[i].v));
      if (off > far) { far = off; at = i; }
    }
    if (at < 0) return;
    keep.add(at);
    split(a, at);
    split(at, b);
  };
  split(0, last);
  const out = [...keep].sort((a, b) => a - b).map((i) => put(list[i]));
  return out.every((q) => q.v === out[0].v) ? [out[0]] : out;
}

/** The curves of a track from what its knobs say at every step. */
function curvesOf(track: Track, t: number, steps: number[], at: (step: number) => Knob[]): Envelope[] {
  const by = new Map<string, { t: number; v: number }[]>();
  for (const step of steps) for (const k of at(step)) (by.get(k.param) ?? by.set(k.param, []).get(k.param)!).push({ t: step, v: k.v });
  return [...by].flatMap(([param, list]) => {
    const d = defOf(track, param)!;
    const points = curve(d, list);
    // where the track's own knob stands, no curve is needed
    return points.length === 1 && Math.abs(norm(d, points[0].v) - norm(d, storedValue(track, param)!)) < 1e-4 ? [] : [{ track: t, param, points }];
  });
}

// --- the two things that are written down ---

const pad = (row: Step[], length: number) => (row.length >= length ? row.slice(0, length) : [...row, ...Array.from({ length: length - row.length }, emptyStep)]);

/** What is heard at a point of the map, as a scene of its own. */
export function blend(p: Song, mix: Mixed[], tune: State, name: string): Pattern {
  const loops = p.tracks.map((_, t): (Loop & { auto: Envelope[] }) | null => {
    const s = mix[0].state[t];
    if (plainly(p, mix, tune, t)) {
      if (s === null) return null;
      const n = trackLength(p.patterns[s], t);
      return { row: p.patterns[s].steps[t].slice(0, n).map(copy), n, lead: s, timbre: structuredClone(p.patterns[s].timbre?.[t] ?? null), auto: structuredClone(envelopesOf(p.patterns[s], t)) };
    }
    const loop = loopAt(p, t, mix, tune);
    if (!loop) return null;
    const clips = clipsHeard(p, mix, tune, t);
    const moves = clips.some((c) => envelopesOf(p.patterns[c.scene], t).some((e) => e.points.length > 1));
    const steps = moves ? Array.from({ length: loop.n }, (_, i) => i) : [0];
    const auto = curvesOf(p.tracks[t], t, steps, (step) => knobsAt(p, t, clips.map((c) => ({ ...c, at: step % trackLength(p.patterns[c.scene], t) })), loop.lead));
    return { ...loop, auto };
  });
  const long = Math.max(BAR_STEPS, ...loops.map((l) => l?.n ?? 0));
  const out = emptyPattern(name, p.tracks.length, LENGTHS.find((l) => l >= long) ?? MAX_STEPS);
  loops.forEach((l, t) => {
    if (!l) return;
    out.steps[t] = pad(l.row, out.length);
    out.trackLen[t] = l.n;
    out.has[t] = true;
    setTimbre(out, t, l.timbre, p.tracks.length);
  });
  const auto = loops.flatMap((l) => l?.auto ?? []);
  if (auto.length) out.auto = auto;
  return out;
}

/** What the shapes of a ride are called. */
export const RIDES: Record<RideShape, { label: string; about: string }> = {
  even: { label: 'Evenly', about: 'The change is spread over all of its bars' },
  late: { label: 'Late rise', about: 'Most of the change comes near the end' },
  drop: { label: 'With a gap', about: 'Before the next part there is a bar without kick and bass' },
};
/** How far a ride has come after `x` of its time. */
export const rideAt = (shape: RideShape, x: number) => (shape === 'late' ? x ** 2.4 : shape === 'drop' ? x ** 1.4 : x);
/** The lengths of a ride in bars. */
export const RIDE_BARS = LENGTHS.map((n) => n / BAR_STEPS);

/** The bar of a clip that begins `base` steps from its start (before it when below 0) as it sounds that once. */
function barFrom(p: Song, t: number, c: { scene: number; w: number }, base: number, heard: Sounds): Voice {
  const row = heard.mark(p.patterns[c.scene].steps[t], p.patterns[c.scene], t);
  const n = trackLength(p.patterns[c.scene], t);
  const on = Array.from({ length: BAR_STEPS }, (_, i) => {
    const s = row[mod(base + i, n)];
    if (!stepPlays(s, Math.floor((base + i) / n), false)) return null;
    const { cond: _c, every: _e, ...rest } = copy(s);
    return rest;
  });
  return { ...c, on, air: (i) => airAt(row, n, base + i), until: (i) => gapAt(row, n, base + i) };
}

/** A track that goes first, or last, makes its way in this much of the ride. */
const SPAN = 0.6;
/** How far along its own part of the ride track `t` is when `x` of the whole is over. */
export const ownWay = (order: RideOrder, t: number, x: number) =>
  order.first?.includes(t) ? Math.min(1, x / SPAN) : order.last?.includes(t) ? Math.max(0, (x - (1 - SPAN)) / SPAN) : x;

/**
 * The ride from `a` to `b` as a scene. Its bars are the last ones before `b`, so both ends are read as if `b` began right after:
 * their chords stay in step, and the last bar leads where it should. Hits change on the bar line, knobs move all the way. A track
 * both ends play alike is not in it: it goes on.
 */
export function between(p: Song, a: End, b: End, bars: number, shape: RideShape, name: string, order: RideOrder = {}): Pattern {
  const from = stateOf(p, a), to = stateOf(p, b);
  const length = bars * BAR_STEPS;
  const out = emptyPattern(name, p.tracks.length, length);
  const auto: Envelope[] = [];
  /** the step the lows are gone from */
  const hole = shape !== 'drop' ? length : bars > 1 ? length - BAR_STEPS : length - BAR_STEPS / 2;
  const mixAt = (s: number) => [{ state: from, w: 1 - s }, { state: to, w: s }].sort((x, y) => y.w - x.w);
  // the harmony changes for everybody at once, whoever comes first
  const tunes = Array.from({ length: bars }, (_, k) => tuneOf(p, mixAt(rideAt(shape, (k + 0.5) / bars))));
  p.tracks.forEach((track, t) => {
    const low = track.kind === 'kick' || track.kind === 'bass';
    const same = from[t] === to[t];
    if (same && (from[t] === null || !low || hole === length)) return;
    const row: Step[] = [];
    const leads: (number | null)[] = [];
    const heard = new Sounds();
    tunes.forEach((tune, k) => {
      const mix = mixAt(rideAt(shape, ownWay(order, t, (k + 0.5) / bars)));
      const clips = whole(track.kind, clipsHeard(p, mix, tune, t));
      const voices = (clips ?? []).map((c) => barFrom(p, t, c, k * BAR_STEPS - length, heard));
      const lead = voices.length ? leadOf(p, t, voices, mix, tune) : 'silent';
      const bar = lead === 'silent' ? Array.from({ length: BAR_STEPS }, emptyStep) : mixBar(track.kind, voices, lead, BAR_STEPS);
      leads.push(lead === 'silent' ? null : (lead?.scene ?? null));
      if (k && leads[k] !== leads[k - 1]) {
        // the old harmony does not ring on into the new one
        if (!holdsOver(p, t, leads[k - 1], leads[k], k * BAR_STEPS - length)) {
          cutAt(row, row.length);
          if (lead && lead !== 'silent') hold(bar, lead);
        }
      } else if (!k && lead && lead !== 'silent') hold(bar, lead);
      row.push(...bar);
    });
    if (low && hole < length) { cutAt(row, hole); for (let i = hole; i < length; i++) row[i] = emptyStep(); }
    if (!row.some((s) => s.on)) return;
    out.steps[t] = row;
    out.has[t] = true;
    setTimbre(out, t, heard.done(row), p.tracks.length);
    auto.push(...curvesOf(track, t, Array.from({ length: length + 1 }, (_, i) => i), (step) => {
      const s = rideAt(shape, ownWay(order, t, step / length));
      const both: [number | null, number][] = same ? [[to[t], 1]] : [[from[t], 1 - s], [to[t], s]];
      const ends = both.flatMap(([scene, w]) =>
        (scene === null ? [] : [{ scene, w, at: mod(step - length, trackLength(p.patterns[scene], t)) }]));
      return knobsAt(p, t, ends, step === length ? to[t] : leads[Math.floor(step / BAR_STEPS)]);
    }));
  });
  if (auto.length) out.auto = auto;
  out.between = { a, b, shape, ...rideOrder(order, p.tracks.length) };
  return out;
}

/** Notes that would sound past step `end` stop there. */
function cutAt(row: Step[], end: number) {
  for (let i = 0; i < end; i++) if (row[i].on && i + (row[i].len ?? 1) > end) row[i].len = end - i;
}
