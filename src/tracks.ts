import { CLIP_COLORS, DEFAULT_PRESET, emptyStep, type End, rideOrder, track, type Project, type TrackKind } from './model';
import { KITS } from './presets';

/**
 * Track management. A track is an index into many parallel arrays (steps, lengths, clips, automation, arrangement
 * blocks, mute scenes), so every operation here rewrites all of them together. They mutate a draft project (use
 * them inside `store.edit`) and return false when they refuse.
 */

export const MAX_TRACKS = 64;
/** From here on a computer may have to work hard: the track list says so. */
export const MANY_TRACKS = 24;
export const KIND_LABEL: Record<TrackKind, string> = {
  kick: 'Kick', snare: 'Snare', hat: 'Closed hat', bass: 'Bass', lead: 'Lead', chord: 'Chord', bell: 'Bell', sampler: 'Sampler',
};
/** The rest of a drum kit: a snare or a hat track that starts on a sound, a name and a level of its own. */
const PARTS = {
  clap: { label: 'Clap', kind: 'snare', preset: 'clapx', vol: -8 },
  rim: { label: 'Rim', kind: 'snare', preset: 'rimx', vol: -9 },
  tom: { label: 'Tom', kind: 'snare', preset: 'tomx', vol: -8 },
  conga: { label: 'Conga', kind: 'snare', preset: 'congax', vol: -11 },
  open: { label: 'Open hat', kind: 'hat', preset: 'openx', vol: -18 },
  ride: { label: 'Ride', kind: 'hat', preset: 'ridex', vol: -18 },
  crash: { label: 'Crash', kind: 'hat', preset: 'crashx', vol: -15 },
  shaker: { label: 'Shaker', kind: 'hat', preset: 'shakerx', vol: -18 },
  cowbell: { label: 'Cowbell', kind: 'hat', preset: 'cowbellx', vol: -18 },
} as const satisfies Record<string, { label: string; kind: TrackKind; preset: string; vol: number }>;
type Part = keyof typeof PARTS;
/** What can be added: one entry per kind, and every other drum of a kit. */
export type NewTrack = TrackKind | Part;
/** The drums, each a channel of its own. */
export const NEW_DRUMS: { id: NewTrack; label: string }[] = [
  ...(['kick', 'hat', 'open', 'snare', 'clap', 'tom', 'rim', 'conga', 'ride', 'crash', 'shaker', 'cowbell'] as const).map((id) => ({
    id, label: id === 'kick' || id === 'snare' || id === 'hat' ? KIND_LABEL[id] : PARTS[id].label,
  })),
];
export const NEW_TRACKS: { id: NewTrack; label: string }[] = [
  ...NEW_DRUMS,
  ...(['bass', 'lead', 'chord', 'bell', 'sampler'] as const).map((k) => ({ id: k, label: KIND_LABEL[k] })),
];
/** the drums a whole kit is made of, each a channel of its own */
export const BEAT: NewTrack[] = ['kick', 'hat', 'open', 'snare', 'clap', 'tom'];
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

/** A colour no track has yet; when all are taken, the one fewest have. */
export function freeColor(p: Project): number {
  const count = Array.from({ length: CLIP_COLORS }, () => 0);
  for (const t of p.tracks) count[t.color % CLIP_COLORS]++;
  return count.indexOf(Math.min(...count));
}

export function addTrack(p: Project, what: NewTrack): boolean {
  if (p.tracks.length >= MAX_TRACKS) return false;
  const part = what in PARTS ? PARTS[what as Part] : null;
  const kind = part?.kind ?? (what as TrackKind);
  const st = START[kind];
  const t = track(uniqueName(p, part?.label ?? KIND_LABEL[kind]), kind, part?.vol ?? st.vol, st.a, st.b, st.duck, freeColor(p));
  t.preset = part?.preset ?? DEFAULT_PRESET[kind];
  p.tracks.push(t);
  for (const pt of p.patterns) {
    pt.steps.push(Array.from({ length: Math.max(pt.length, pt.steps[0]?.length ?? 0) }, emptyStep));
    pt.trackLen.push(pt.length);
    pt.has.push(false);
    pt.follow?.push(null);
    pt.timbre?.push(null);
    for (const e of pt.between ? [pt.between.a, pt.between.b] : []) if (typeof e !== 'number') e.push(null);
  }
  for (const m of p.muteScenes) if (m) { m.muted.push(false); m.solo.push(false); }
  return true;
}

