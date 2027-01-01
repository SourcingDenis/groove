import { type Mixed, mixOf, type Place, sharesAt, standing, stateOf } from './map';
import type { Project } from './model';
import { spotIn } from './place';

/**
 * Traces: what you let sound for a long while and did not touch, and that is no place yet. A point between places you stayed
 * at, or a mix of clips from several scenes you left playing. Each is a pale mark on the map that brings the sound back.
 * They are this device's memory of the beat, not part of it. Pure but for the storage at the end.
 */
export interface Trace {
  /** the places it was heard of, with their shares */
  mix: Mixed[];
  /** where the dot stood; none for clips that were launched by hand */
  at?: [number, number];
}

/** Bars something has to sound untouched to leave a trace. */
export const LONG = 8;
/** The most a beat keeps. */
export const MOST = 6;
/** This much of one place and it is that place, not a trace. */
const ON = 0.9;
/** The same spot: no share differs by more than this. */
const NEAR = 0.12;

type Song = Pick<Project, 'patterns' | 'tracks' | 'arr' | 'marks'>;

const round = (v: number) => Math.round(v * 1000) / 1000;

/** What of the sound now heard would be worth a trace: `roam` on the walk, else the clips that play. Null: nothing. */
export function traceOf(p: Song, places: Place[], clips: (number | null)[], roam?: [number, number]): Trace | null {
  if (roam) {
    const mix = mixOf(places, sharesAt(places, ...roam));
    return mix.length && mix[0].w < ON ? { mix, at: [round(roam[0]), round(roam[1])] } : null;
  }
  // one scene, or a part of it, is nothing of your own making
  if (new Set(clips.filter((c) => c !== null)).size < 2) return null;
  const state = [...clips];
  return places.some((q) => q.state.join() === state.join()) ? null : { mix: [{ state, w: 1 }] };
}

const idOf = (t: Trace) => (t.at ? t.at.join() : t.mix[0].state.join());

/** Counts the bars one thing has sounded untouched. */
export class Dwell {
  private id = '';
  private from = 0;
  private done = false;
  private of: unknown;
  /** `what` is heard in bar `bar`, `of` the beat as it is: the trace once it has earned one, else null. */
  hear(what: Trace | null, bar: number, of: unknown): Trace | null {
    const id = what ? idOf(what) : '';
    if (id !== this.id || of !== this.of || bar < this.from) {
      this.id = id;
      this.of = of;
      this.from = bar;
      this.done = false;
    }
    if (!what || this.done || bar - this.from < LONG) return null;
    this.done = true;
    return what;
  }
}

const weight = (t: Trace, state: string) => t.mix.find((m) => m.state.join() === state)?.w ?? 0;
const alike = (a: Trace, b: Trace) => !!a.at === !!b.at && [...a.mix, ...b.mix].every((m) => Math.abs(weight(a, m.state.join()) - weight(b, m.state.join())) <= NEAR);

/** The traces with one more: one like it makes way, and the oldest when there are too many. */
export const withTrace = (list: Trace[], t: Trace): Trace[] => [...list.filter((x) => !alike(x, t)), t].slice(-MOST);

/** A trace whose clips are all still what they were. */
export const alive = (p: Song, t: Trace) => t.mix.every((m) => m.state.length === p.tracks.length && stateOf(p, m.state).join() === m.state.join());

/** Where its mark lies: where the dot stood, while the places are still there; else by the sound. */
export function markAt(p: Song, places: Place[], t: Trace): [number, number] {
  if (t.at && t.mix.every((m) => places.some((q) => q.state.join() === m.state.join()))) return t.at;
  return (t.mix.length > 1 ? spotIn(places, t.mix) : null) ?? t.at ?? standing(p, t.mix[0].state);
}

// --- kept on this device ---

const KEY = 'groove.traces';
/** beats whose traces are remembered; the ones touched longest ago go first */
const BEATS = 40;

type Kept = [id: string, list: Trace[]][];

const isTrace = (t: unknown): t is Trace => {
  const x = t as Trace | null;
  return !!x && Array.isArray(x.mix) && x.mix.length > 0 && x.mix.every((m) => !!m && typeof m.w === 'number' && Array.isArray(m.state))
    && (x.at === undefined || (Array.isArray(x.at) && x.at.length === 2 && x.at.every((v) => typeof v === 'number')));
};

function read(): Kept {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(all) ? (all as Kept).filter((e) => Array.isArray(e) && typeof e[0] === 'string' && Array.isArray(e[1])) : [];
  } catch { return []; }
}

export const loadTraces = (id: string): Trace[] => (read().find((e) => e[0] === id)?.[1] ?? []).filter(isTrace).slice(-MOST);

export function saveTraces(id: string, list: Trace[]) {
  const rest = read().filter((e) => e[0] !== id);
  const all: Kept = list.length ? [...rest, [id, list]] : rest;
  try { localStorage.setItem(KEY, JSON.stringify(all.slice(-BEATS))); } catch { /* full or closed: forgotten at the next visit */ }
}
