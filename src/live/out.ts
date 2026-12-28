import type { Engine, NoteSink, OutNote } from '../engine/engine';
import { canSlide } from '../engine/sequencer';
import { isMelodic, type Track, type TrackKind } from '../model';
import type { Store } from '../store/store';
import type { Link } from './link';

/**
 * Groove plays into Live: its notes also go to Groove Link, which plays them into its MIDI port at the moment they are
 * heard, each track on a channel of its own. Groove's own synths and drums can then fall silent.
 */

/** the channel of drum racks and drum machines */
export const DRUM_CHANNEL = 10;
/** how far ahead of its moment a note can be sent, in ms, to make up for what Live adds */
export const EARLY_MAX = 100;
const KEY = 'groove.tolive';
/** readings of the two clocks kept, and how far one may stray from them before they are thrown away as stale */
const READINGS = 64;
const JUMP_MS = 30;

export interface OutSettings {
  on: boolean;
  /** Groove's synths and drums are not heard meanwhile */
  silent: boolean;
  /** all drums on channel 10, for one Drum Rack */
  drums: boolean;
  /** ms */
  early: number;
}

const DEFAULTS: OutSettings = { on: false, silent: true, drums: false, early: 0 };

function clean(v: Partial<OutSettings> | null): OutSettings {
  const flag = (x: unknown, d: boolean) => (typeof x === 'boolean' ? x : d);
  const early = typeof v?.early === 'number' && Number.isFinite(v.early) ? Math.min(EARLY_MAX, Math.max(0, Math.round(v.early))) : DEFAULTS.early;
  return { on: flag(v?.on, DEFAULTS.on), silent: flag(v?.silent, DEFAULTS.silent), drums: flag(v?.drums, DEFAULTS.drums), early };
}

const isDrum = (kind: TrackKind) => kind === 'kick' || kind === 'snare' || kind === 'hat';

/** Each track's channel, 1 to 16, in order (past the last they start over); with `drums` every drum is on 10 and the others skip it. */
export function channelsOf(tracks: Pick<Track, 'kind'>[], drums: boolean): number[] {
  const free = Array.from({ length: 16 }, (_, i) => i + 1).filter((c) => !drums || c !== DRUM_CHANNEL);
  let next = 0;
  return tracks.map((t) => (drums && isDrum(t.kind) ? DRUM_CHANNEL : free[next++ % free.length]));
}

/** The tracks of each channel in use, by channel. */
export function channelRows(tracks: Pick<Track, 'kind' | 'name'>[], drums: boolean): { ch: number; names: string[] }[] {
  const by = new Map<number, string[]>();
  channelsOf(tracks, drums).forEach((ch, i) => by.set(ch, [...(by.get(ch) ?? []), tracks[i].name]));
  return [...by].sort((a, b) => a[0] - b[0]).map(([ch, names]) => ({ ch, names }));
}

/** Snares and hats are told apart by their sound: the first part of a preset's name. */
const PARTS: Record<'snare' | 'hat', [string, number][]> = {
  snare: [['clap', 39], ['rim', 37], ['tom', 45], ['conga', 63]],
  hat: [['open', 46], ['ride', 51], ['crash', 49], ['cowbell', 56], ['shaker', 70]],
};

/** Which key a drum or a slice sits on: the General MIDI drum map; slices go up from C1, as in Simpler and Drum Rack. */
export function drumKey(t: Pick<Track, 'kind' | 'preset' | 'slices'>, note: number): number {
  if (t.kind === 'kick') return 36;
  if (t.kind === 'snare' || t.kind === 'hat') return PARTS[t.kind].find(([name]) => t.preset.startsWith(name))?.[1] ?? (t.kind === 'snare' ? 38 : 42);
  return 36 + Math.min(Math.max(1, t.slices) - 1, Math.max(0, note));
}

/** The keys one hit of a track plays. A bass and a lead sound one note at a time, as they do here. */
export function keysOf(t: Track, notes: number[], tune = t.params.tune): number[] {
  if (!isMelodic(t.kind)) return [drumKey(t, notes[0] ?? 0)];
  return (canSlide(t.kind) ? notes.slice(0, 1) : notes).map((n) => Math.min(127, Math.max(0, Math.round(n + tune))));
}

export interface OutDeps {
  engine: Pick<Engine, 'sink' | 'setSilent' | 'audioToPerf'>;
  store: Pick<Store, 'get'>;
  link: Pick<Link, 'status' | 'midi' | 'shift' | 'play' | 'release' | 'quiet'>;
  storage?: Storage | null;
  now?: () => number;
}

export class LiveOut implements NoteSink {
  settings: OutSettings;
  onChange: (() => void) | null = null;
  /** Groove's synths and drums just fell silent */
  onSilent: (() => void) | null = null;
  private going = false;
  private silent = false;
  /** the page's clock less the audio clock, in ms, as read lately */
  private offsets: number[] = [];
  private storage: Storage | null;
  private now: () => number;

  constructor(private deps: OutDeps) {
    let st: Storage | null = deps.storage ?? null;
    if (deps.storage === undefined) { try { st = localStorage; } catch { st = null; } }
    this.storage = st;
    this.now = deps.now ?? (() => performance.now());
    let saved: Partial<OutSettings> | null = null;
    try { saved = JSON.parse(st?.getItem(KEY) ?? 'null') as Partial<OutSettings> | null; } catch { /* as new */ }
    this.settings = clean(saved);
  }

  /** Turned on, and there is a Groove Link that can play the notes. */
  get active() { return this.settings.on && this.deps.link.status === 'on' && this.deps.link.midi !== null; }

  set(patch: Partial<OutSettings>) {
    this.settings = clean({ ...this.settings, ...patch });
    try { this.storage?.setItem(KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
    this.sync();
    this.onChange?.();
  }

  /** Follows the settings and the connection: called whenever either changes. */
  sync() {
    const active = this.active;
    if (this.going && !active) this.deps.link.quiet();
    this.going = active;
    this.deps.engine.sink = active ? this : null;
    const silent = active && this.settings.silent;
    this.deps.engine.setSilent(silent);
    if (silent && !this.silent) this.onSilent?.();
    this.silent = silent;
  }

  note({ track, notes, vel, time, len, tune }: OutNote): (() => void) | null {
    const { store, engine, link } = this.deps;
    const tracks = store.get().tracks;
    const t = tracks[track];
    if (!t) return null;
    const ch = channelsOf(tracks, this.settings.drums)[track] - 1;
    // a hand's note goes at once; a sequenced one when it is heard here, as the Link session counts it
    const at = time === null ? this.now() : this.heard(time) - link.shift - this.settings.early;
    const v = Math.min(127, Math.max(1, Math.round(vel * 127)));
    const keys = keysOf(t, notes, tune);
    for (const n of keys) link.play(ch, n, v, at, len === null ? null : len * 1000);
    return len === null ? () => keys.forEach((n) => link.release(ch, n, this.now())) : null;
  }

  quiet() { this.deps.link.quiet(); }

  /**
   * When audio time `time` is heard, on the page's clock. The audio clock moves in blocks, so one reading of the two
   * clocks can be a block out, which is enough to hear on a drum: the lowest of the recent ones is the truest.
   */
  private heard(time: number): number {
    const d = this.deps.engine.audioToPerf(time) - time * 1000;
    // the audio was suspended, or goes to another device now
    if (this.offsets.length && Math.abs(d - Math.min(...this.offsets)) > JUMP_MS) this.offsets = [];
    this.offsets.push(d);
    if (this.offsets.length > READINGS) this.offsets.shift();
    return time * 1000 + Math.min(...this.offsets);
  }
}
