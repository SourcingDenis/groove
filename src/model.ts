import { fillParams, isDeviceKind } from './devices';
import { cleanLfo } from './lfo';
import { cleanPump, type Pump } from './pump';
import type { VoiceConfig } from './presets';

export type TrackKind = 'kick' | 'snare' | 'hat' | 'bass' | 'lead' | 'chord' | 'bell' | 'sampler';

export type ArpMode = 'off' | 'up' | 'down' | 'updown' | 'random';
export const ARP_MODES: { id: ArpMode; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'up', label: 'Up' },
  { id: 'down', label: 'Down' },
  { id: 'updown', label: 'Up-down' },
  { id: 'random', label: 'Random' },
];
/** Tracks the arpeggiator applies to (they take several notes per step). */
export const hasArp = (kind: TrackKind) => kind === 'chord' || kind === 'bell';

/** When a step plays relative to the FILL button on the Live page. */
/** When a step plays: always, only while FILL is held / not held, only on the clip's first pass / on every other pass. */
export type StepCond = 'always' | 'fill' | 'nofill' | 'first' | 'notfirst';

/** Per-step sound overrides ("parameter locks"). Unset keys use the track's own value. */
export interface StepLocks {
  tone?: number;
  decay?: number;
  tune?: number;
  sendA?: number;
  sendB?: number;
}

export interface Step {
  on: boolean;
  /** MIDI note numbers for melodic tracks; slice index (0-based) for the sampler; ignored by drums. */
  notes: number[];
  /** 0..1 */
  vel: number;
  /** 0..1 chance the step plays */
  prob: number;
  /** 1..4 evenly spaced hits inside the step */
  ratchet: number;
  /** -0.5..0.5 of a step: negative rushes, positive drags */
  nudge: number;
  /** how far off the grid it was played, before quantizing scaled it down to `nudge` (see quantize.ts); unset when it was not played by hand */
  played?: number;
  /** bass/lead: glide into this note from the one before instead of a new attack */
  slide?: boolean;
  /** how many steps the note lasts (melodic tracks); 1 or unset = one step */
  len?: number;
  /** louder and brighter */
  accent?: boolean;
  cond?: StepCond;
  /** [a, b]: plays on the a-th of every b passes through the track's loop (1:2, 3:4…); combined with `cond` */
  every?: [number, number];
  locks?: StepLocks;
  /** which of the scene's sounds this note has (`Pattern.timbre`); the first when unset (timbre.ts) */
  of?: number;
}

/** Macro knobs shown on the Sound page. Which ones apply depends on the track kind (see MACROS). */
export interface SoundParams {
  tune: number; // semitones
  decay: number; // 0..1, 0.5 = default length
  tone: number; // 0..1 brightness (low-pass)
}

export type DeviceKind = 'eq8' | 'eq' | 'comp' | 'filter' | 'sat' | 'heat' | 'crush' | 'delay' | 'reverb' | 'space' | 'chorus' | 'phaser' | 'width';

/** One effect in a track's chain (see devices.ts for the parameters of each kind). */
export interface Device {
  id: string;
  kind: DeviceKind;
  on: boolean;
  params: Record<string, number>;
}

export const MAX_DEVICES = 6;

export type LfoShape = 'sine' | 'triangle' | 'saw' | 'square' | 'random';
/** A slow (or fast) wave that moves one setting of a track in time with the beat (see lfo.ts). */
export interface Lfo {
  id: string;
  on: boolean;
  /** tone | vol | pan | d:<deviceId>.cutoff */
  target: string;
  shape: LfoShape;
  /** steps per cycle, one of LFO_RATES */
  rate: number;
  /** 0..1 */
  depth: number;
}
export const MAX_LFOS = 2;

