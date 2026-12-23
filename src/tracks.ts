import { CLIP_COLORS, DEFAULT_PRESET, emptyStep, track, type Project, type TrackKind } from './model';
import { KITS } from './presets';

/**
 * Track management. A track is an index into many parallel arrays (steps, lengths, clips, automation, arrangement
 * blocks, mute scenes), so every operation here rewrites all of them together. They mutate a draft project (use
 * them inside `store.edit`) and return false when they refuse.
 */

export const MAX_TRACKS = 16;
export const KIND_LABEL: Record<TrackKind, string> = {
  kick: 'Kick', snare: 'Snare', hat: 'Hat', bass: 'Bass', lead: 'Lead', chord: 'Chord', bell: 'Bell', sampler: 'Sampler',
};
/** What can be added: one entry per kind, plus the clap, which is a snare track that starts on the Clap sound. */
export type NewTrack = TrackKind | 'clap';
export const NEW_TRACKS: { id: NewTrack; label: string }[] = (Object.keys(KIND_LABEL) as TrackKind[]).flatMap((k): { id: NewTrack; label: string }[] =>
  k === 'snare' ? [{ id: k, label: KIND_LABEL[k] }, { id: 'clap', label: 'Clap' }] : [{ id: k, label: KIND_LABEL[k] }]);
/** the drums a new Beat is made of */
export const BEAT: NewTrack[] = ['kick', 'snare', 'clap', 'hat'];
/** the level, sends and sidechain a new track of each kind starts with */
export const START: Record<TrackKind, { vol: number; a: number; b: number; duck: number }> = {
  kick: { vol: -4, a: 0, b: 0, duck: 0 }, snare: { vol: -8, a: 0.1, b: 0.15, duck: 0 }, hat: { vol: -18, a: 0.15, b: 0, duck: 0 },
  bass: { vol: -8, a: 0, b: 0, duck: 0.5 }, lead: { vol: -12, a: 0.15, b: 0.1, duck: 0 }, chord: { vol: -14, a: 0, b: 0.3, duck: 0.6 },
  bell: { vol: -16, a: 0.2, b: 0.3, duck: 0 }, sampler: { vol: -10, a: 0, b: 0, duck: 0 },
};

/** A name not used yet: "Bass", "Bass 2", "Bass 3"… */
export function uniqueName(p: Project, base: string): string {
  const used = new Set(p.tracks.map((t) => t.name));
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base} ${n}`)) return `${base} ${n}`;
}

export function addTrack(p: Project, what: NewTrack): boolean {
  if (p.tracks.length >= MAX_TRACKS) return false;
  const kind = what === 'clap' ? 'snare' : what;
  const st = START[kind];
  const t = track(uniqueName(p, what === 'clap' ? 'Clap' : KIND_LABEL[kind]), kind, st.vol, st.a, st.b, st.duck, p.tracks.length % CLIP_COLORS);
  t.preset = what === 'clap' ? 'clapx' : DEFAULT_PRESET[kind];
  p.tracks.push(t);
  for (const pt of p.patterns) {
    pt.steps.push(Array.from({ length: Math.max(pt.length, pt.steps[0]?.length ?? 0) }, emptyStep));
    pt.trackLen.push(pt.length);
    pt.has.push(false);
    pt.follow?.push(null);
  }
  for (const m of p.muteScenes) if (m) { m.muted.push(false); m.solo.push(false); }
  return true;
}

/** Adds a whole Beat, or nothing when there is no room for all of it. */
export function addBeat(p: Project): boolean {
  if (p.tracks.length + BEAT.length > MAX_TRACKS) return false;
  for (const d of BEAT) addTrack(p, d);
  return true;
}

/**
 * The tracks a drum kit changes: the first kick, snare and hat, and any other drum that is on a kit's sound.
 * A second drum on a sound of its own (the clap, an open hat) keeps it.
 */
export function kitTracks(tracks: Pick<Project['tracks'][number], 'kind' | 'preset'>[]): number[] {
  const drum = (k: TrackKind) => k === 'kick' || k === 'snare' || k === 'hat';
  return tracks.flatMap((t, i) => (drum(t.kind) && (tracks.findIndex((x) => x.kind === t.kind) === i || KITS.some((k) => k.id === t.preset)) ? [i] : []));
}

/** Keep the tracks listed in `order` (new index → old index) and carry every per-track structure along. */
function reorder(p: Project, order: number[]) {
  const pick = <T>(a: T[]) => order.map((o) => a[o]);
  const to = new Map(order.map((o, n) => [o, n]));
  p.tracks = pick(p.tracks);
  for (const pt of p.patterns) {
    pt.steps = pick(pt.steps);
    pt.trackLen = pick(pt.trackLen);
    pt.has = pick(pt.has);
    if (pt.follow) pt.follow = order.map((o) => pt.follow![o] ?? null);
    if (pt.auto) pt.auto = pt.auto.filter((e) => to.has(e.track)).map((e) => ({ ...e, track: to.get(e.track)! }));
  }
  p.arr = p.arr.filter((b) => to.has(b.track)).map((b) => ({ ...b, track: to.get(b.track)! }));
  for (const m of p.muteScenes) if (m) { m.muted = pick(m.muted); m.solo = pick(m.solo); }
}

export function removeTrack(p: Project, i: number): boolean {
  if (p.tracks.length <= 1 || !p.tracks[i]) return false;
  reorder(p, p.tracks.map((_, k) => k).filter((k) => k !== i));
  return true;
}

export function moveTrack(p: Project, from: number, to: number): boolean {
  if (!p.tracks[from] || to < 0 || to >= p.tracks.length || from === to) return false;
  const order = p.tracks.map((_, k) => k);
  order.splice(to, 0, order.splice(from, 1)[0]);
  reorder(p, order);
  return true;
}

export function renameTrack(p: Project, i: number, name: string): boolean {
  const n = name.trim().slice(0, 24);
  if (!p.tracks[i] || !n || p.tracks[i].name === n) return false;
  p.tracks[i].name = n;
  return true;
}
