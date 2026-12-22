import type { Step } from './model';
import { emptyStep } from './model';
import { clampLen, type NoteRect } from './pianoroll';

/**
 * Editing several notes of a piano roll at once. Pure: every function takes a row and returns a new one with
 * its own step objects, so a drag can be worked out again from the row it began with on every move and
 * nothing it passes over is lost.
 */
export interface Note { step: number; pitch: number }
/** Copied notes: steps counted from the first one, each with everything the step carried. */
export interface Fragment {
  /** the step of the clip the first note was on */
  from: number;
  /** steps to the end of the last note, in whole beats: where the next copy goes */
  span: number;
  groups: { at: number; step: Step }[];
}
export interface RowEdit { row: Step[]; sel: Note[] }

const MIN_VEL = 0.05;
const clone = (s: Step): Step => ({
  ...s, notes: [...s.notes], ...(s.locks ? { locks: { ...s.locks } } : {}), ...(s.every ? { every: [s.every[0], s.every[1]] as [number, number] } : {}),
});
export const sameNote = (a: Note, b: Note) => a.step === b.step && a.pitch === b.pitch;
export const has = (sel: Note[], n: Note) => sel.some((x) => sameNote(x, n));
/** The selection with a note added, or taken out when it was in. */
export const toggle = (sel: Note[], n: Note): Note[] => (has(sel, n) ? sel.filter((x) => !sameNote(x, n)) : [...sel, { step: n.step, pitch: n.pitch }]);
export const stepsOf = (sel: Note[]): number[] => [...new Set(sel.map((n) => n.step))].sort((a, b) => a - b);

/** Notes whose bars touch the box between two corners, given in steps (may be fractional) and rows. */
export function inBox(bars: NoteRect[], rowOf: (pitch: number) => number, x0: number, y0: number, x1: number, y1: number): Note[] {
  const [l, r] = x0 < x1 ? [x0, x1] : [x1, x0];
  const [t, b] = y0 < y1 ? [y0, y1] : [y1, y0];
  return bars
    .filter((n) => { const y = rowOf(n.pitch); return y >= 0 && y < b && y + 1 > t && n.step < r && n.step + n.len > l; })
    .map(({ step, pitch }) => ({ step, pitch }));
}

/** The selected notes, step by step, each step with only its selected pitches. */
function lift(row: Step[], sel: Note[]): { at: number; step: Step }[] {
  return stepsOf(sel).flatMap((at) => {
    const s = row[at];
    if (!s?.on) return [];
    const notes = s.notes.filter((pitch) => has(sel, { step: at, pitch }));
    return notes.length ? [{ at, step: { ...clone(s), notes } }] : [];
  });
}

export function removeNotes(row: Step[], sel: Note[]): Step[] {
  return row.map((s, step) => {
    if (!s.on) return clone(s);
    const notes = s.notes.filter((pitch) => !has(sel, { step, pitch }));
    // an emptied step keeps nothing of the note: its length, locks and timing went with it
    return notes.length ? { ...clone(s), notes } : s.notes.length ? emptyStep() : clone(s);
  });
}

/** Puts steps into a row: on a chord track they join what is there, on a mono track they take its place. */
function put(row: Step[], groups: { at: number; step: Step }[], poly: boolean): RowEdit {
  const out = row.map(clone);
  const sel: Note[] = [];
  for (const { at, step } of groups) {
    const there = out[at];
    const notes = [...new Set(step.notes)].sort((a, b) => a - b);
    // a chord brought to a mono track: its top note is the tune
    const own = poly ? notes : notes.slice(-1);
    out[at] = poly && there.on ? { ...there, notes: [...new Set([...there.notes, ...own])].sort((a, b) => a - b) } : { ...clone(step), on: true, notes: own };
    for (const pitch of own) sel.push({ step: at, pitch });
  }
  return { row: out, sel };
}

/**
 * Moves (or with `copy` duplicates) the selected notes by whole steps and by places on `ladder`, the pitches from high
 * to low. The move stops where the first of them would leave the clip or the ladder, so their shape is kept.
 */