export interface Track {
  name: string;
  kind: TrackKind;
  /** dB */
  vol: number;
  /** -1..1 */
  pan: number;
  /** 0..1 send levels: A = delay, B = reverb */
  sendA: number;
  sendB: number;
  /** id of the built-in preset (see presets.ts) */
  preset: string;
  /** an evolved sound of its own; when set it replaces the built-in preset's voice (see lab/genome.ts) */
  patch?: VoiceConfig;
  params: SoundParams;
  arp: ArpMode;
  /** 0..1 how far a kick pulls this track down (sidechain ducking) */
  duck: number;
  /** a sidechain curve of its own; absent: the project's */
  pump?: Pump;
  muted: boolean;
  solo: boolean;
  /** id of a Blob in IndexedDB. On a sampler: what is sliced. On any other track: a sound it plays instead of its preset. */
  sample: string | null;
  sampleName: string;
  slices: number;
  /** where the cuts are, 0..1; absent = slices of one length (see slices.ts) */
  cuts?: number[];
  /** the note the sample is, as a MIDI number with cents: a melodic track plays it higher and lower from there */
  root?: number;
  /** the sample goes round for as long as a note lasts */
  loop?: boolean;
  /** effects after the instrument, in order */
  devices: Device[];
  /** absent = nothing moves by itself */
  lfos?: Lfo[];
  /** index into the clip palette (--clip-N); the colour of this track's column in Session */
  color: number;
  /** on the map this track keeps the clip of this scene, wherever the point is (map.ts); absent = it goes along */
  pin?: number;
}

/** A sound a scene gives a track in place of the track's own. */
export interface Timbre { preset: string; patch?: VoiceConfig }

export interface Pattern {
  name: string;
  /** the clip: 16, 32, 64 or 128 steps. Pattern switches and the song advance on it. */
  length: number;
  /** steps per track, 1..length; a shorter track loops on its own (polymeter) */
  trackLen: number[];
  /** steps[trackIndex][stepIndex] */
  steps: Step[][];
  /** has[track]: this scene holds a clip for the track (a slot of the Session grid) */
  has: boolean[];
  /** automation curves of this scene's clips; they loop with the clip */
  auto?: Envelope[];
  /** follow[track]: what the clip does after it has played a while (Session only); unset = loop forever */
  follow?: (Follow | null)[];
  /** where the scene lies on the map (map.ts) once it was put there by hand: 0..1 from empty to full, 0..1 from dark to bright */
  at?: [number, number];
  /** a ride: this scene was worked out from the two places it joins, and is again whenever they change */
  between?: Ride;
  /** timbre[track]: the sounds its notes have here, the first being the scene's own; null in the list: the track's (timbre.ts) */
  timbre?: ((Timbre | null)[] | null)[];
}

/** What the whole track does at one place of the map: the scene each track takes its clip from, null where it is silent. */
export type State = (number | null)[];
/** An end of a ride: a scene, or the clips that a part of the song chose from several. */
export type End = number | State;
/** even: a steady walk · late: most of it at the end · drop: kick and bass are gone in the last bar */
export type RideShape = 'even' | 'late' | 'drop';
export const RIDE_SHAPES: RideShape[] = ['even', 'late', 'drop'];
/** Which tracks make their way before the others in a ride, and which after them; the rest take all of it. */
export interface RideOrder { first?: number[]; last?: number[] }
export interface Ride extends RideOrder { a: End; b: End; shape: RideShape }

/** An order as it is kept: tracks there are, sorted, each in one of the two lists, and no empty list. */
export function rideOrder(o: RideOrder, tracks: number): RideOrder {
  const clean = (list: number[] | undefined, but: number[]) => [...new Set(list ?? [])].filter((t) => Number.isInteger(t) && t >= 0 && t < tracks && !but.includes(t)).sort((a, b) => a - b);
  const first = clean(o.first, []);
  const last = clean(o.last, first);
  return { ...(first.length && { first }), ...(last.length && { last }) };
}

/**
 * A clip's follow action: after `bars` bars, with probability `chance`, the track switches by itself to
 * another clip in its column (next / previous scene, the first one, any, any other) or stops.
 */
export interface Follow {
  action: FollowAction;
  bars: number;
  /** 0..1 */
  chance: number;
}
export type FollowAction = 'next' | 'prev' | 'first' | 'random' | 'other' | 'stop';
export const FOLLOW_BARS = [1, 2, 4, 8, 16];
export const FOLLOW_ACTIONS: FollowAction[] = ['next', 'prev', 'first', 'random', 'other', 'stop'];

/** One parameter's curve inside a clip: points sit at steps from the clip start, v is the real value. */
export interface Envelope {
  track: number;
  /** vol | pan | sendA | sendB | tone | decay | tune | d:<deviceId>.<key> */
  param: string;
  points: { t: number; v: number }[];
}