/** Adds a whole drum kit, or nothing when there is no room for all of it. */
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

/** The channels of a kit. */
export type KitPart = 'kick' | 'closed' | 'open' | 'snare' | 'clap' | 'tom';
/** snare and hat tracks that are not the kit's snare and closed hat */
const OTHER = /^(clap|rim|tom|conga|open|ride|crash|shaker|cowbell)/;

/**
 * Which track is which drum of the kit, by its sound, else by its name. A project with one snare or hat has it as
 * the snare or the closed hat, whatever it sounds like; a drum the project lacks is not listed.
 */
export function kitParts(tracks: Pick<Project['tracks'][number], 'kind' | 'preset' | 'name'>[]): Partial<Record<KitPart, number>> {
  const out: Partial<Record<KitPart, number>> = {};
  const put = (part: KitPart, i: number) => { if (i >= 0) out[part] = i; };
  const first = (kind: TrackKind, ok: (t: (typeof tracks)[number]) => boolean = () => true) =>
    tracks.findIndex((t, i) => t.kind === kind && !Object.values(out).includes(i) && ok(t));
  const main = (kind: TrackKind) => {
    const i = first(kind, (t) => !OTHER.test(t.preset) && !OTHER.test(t.name.toLowerCase()));
    return i >= 0 ? i : first(kind);
  };
  const special = (kind: TrackKind, sound: string, name: string) => {
    const i = first(kind, (t) => t.preset.startsWith(sound));
    return i >= 0 ? i : first(kind, (t) => t.name.toLowerCase().startsWith(name));
  };
  put('kick', first('kick'));
  put('closed', main('hat'));
  put('snare', main('snare'));
  put('open', special('hat', 'open', 'open hat'));
  put('clap', special('snare', 'clap', 'clap'));
  put('tom', special('snare', 'tom', 'tom'));
  return out;
}

/** The drums a written beat goes to: the kit's. A crash on every hat would be no beat. */
export const beatTracks = (tracks: Parameters<typeof kitParts>[0]): number[] => Object.values(kitParts(tracks)).sort((a, b) => a - b);

/** Keep the tracks listed in `order` (new index → old index) and carry every per-track structure along. */
function reorder(p: Project, order: number[]) {
  const pick = <T>(a: T[]) => order.map((o) => a[o]);
  const to = new Map(order.map((o, n) => [o, n]));
  const ends = (e: End): End => (typeof e === 'number' ? e : pick(e));
  p.tracks = pick(p.tracks).map((t) => {
    if (!t.devices.some((d) => d.params.key)) return t;
    // a compressor goes on listening to the same track, or to its own when that one is gone
    return { ...t, devices: t.devices.map((d) => (d.params.key ? { ...d, params: { ...d.params, key: (to.get(d.params.key - 1) ?? -1) + 1 } } : d)) };
  });
  for (const pt of p.patterns) {
    pt.steps = pick(pt.steps);
    pt.trackLen = pick(pt.trackLen);
    pt.has = pick(pt.has);
    if (pt.follow) pt.follow = order.map((o) => pt.follow![o] ?? null);
    if (pt.timbre) pt.timbre = order.map((o) => pt.timbre![o] ?? null);
    if (pt.auto) pt.auto = pt.auto.filter((e) => to.has(e.track)).map((e) => ({ ...e, track: to.get(e.track)! }));
    if (pt.between) {
      const { a, b, shape, first, last } = pt.between;
      const moved = (list?: number[]) => (list ?? []).flatMap((t) => (to.has(t) ? [to.get(t)!] : []));
      pt.between = { a: ends(a), b: ends(b), shape, ...rideOrder({ first: moved(first), last: moved(last) }, order.length) };
    }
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
