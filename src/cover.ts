/**
 * A project's cover: its own beat, drawn. The fullest scene over two bars, one band per instrument, melodies taller than drums.
 * Pure, so it is tested; ui/Cover.svelte only paints it.
 */
import { arrBars } from './arrangement';
import type { Project } from './model';
import { clipLen, columns, isDrum, timeline, type Thumb } from './simple';

/** A mark of the cover, in 0..1 of its width and height. `c`: the track's colour index. */
export interface Mark extends Thumb { h: number; c: number }

const STEPS = 32;
/** a melody needs room for its contour, a drum is a line */
const TALL = 2.5;

/** The scene with the most instruments; of equals the first. -1: there are no clips. */
export function fullestScene(p: Project): number {
  let best = -1;
  let most = 0;
  p.patterns.forEach((pt, i) => {
    // a ride holds the instruments of both places it joins
    const n = pt.between ? 0 : p.tracks.filter((_, t) => pt.has[t]).length;
    if (n > most) { most = n; best = i; }
  });
  return best;
}

export function coverOf(p: Project): Mark[] {
  const scene = fullestScene(p);
  return scene < 0 ? [] : coverOfState(p, p.tracks.map((_, t) => (p.patterns[scene].has[t] ? scene : null)));
}

/** The same picture of a state of the whole track (a place of the map): every track draws the clip it plays there. */
export function coverOfState(p: Project, state: (number | null)[]): Mark[] {
  const rows = columns(p).flatMap((c) => { const scene = state[c.tracks[0]]; return scene == null ? [] : [{ c, scene }]; });
  if (!rows.length) return [];
  const all = rows.reduce((n, { c }) => n + (isDrum(c.kind) ? 1 : TALL), 0);
  const steps = Math.min(STEPS, Math.max(...rows.map(({ c, scene }) => clipLen(p, c, scene))));
  const out: Mark[] = [];
  let top = 0;
  for (const { c, scene } of rows) {
    const tall = (isDrum(c.kind) ? 1 : TALL) / all;
    const len = clipLen(p, c, scene);
    const h = isDrum(c.kind) ? tall * 0.6 : tall * 0.2;
    const notes = timeline(p, c, scene);
    // a shorter loop goes round until the picture ends, as it does when it plays
    for (let from = 0; from < steps; from += len) {
      for (const n of notes) {
        const at = from + n.x * len;
        if (at >= steps) continue;
        out.push({ x: at / steps, w: Math.min(n.w * len, steps - at) / steps, y: top + n.y * (tall - h), h, c: c.color });
      }
    }
    top += tall;
  }
  return out;
}

/** What the list of projects says about one besides its name. `seconds`: how long its song is, when it has one. */
export function lookOf(p: Project | undefined): { cover: Mark[]; seconds?: number } {
  try {
    if (!p) return { cover: [] };
    const bars = arrBars(p.arr ?? []);
    return { cover: coverOf(p), ...(bars ? { seconds: (bars * 240) / p.bpm } : {}) };
  } catch {
    // a project of an older version is only brought up to date when it is opened
    return { cover: [] };
  }
}
