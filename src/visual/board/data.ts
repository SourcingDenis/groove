import { arrBars, BAR_STEPS, blockAt, clipBar, songNext } from '../../arrangement';
import type { PlayPosition } from '../../engine/engine';
import { audibleTracks, STOP, trackStep } from '../../engine/sequencer';
import type { ArrLoop, Pattern, Project } from '../../model';
import { parts } from '../../parts';

/** What the Board draws, worked out from the project and the position. Pure: no canvas, no clock. */

export interface Section {
  /** first bar (song) or the scene's number (Session) */
  start: number;
  bars: number;
  name: string;
  scene: number;
  /** 0..1 for every bar */
  energy: number[];
}
export interface Sections { song: boolean; items: Section[] }

export const isSong = (p: Pick<Project, 'mode' | 'arr'>) => p.mode === 'arrangement' && p.arr.length > 0;

/** How much a bar of a clip gives: a playing track counts, a busy one counts more, a quiet one less. */
export function clipWeight(p: Pick<Project, 'tracks'>, pt: Pattern | undefined, track: number, from: number): number {
  if (!pt?.has[track]) return 0;
  let n = 0;
  for (let i = 0; i < BAR_STEPS; i++) if (pt.steps[track]?.[trackStep(pt, track, from + i)]?.on) n++;
  return n ? (0.3 + 0.7 * Math.min(1, n / 8)) * 10 ** (Math.max(-60, p.tracks[track].vol) / 40) : 0;
}

/** The parts of the song, or the scenes that hold clips, with their energy against the strongest bar. */
export function sectionsOf(p: Project, silence = 'Silence'): Sections {
  const song = isSong(p);
  const audible = audibleTracks(p);
  const sum = (f: (t: number) => number) => p.tracks.reduce((s, _, t) => s + (audible[t] ? f(t) : 0), 0);
  const items: Section[] = song
    ? parts(p).map((x) => ({
        start: x.start, bars: x.bars, scene: x.scene,
        name: x.label ?? (x.scene < 0 ? silence : p.patterns[x.scene].name),
        energy: Array.from({ length: x.bars }, (_, i) => sum((t) => {
          const b = blockAt(p.arr, t, x.start + i);
          return b ? clipWeight(p, p.patterns[b.scene], t, clipBar(b, x.start + i) * BAR_STEPS) : 0;
        })),
      }))
    : p.patterns.flatMap((pt, scene) => {
        if (!pt.has.some(Boolean)) return [];
        const bars = Math.max(1, Math.ceil(pt.length / BAR_STEPS));
        return [{ start: scene, bars, scene, name: pt.name, energy: Array.from({ length: bars }, (_, i) => sum((t) => clipWeight(p, pt, t, i * BAR_STEPS))) }];
      });
  const top = Math.max(1e-6, ...items.flatMap((x) => x.energy));
  for (const x of items) x.energy = x.energy.map((e) => e / top);
  return { song, items };
}

/** Where the music is: the section and the bar inside it (0-based); -1 when it is in none. */
export function placeIn(s: Sections, pos: Pick<PlayPosition, 'bar' | 'pattern' | 'pos'>): { i: number; bar: number } {
  const i = s.items.findIndex((x) => (s.song ? pos.bar >= x.start && pos.bar < x.start + x.bars : x.scene === pos.pattern));
  if (i < 0) return { i, bar: 0 };
  return { i, bar: s.song ? pos.bar - s.items[i].start : Math.floor(Math.max(0, pos.pos) / BAR_STEPS) % s.items[i].bars };
}

export interface Note { vel: number; len: number; /** 0..1 inside the track's own range */ high: number }
export interface Ring {
  track: number;
  /** it has a clip playing and is not silenced */
  on: boolean;
  /** one per 16th of the bar: the note there, seen from the present (a few steps back, the rest ahead) */
  slots: (Note | null)[];
}