/** A stretch of the arrangement: the clip of `scene` on `track`, looping, from bar `start` for `bars` bars. */
export interface ArrBlock {
  track: number;
  scene: number;
  /** bars from the start (a bar is 16 steps) */
  start: number;
  bars: number;
  /** the bar of the clip the block begins with, when it was split off a longer one; none = the clip's beginning */
  from?: number;
}

/** A labelled section start on the timeline. */
export interface Mark {
  bar: number;
  label: string;
}

/** A stretch of the timeline that plays over and over instead of the whole arrangement. */
export interface ArrLoop {
  start: number;
  bars: number;
}

export type ScaleId = 'chromatic' | 'major' | 'minor' | 'dorian' | 'phrygian' | 'pentaMinor' | 'blues';

export interface Key {
  /** pitch class of the tonic, 0 = C */
  root: number;
  scale: ScaleId;
}

/** A shared beat (store/shared.ts) that a project was made from. */
export interface Origin { id: string; name: string; author: string }

export interface Project {
  version: number;
  bpm: number;
  swing: number;
  tracks: Track[];
  patterns: Pattern[];
  /** pattern currently being edited / playing */
  current: number;
  /** the timeline; plays instead of the Session launches while `mode` is 'arrangement' */
  arr: ArrBlock[];
  mode: 'session' | 'arrangement';
  /** loop range of the timeline; null = the whole arrangement loops */
  arrLoop?: ArrLoop | null;
  /** section markers above the timeline (Intro, Drop…), sorted by bar */
  marks?: Mark[];
  /** seconds for a ducked track to come back up after a kick */
  duckRelease: number;
  /** the sidechain as a drawn curve; absent: the plain duck with `duckRelease` */
  pump?: Pump;
  /** note editor and keyboards offer only the notes of this key */
  key: Key;
  /** saved mute/solo states for the Live page; null = empty slot */
  muteScenes: (MuteScene | null)[];
  /** launch quantisation of Session clips, in steps (1 = at once) */
  quant: number;
  /** master fader, dB (-60 and below = silent) */
  master: number;
  /** the warm master bus and the room reverb (engine/bus.ts); absent = off, as in every project from before it */
  glue?: boolean;
  /** what this is a remix of; absent = made from nothing */
  from?: Origin;
}

export interface MuteScene {
  muted: boolean[];
  solo: boolean[];
}

export const PROJECT_VERSION = 5;
export const QUANTS = [1, 4, 8, 16, 32, 64];
export const CLIP_COLORS = 14;
/** clip lengths in steps: 1, 2, 4 and 8 bars */
export const LENGTHS = [16, 32, 64, 128];
export const MAX_STEPS = 128;
/** what a new part is long, when nothing in the scene says otherwise */
export const NEW_BARS = 8;
export const MUTE_SCENES = 4;
export const DUCK_RELEASE_DEFAULT = 0.18;
export const PATTERN_COUNT = 16;
export const STEPS = 16;
export const BASS_DEFAULT_NOTE = 36; // C2

/** The track plays a sound of its own from a sample, not its preset (a sampler is another thing: it plays slices). */
export const isSampled = (t: Pick<Track, 'kind' | 'sample'>): boolean => t.kind !== 'sampler' && !!t.sample;
/** What a sample is taken for when its pitch is not known: C4. */
export const NO_ROOT = 60;

/** Tracks whose steps carry pitches (as opposed to drums and sampler slices). */
export const isMelodic = (kind: TrackKind) => kind === 'bass' || kind === 'lead' || kind === 'chord' || kind === 'bell';

/** Tracks that take several notes per step (the editor toggles notes instead of replacing). */
export const isPoly = (kind: TrackKind) => kind === 'chord' || kind === 'bell';

export const DEFAULT_NOTES: Partial<Record<TrackKind, number[]>> = {
  bass: [BASS_DEFAULT_NOTE],
  lead: [60],
  chord: [60, 64, 67],
  bell: [72],
};
export const SLICE_OPTIONS = [1, 4, 8, 16];

export interface Macro {
  key: keyof SoundParams;
  label: string;
  min: number;
  max: number;
  step: number;
}

const TUNE: Macro = { key: 'tune', label: 'Tune', min: -12, max: 12, step: 1 };
const DECAY: Macro = { key: 'decay', label: 'Length', min: 0, max: 1, step: 0.01 };
const TONE: Macro = { key: 'tone', label: 'Brightness', min: 0, max: 1, step: 0.01 };