export function moveNotes(row: Step[], sel: Note[], dStep: number, dUp: number, o: { ladder: number[]; poly: boolean; trackLen: number; copy?: boolean }): RowEdit {
  const groups = lift(row, sel);
  if (!groups.length) return { row: row.map(clone), sel: [] };
  const first = groups[0].at;
  const last = groups[groups.length - 1].at;
  const dx = Math.max(-first, Math.min(o.trackLen - 1 - last, dStep));
  const at = groups.flatMap((g) => g.step.notes).map((p) => o.ladder.indexOf(p));
  // a pitch the ladder does not have cannot be counted along it: then the notes only move in time
  const dy = at.includes(-1) ? 0 : Math.max(Math.max(...at) - (o.ladder.length - 1), Math.min(Math.min(...at), dUp));
  if (o.copy && !dx && !dy) return { row: row.map(clone), sel };
  const moved = groups.map((g) => ({ at: g.at + dx, step: { ...g.step, notes: dy ? g.step.notes.map((p) => o.ladder[o.ladder.indexOf(p) - dy]) : g.step.notes } }));
  return put(o.copy ? row : removeNotes(row, sel), moved, o.poly);
}

/** Changes the length of the selected notes by `delta` steps each. The notes of a chord share one. */
export function resizeNotes(row: Step[], sel: Note[], delta: number, trackLen: number): Step[] {
  const steps = stepsOf(sel);
  return row.map((s, i) => (s.on && steps.includes(i) ? { ...clone(s), len: clampLen(clampLen(s.len ?? 1, i, trackLen) + delta, i, trackLen) } : clone(s)));
}

/** Makes these steps louder or quieter together: the loudest gets `to`, the others keep their proportion to it. */
export function scaleVel(row: Step[], steps: number[], to: number, by?: number): Step[] {
  const ref = by !== undefined ? row[by]?.vel : Math.max(...steps.filter((i) => row[i]?.on).map((i) => row[i].vel));
  const k = to / Math.max(MIN_VEL, ref || MIN_VEL);
  return row.map((s, i) => (s.on && steps.includes(i) ? { ...clone(s), vel: clampVel(s.vel * k) } : clone(s)));
}
export const clampVel = (v: number) => Math.round(Math.min(1, Math.max(MIN_VEL, v)) * 100) / 100;

/** A line drawn over the velocity lane from one step to another: every hit it passes gets its height there. */
export function drawVel(row: Step[], a: { step: number; vel: number }, b: { step: number; vel: number }): Step[] {
  const [l, r] = a.step <= b.step ? [a, b] : [b, a];
  return row.map((s, i) => {
    if (!s.on || i < l.step || i > r.step) return clone(s);
    // the end under the pointer counts when both are on one step
    const vel = l.step === r.step ? b.vel : l.vel + ((r.vel - l.vel) * (i - l.step)) / (r.step - l.step);
    return { ...clone(s), vel: clampVel(vel) };
  });
}

export function copyNotes(row: Step[], sel: Note[], trackLen: number): Fragment | null {
  const groups = lift(row, sel);
  if (!groups.length) return null;
  const from = groups[0].at;
  const end = Math.max(...groups.map((g) => g.at + clampLen(g.step.len ?? 1, g.at, trackLen)));
  return { from, span: Math.ceil((end - from) / 4) * 4, groups: groups.map((g) => ({ at: g.at - from, step: g.step })) };
}

/** Pastes with the first note on `at`. Notes past the end of the clip are left out and counted in `lost`. */
export function pasteNotes(row: Step[], f: Fragment, at: number, o: { poly: boolean; trackLen: number }): RowEdit & { lost: number } {
  const fit = f.groups.filter((g) => at + g.at < o.trackLen);
  const count = (gs: Fragment['groups']) => gs.reduce((n, g) => n + (o.poly ? g.step.notes.length : 1), 0);
  return { ...put(row, fit.map((g) => ({ at: at + g.at, step: g.step })), o.poly), lost: count(f.groups) - count(fit) };
}
