import type { TrackState } from './engine/engine';
import { clipsOf, duckSources, noteGate, trackLength } from './engine/sequencer';
import { isMelodic, STEPS, type Project } from './model';
import { columns, isDrum, type Column } from './simple';

/**
 * The Rack: the instruments of a track as devices, one above another, and what each of them is doing now. Pure, so it is tested.
 * Every device shows one bar of 16 steps in the same place, so the playheads of the whole rack stand in one line,
 * and a part with a length of its own is seen leaving it.
 */
export type Unit = Column;

const holds = (p: Project, t: number) => p.patterns.some((pt) => clipsOf(pt)[t]);

/** The devices: what holds a clip anywhere, the drums together as one machine. `spare`: tracks nothing was written for yet. */
export function rackOf(p: Project): { units: Unit[]; spare: number[] } {
  const units = columns(p, true)
    .map((c) => ({ ...c, tracks: c.tracks.filter((t) => holds(p, t)) }))
    .filter((c) => c.tracks.length);
  return { units, spare: p.tracks.flatMap((_, t) => (holds(p, t) ? [] : [t])) };
}

export const isKit = (u: Unit) => u.kind === 'beat' || isDrum(u.kind);

/** The scenes this device has a clip in. */
export const clipsIn = (p: Project, u: Unit): boolean[] => p.patterns.map((pt) => { const has = clipsOf(pt); return u.tracks.some((t) => has[t]); });

/** The scene the device's own Play starts: `prefer` in that order, else the first with a clip. -1: none. */
export function armedScene(p: Project, u: Unit, prefer: number[]): number {
  const has = clipsIn(p, u);
  return prefer.find((s) => has[s]) ?? has.indexOf(true);
}

/** What one track shows: a clip, the step in its loop (-1: it stands still) and the bar of it that is on the display. */
export interface Lane { track: number; scene: number; at: number; len: number; bar: number; bars: number }

/** `state`: the track as it plays, undefined when nothing does; `armed`: the clip shown while the track is silent. */
export function laneOf(p: Project, track: number, state: TrackState | undefined, armed: number): Lane {
  const live = state?.clip ?? null;
  const scene = live ?? armed;
  const pt = p.patterns[scene];
  const len = pt ? trackLength(pt, track) : STEPS;
  const at = live !== null && state!.pos >= 0 ? state!.pos % len : -1;
  return { track, scene, at, len, bar: Math.floor(Math.max(0, at) / STEPS), bars: Math.ceil(len / STEPS) };
}

/** A pad of the drum machine: null past the end of the loop, 0 = empty, else how loud the hit is. */
export function pads(p: Project, l: Lane): (number | null)[] {
  const pt = p.patterns[l.scene];
  const has = clipsOf(pt)[l.track];
  return Array.from({ length: STEPS }, (_, i) => {
    const s = l.bar * STEPS + i;
    if (s >= l.len) return null;
    const step = has ? pt.steps[l.track][s] : undefined;
    return step?.on ? step.vel : 0;
  });
}

export interface RackNote { /** steps from the left edge of the bar */ x: number; w: number; pitch: number; vel: number; on: boolean }

/** The notes of a track with the length they really sound for. */
function notesOf(p: Project, l: Lane) {
  const pt = p.patterns[l.scene];
  if (!pt || !clipsOf(pt)[l.track]) return [];
  const row = pt.steps[l.track];
  const { kind } = p.tracks[l.track];
  const out: { step: number; len: number; pitch: number; vel: number }[] = [];
  for (let i = 0; i < Math.min(l.len, row.length); i++) {
    const s = row[i];
    if (!s.on) continue;
    const len = Math.min(l.len - i, noteGate(row, i, l.len, s.len ?? 1, kind === 'bass' || kind === 'lead'));
    for (const pitch of s.notes) out.push({ step: i, len, pitch, vel: s.vel });
  }
  return out;
}

/** The bar on the display as notes, and the range of the whole clip, so that the picture does not jump from bar to bar. */
export function barNotes(p: Project, l: Lane): { notes: RackNote[]; lo: number; hi: number } {
  const all = notesOf(p, l);
  const from = l.bar * STEPS;
  const pitches = all.map((n) => n.pitch);
  const [lo, hi] = p.tracks[l.track].kind === 'sampler' ? [0, Math.max(0, p.tracks[l.track].slices - 1)] : pitches.length ? [Math.min(...pitches), Math.max(...pitches)] : [0, 0];
  const notes = all.flatMap((n) => {
    const a = Math.max(n.step, from);
    const b = Math.min(n.step + n.len, from + STEPS);
    return b > a ? [{ x: a - from, w: b - a, pitch: n.pitch, vel: n.vel, on: l.at >= n.step && l.at < n.step + n.len }] : [];
  });
  return { notes, lo, hi };
}

/** The pitches that sound at this step, low to high; none on drums and samplers. */
export function sounding(p: Project, l: Lane): number[] {
  if (l.at < 0 || !isMelodic(p.tracks[l.track].kind)) return [];
  return [...new Set(notesOf(p, l).filter((n) => l.at >= n.step && l.at < n.step + n.len).map((n) => n.pitch))].sort((a, b) => a - b);
}

/** Beats until a queued launch happens, counted from step `g`, the one that is heard; at least 1 while it waits. */
export const beatsLeft = (g: number, quant: number): number => (g < 0 ? 1 : Math.ceil((quant - (g % quant)) / 4));

/** The devices the kick pulls down, and the one it is in: the side chain is a cable of its own. */
export function sidechain(p: Project, units: Unit[]): { from: string; to: string[] } | null {
  const kicks = duckSources(p);
  const from = units.find((u) => u.tracks.some((t) => kicks[t]));
  if (!from) return null;
  const to = units.filter((u) => u !== from && u.tracks.some((t) => p.tracks[t].duck > 0)).map((u) => u.id);
  return to.length ? { from: from.id, to } : null;
}