export const MACROS: Record<TrackKind, Macro[]> = {
  kick: [TUNE, DECAY, TONE],
  snare: [DECAY, TONE],
  hat: [DECAY, TONE],
  bass: [TUNE, DECAY, TONE],
  lead: [TUNE, DECAY, TONE],
  chord: [TUNE, DECAY, TONE],
  bell: [TUNE, DECAY, TONE],
  sampler: [TUNE, DECAY, TONE],
};

/** What an empty scene is called. */
export const PATTERN_NAMES = [
  'Intro', 'First Light', 'Enter', 'Build', 'Lift', 'Rise', 'Sunrise', 'Sunrise II',
  'Break', 'Drop', 'Groove', 'Twist', 'Return', 'Peak', 'Fade', 'Close',
];

/** What a new track starts with. Saved projects name their presets, so changing one here never changes an old beat. */
export const DEFAULT_PRESET: Record<TrackKind, string> = {
  kick: '909x', snare: '909x', hat: '909x', bass: 'sawx', lead: 'squarex', chord: 'padx', bell: 'bellx', sampler: 'default',
};

export const defaultParams = (): SoundParams => ({ tune: 0, decay: 0.5, tone: 1 });

export const emptyStep = (): Step => ({ on: false, notes: [], vel: 0.9, prob: 1, ratchet: 1, nudge: 0 });

export const hit = (notes: number[] = [], vel = 0.9): Step => ({ ...emptyStep(), on: true, notes, vel });

export function emptyPattern(name: string, trackCount: number, length = STEPS): Pattern {
  return {
    name,
    length,
    trackLen: Array.from({ length: trackCount }, () => length),
    steps: Array.from({ length: trackCount }, () => Array.from({ length }, emptyStep)),
    has: Array.from({ length: trackCount }, () => false),
  };
}

export function track(name: string, kind: TrackKind, vol: number, sendA = 0, sendB = 0, duck = 0, color = 0): Track {
  return {
    name, kind, vol, pan: 0, sendA, sendB, preset: DEFAULT_PRESET[kind], params: defaultParams(), arp: 'off', duck, muted: false, solo: false,
    sample: null, sampleName: '', slices: 8, devices: [], color,
  };
}

/** The beat a plain new project opens with: eight bars, the second four an answer to the first. */
function firstBeat(trackCount: number): Pattern {
  const p = emptyPattern(PATTERN_NAMES[0], trackCount, NEW_BARS * STEPS);
  const [kick, closed, open, snare, clap, tom, bass, , chord] = p.steps;
  // Am F C G · Am F Dm E: the bass note and the chord of each bar
  const bars: [number, number[]][] = [
    [33, [57, 60, 64]], [29, [57, 60, 65]], [36, [55, 60, 64]], [31, [55, 59, 62]],
    [33, [57, 60, 64]], [29, [57, 60, 65]], [38, [57, 62, 65]], [28, [56, 59, 64]],
  ];
  bars.forEach(([root, notes], bar) => {
    const at = (s: number) => bar * STEPS + s;
    const later = bar >= 4;
    const turn = bar % 4 === 3;
    for (const s of [0, 4, 8, 12]) kick[at(s)] = hit([], 1);
    if (bar % 2) kick[at(later ? 10 : 14)] = hit([], 0.7);
    for (const s of [4, 12]) { snare[at(s)] = hit([], 0.9); clap[at(s)] = hit([], 0.7); }
    if (later && !turn) snare[at(7)] = hit([], 0.3);
    if (turn) for (const s of later ? [13, 14, 15] : [14, 15]) tom[at(s)] = hit([], 0.55 + (s - 13) * 0.1);
    for (const s of [0, 4, 8, 12]) closed[at(s)] = hit([], 0.5);
    for (const s of [2, 6, 10, 14]) open[at(s)] = hit([], 0.7);
    if (later) for (const s of [3, 11]) closed[at(s)] = hit([], 0.35);
    for (const s of bar % 2 ? [0, 3, 6, 10] : [0, 6, 10]) bass[at(s)] = hit([root], 0.9);
    if (turn) bass[at(14)] = hit([root + 12], 0.8);
    chord[at(0)] = { ...hit(notes, 0.8), len: later ? 6 : 8 };
    if (later) chord[at(10)] = { ...hit(notes, 0.6), len: 4 };
  });
  return p;
}