/** A note that has been heard: how many steps of it have sounded, and how lit it still is (full at the hit, calmer while held). */
export function glow(f: { at: number; note: Note | null } | undefined, now: number, stepMs: number) {
  if (!f) return null;
  const steps = (now - f.at) / stepMs;
  // gone soon after it ends
  const over = Math.max(0, steps - (f.note?.len ?? 1));
  return { note: f.note, steps, heat: (0.55 + 0.45 * Math.exp(-steps)) * Math.exp(-over * stepMs / 260) };
}

/** Steps behind the playhead that still show what was played; the others already show what comes. */
export const TRAIL = 4;

export interface Ahead { jump: ArrLoop | null; hold: ArrLoop | null }

/** The tracks that hold a clip anywhere: they are the rings, so a ring does not come and go with its clip. */
export const ringTracks = (p: Project): number[] => p.tracks.flatMap((_, t) => (p.patterns.some((pt) => pt.has[t]) ? [t] : []));

/** lowest and highest note of every track */
export function rangesOf(p: Project): [number, number][] {
  return p.tracks.map((_, t) => {
    let lo = Infinity, hi = -Infinity;
    for (const pt of p.patterns) if (pt.has[t]) for (const s of pt.steps[t] ?? []) if (s.on) for (const n of s.notes) { lo = Math.min(lo, n); hi = Math.max(hi, n); }
    return [lo, hi];
  });
}

export function ringsOf(p: Project, tracks: number[], ranges: [number, number][], pos: PlayPosition, ahead: Ahead = { jump: null, hold: null }): Ring[] {
  const audible = audibleTracks(p);
  const playing = pos.g >= 0;
  const song = isSong(p);
  const step = playing ? pos.step : 0;
  const bar = Math.max(0, pos.bar);
  const nextBar = ahead.jump?.start ?? Math.floor(songNext(p.arr, ahead.hold ?? p.arrLoop, bar * BAR_STEPS + BAR_STEPS - 1) / BAR_STEPS);
  /** the clip and the step in it that sound `d` steps from now */
  const at = (t: number, d: number): [number, number] | null => {
    const now = pos.tracks[t];
    if (song) {
      if (playing && d < 0) return now && now.clip !== null && now.pos + d >= 0 ? [now.clip, now.pos + d] : null;
      const over = step + d >= BAR_STEPS;
      const b = blockAt(p.arr, t, over ? nextBar : bar);
      return b ? [b.scene, clipBar(b, over ? nextBar : bar) * BAR_STEPS + ((step + d) % BAR_STEPS)] : null;
    }
    if (!playing) return d >= 0 ? [p.current, d] : null;
    if (!now) return null;
    if (now.queued !== null && d > 0) {
      const wait = p.quant <= 1 ? 1 : p.quant - (pos.g % p.quant);
      if (d >= wait) return now.queued === STOP ? null : [now.queued, d - wait];
    }
    return now.clip !== null && now.pos + d >= 0 ? [now.clip, now.pos + d] : null;
  };
  const back = playing ? TRAIL : 0;
  return tracks.map((track) => {
    const slots: (Note | null)[] = new Array(BAR_STEPS).fill(null);
    for (let d = -back; d < BAR_STEPS - back; d++) {
      const x = at(track, d);
      const pt = x && p.patterns[x[0]];
      if (!pt?.has[track]) continue;
      const s = pt.steps[track]?.[trackStep(pt, track, x![1])];
      if (!s?.on) continue;
      const [lo, hi] = ranges[track];
      const top = s.notes.length ? Math.max(...s.notes) : NaN;
      slots[(step + d + BAR_STEPS) % BAR_STEPS] = { vel: s.vel, len: s.len ?? 1, high: hi > lo && Number.isFinite(top) ? (top - lo) / (hi - lo) : 0.5 };
    }
    return { track, on: audible[track] && (playing ? pos.tracks[track]?.clip != null : slots.some(Boolean)), slots };
  });
}

/** Bars of the whole song, for the counter. */
export const songBars = (p: Project) => arrBars(p.arr);
