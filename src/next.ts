import { arrBars, blocksAt } from './arrangement';
import { clipsByTrack, trackIdea } from './trackideas';
import { holdsNotes } from './engine/sequencer';
import type { Role } from './lab/build';
import { planSong, roleTracks } from './lab/guide';
import type { Project } from './model';
import { parts } from './parts';
import type { Store } from './store/store';

/**
 * "What next?": the one thing this project lacks most, from an empty grid to a track that can be sent. The parts come
 * first, then the song, the mix and the way out. Pure, so it is tested; the bar is ui/NextBar.svelte.
 */
export type StepId = 'beat' | 'bass' | 'chords' | 'melody' | 'song' | 'longer' | 'break' | 'mix' | 'share';
export type NextStep =
  | { id: 'beat' | 'bass' | 'chords' | 'melody'; role: Role; /** the scene to write it in */ scene: number }
  | { id: 'song'; /** the scene that is laid out */ scene: number }
  | { id: 'longer'; seconds: number }
  | { id: 'break'; /** the bar the drums leave */ bar: number }
  | { id: 'mix' | 'share' };

/** A song under this many seconds is still a sketch. */
export const SHORT_SECONDS = 40;
/** Under this many bars there is nothing for a break to interrupt. */
const BREAK_BARS = 16;
/** From this tempo up a loop is laid out with drops, below it with verses. */
const CLUB_BPM = 112;

/** The scene with the most tracks playing, the open one when several have as many. */
export function mainScene(p: Project): number {
  const full = p.patterns.map((pt) => (pt.between ? 0 : p.tracks.filter((_, t) => holdsNotes(pt, t)).length));
  return full.reduce((best, n, s) => (n > full[best] ? s : best), p.current);
}

/** The bar before the second half of a song that plays the same clips from start to end; null when it changes, or is short. */
function breakBar(p: Project): number | null {
  const bars = arrBars(p.arr);
  if (bars < BREAK_BARS || new Set(parts(p).map((x) => x.clips.join())).size > 1) return null;
  const bar = Math.floor(bars / 8) * 4 - 1;
  const drums = roleTracks(p, 'beat');
  const on = blocksAt(p.arr, bar).map((b) => b.track);
  // drums alone would leave silence, and without drums there is nothing to take out
  return on.some((t) => drums.includes(t)) && on.some((t) => !drums.includes(t)) ? bar : null;
}

/** `past`: the steps that were done or turned down in this project. Null: nothing left to suggest. */
export function nextStep(p: Project, past: readonly StepId[] = []): NextStep | null {
  const scene = mainScene(p);
  const plays = (t: number) => p.patterns.some((pt) => holdsNotes(pt, t));
  const has = (role: Role) => roleTracks(p, role).some(plays);
  // a recording can be anything: a voice, a riff, a whole loop
  const audio = p.tracks.some((t, i) => t.kind === 'sampler' && plays(i));
  const steps: (NextStep | null)[] = [];
  if (!has('beat')) steps.push({ id: 'beat', role: 'beat', scene });
  if (!has('bass')) steps.push({ id: 'bass', role: 'bass', scene });
  if (!has('chords') && !audio) steps.push({ id: 'chords', role: 'chords', scene });
  if (!has('lead') && !has('bells') && !audio) steps.push({ id: 'melody', role: 'lead', scene });
  // a song of nothing is no use: what follows waits for the first notes
  if (p.tracks.some((_, t) => plays(t))) {
    const bars = arrBars(p.arr);
    const seconds = Math.round((bars * 240) / p.bpm);
    if (!bars) steps.push({ id: 'song', scene });
    else {
      if (seconds < SHORT_SECONDS) steps.push({ id: 'longer', seconds });
      const bar = breakBar(p);
      if (bar !== null) steps.push({ id: 'break', bar });
    }
    steps.push({ id: 'mix' }, { id: 'share' });
  }
  return steps.find((s) => s && !past.includes(s.id)) ?? null;
}

/**
 * The clips as a song, one undo step. A track with several clips changes between them; a single loop gets a varied copy
 * to change to. False when there is nothing to lay out.
 */
export function makeSong(store: Store, seed: number, label: (s: string) => string = (s) => s): boolean {
  const p = store.get();
  const club = p.bpm >= CLUB_BPM;
  const named = <T extends { label: string }>(marks: T[]) => marks.map((m) => ({ ...m, label: label(m.label) }));
  if (clipsByTrack(p).some((c) => c.length > 1)) {
    const idea = trackIdea(p, club ? 'drop' : 'hook');
    return !!idea && store.arrIdea(idea.arr, named(idea.marks));
  }
  const plan = planSong(p, mainScene(p), club ? 'club' : 'song', seed);
  if (!plan) return false;
  store.arrSong({ ...plan, marks: named(plan.marks) });
  return true;
}

// --- what is remembered in the browser ---

const KEY = 'groove.next';
/** projects whose answers are kept, the latest ones */
const KEEP = 50;
type Box = Pick<Storage, 'getItem' | 'setItem'> | null;
interface Memory { /** the bar was closed */ off: boolean; past: [project: string, steps: StepId[]][] }

function load(storage: Box): Memory {
  try {
    const m = JSON.parse(storage?.getItem(KEY) ?? '{}') as Partial<Memory> | null;
    const past = Array.isArray(m?.past) ? m.past.filter((x) => Array.isArray(x) && typeof x[0] === 'string' && Array.isArray(x[1])) : [];
    return { off: m?.off === true, past };
  } catch { return { off: false, past: [] }; }
}
function save(storage: Box, m: Memory) {
  try { storage?.setItem(KEY, JSON.stringify(m)); } catch { /* private mode: it is asked again next time */ }
}

export const nextOn = (storage: Box) => !load(storage).off;
export const setNextOn = (storage: Box, on: boolean) => save(storage, { ...load(storage), off: !on });
export const pastSteps = (storage: Box, project: string): StepId[] => load(storage).past.find(([id]) => id === project)?.[1] ?? [];
export function setPastSteps(storage: Box, project: string, steps: StepId[]) {
  const m = load(storage);
  save(storage, { ...m, past: [...m.past.filter(([id]) => id !== project), ...(steps.length ? [[project, steps] as [string, StepId[]]] : [])].slice(-KEEP) });
}