export function defaultProject(): Project {
  const tracks: Track[] = [
    track('Kick', 'kick', -4, 0, 0, 0, 0),
    // the whole kit, every drum a channel of its own
    track('Closed hat', 'hat', -18, 0.15, 0, 0, 2),
    { ...track('Open hat', 'hat', -18, 0.15, 0, 0, 3), preset: 'openx' },
    track('Snare', 'snare', -8, 0.1, 0.15, 0, 1),
    { ...track('Clap', 'snare', -8, 0.1, 0.15, 0, 6), preset: 'clapx' },
    { ...track('Tom', 'snare', -8, 0.1, 0.15, 0, 5), preset: 'tomx' },
    track('Bass', 'bass', -8, 0, 0, 0.5, 4),
    track('Lead', 'lead', -12, 0.15, 0.1, 0, 7),
    track('Chord', 'chord', -14, 0, 0.3, 0.6, 9),
    track('Bell', 'bell', -16, 0.2, 0.3, 0, 11),
    track('Sample', 'sampler', -6, 0.1, 0.1, 0, 13),
  ];
  const patterns = PATTERN_NAMES.map((n) => emptyPattern(n, tracks.length));
  // seed the first pattern with a basic beat so Play makes sound immediately
  const p = (patterns[0] = firstBeat(tracks.length));
  p.has = p.steps.map((row) => row.some((s) => s.on));
  return {
    version: PROJECT_VERSION, bpm: 123, swing: 0, tracks, patterns, current: 0, arr: [], mode: 'session', duckRelease: DUCK_RELEASE_DEFAULT,
    key: { root: 9, scale: 'chromatic' },
    muteScenes: Array.from({ length: MUTE_SCENES }, () => null),
    quant: 16,
    master: 0,
    glue: true,
  };
}

/** Rows hold at least `length` steps; they grow when a pattern gets longer and keep their tail when it gets shorter. */
export function ensureRows(p: Pattern, length: number) {
  for (const row of p.steps) while (row.length < length) row.push(emptyStep());
}

import { arrFromSong } from './arrangement';
import { validCuts } from './slices';

/**
 * Brings a saved project up to the current version, or null if it can't be read.
 * v3 → v4: per-track lengths, key, mute scenes.
 * v4 → v5: clip slots (`has`, derived from the notes), track colours, launch quantisation.
 */
export function migrate(raw: unknown): Project | null {
  const p = raw as Project | null;
  if (!p || typeof p !== 'object' || !Array.isArray(p.tracks) || !Array.isArray(p.patterns)) return null;
  if (p.version !== 3 && p.version !== 4 && p.version !== PROJECT_VERSION) return null;
  for (const pt of p.patterns) {
    if (!LENGTHS.includes(pt.length)) pt.length = STEPS;
    if (!Array.isArray(pt.trackLen) || pt.trackLen.length !== p.tracks.length) pt.trackLen = p.tracks.map(() => pt.length);
    ensureRows(pt, pt.length);
    if (!Array.isArray(pt.has) || pt.has.length !== p.tracks.length) pt.has = pt.steps.map((row) => row.some((st) => st.on));
    if (pt.follow !== undefined) {
      const ok = (f: Follow | null | undefined): f is Follow => !!f && FOLLOW_ACTIONS.includes(f.action) && typeof f.bars === 'number' && typeof f.chance === 'number';
      const list = Array.isArray(pt.follow) ? p.tracks.map((_, i) => (ok(pt.follow![i]) ? pt.follow![i] : null)) : [];
      if (list.some((f) => f)) pt.follow = list;
      else delete pt.follow;
    }
    if (pt.at !== undefined && !(Array.isArray(pt.at) && pt.at.length === 2 && pt.at.every((x) => typeof x === 'number' && x >= 0 && x <= 1))) delete pt.at;
    if (pt.timbre !== undefined) {
      const one = (x: unknown): Timbre | null => {
        const s = x as Timbre | null;
        if (!s || typeof s.preset !== 'string') return null;
        return { preset: s.preset, ...(s.patch && typeof s.patch === 'object' && { patch: s.patch }) };
      };
      const lists = Array.isArray(pt.timbre) ? p.tracks.map((_, t) => {
        const list = Array.isArray(pt.timbre![t]) ? pt.timbre![t]!.slice(0, 8).map(one) : [];
        return list.some(Boolean) ? list : null;
      }) : [];
      if (lists.some(Boolean)) pt.timbre = lists;
      else delete pt.timbre;
    }
    pt.steps.forEach((row, t) => row.forEach((s) => {
      if (s.of !== undefined && !(Number.isInteger(s.of) && s.of > 0 && s.of < (pt.timbre?.[t]?.length ?? 0))) delete s.of;
    }));
    if (pt.between !== undefined) {
      const scene = (x: unknown) => Number.isInteger(x) && !!p.patterns[x as number];
      const end = (e: unknown) => scene(e) || (Array.isArray(e) && e.length === p.tracks.length && e.every((x) => x === null || scene(x)));
      if (!pt.between || !end(pt.between.a) || !end(pt.between.b) || !RIDE_SHAPES.includes(pt.between.shape)) delete pt.between;
      else {
        const b = pt.between;
        const order = rideOrder({ first: Array.isArray(b.first) ? b.first : [], last: Array.isArray(b.last) ? b.last : [] }, p.tracks.length);
        delete b.first;
        delete b.last;
        Object.assign(b, order);
      }
    }
  }
  p.tracks.forEach((t) => {
    if (t.root !== undefined && !(typeof t.root === 'number' && t.root >= 0 && t.root <= 127)) delete t.root;
    if (t.loop !== true) delete t.loop;
    if (t.pin !== undefined && !p.patterns[t.pin]) delete t.pin;
    t.devices = (t.devices ?? []).filter((d) => isDeviceKind(d.kind));
    // a setting that did not exist when the project was saved gets the value that sounds as it did then
    for (const d of t.devices) d.params = fillParams(d.kind, d.params);
    if (t.lfos === undefined) return;
    const ok = Array.isArray(t.lfos) ? t.lfos.map((l) => cleanLfo(t, l)).filter((l) => l !== null).slice(0, MAX_LFOS) : [];
    if (ok.length) t.lfos = ok;
    else delete t.lfos;
  });
  for (const t of p.tracks) if (t.cuts !== undefined && !validCuts(t.cuts, t.slices)) delete t.cuts;
  p.tracks.forEach((t, i) => { if (typeof t.color !== 'number') t.color = [0, 1, 2, 4, 7, 9, 11, 13][i % 8]; });
  if (!QUANTS.includes(p.quant)) p.quant = 16;
  if (typeof p.master !== 'number') p.master = 0;
  if (p.glue !== true) delete p.glue;
  for (const t of p.tracks) if (t.pump !== undefined) { const ok = cleanPump(t.pump); if (ok) t.pump = ok; else delete t.pump; }
  if (p.pump !== undefined) { const ok = cleanPump(p.pump); if (ok) p.pump = ok; else delete p.pump; }
  if (p.from !== undefined) {
    const o = p.from;
    if (o && [o.id, o.name, o.author].every((x) => typeof x === 'string')) p.from = { id: o.id, name: o.name.slice(0, 200), author: o.author.slice(0, 60) };
    else delete p.from;
  }
  p.key ??= { root: 9, scale: 'chromatic' };
  if (!Array.isArray(p.muteScenes)) p.muteScenes = Array.from({ length: MUTE_SCENES }, () => null);
  // the old song chain became the arrangement
  const old = p as unknown as { song?: { pattern: number; repeats: number }[]; songMode?: boolean };
  if (!Array.isArray(p.arr)) {
    p.arr = old.song?.length ? arrFromSong(old.song, p) : [];
    p.mode = old.songMode && p.arr.length ? 'arrangement' : 'session';
  }
  if (p.mode !== 'arrangement') p.mode = 'session';
  if (p.arrLoop && (typeof p.arrLoop.start !== 'number' || typeof p.arrLoop.bars !== 'number')) p.arrLoop = null;
  if (p.marks !== undefined) {
    const ok = Array.isArray(p.marks) ? p.marks.filter((m) => m && typeof m.bar === 'number' && typeof m.label === 'string') : [];
    if (ok.length) p.marks = ok.map((m) => ({ bar: Math.max(0, Math.round(m.bar)), label: m.label.slice(0, 40) })).sort((a, b) => a.bar - b.bar);
    else delete p.marks;
  }
  delete old.song;
  delete old.songMode;
  p.version = PROJECT_VERSION;
  return p;
}
