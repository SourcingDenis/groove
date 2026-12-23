import { inScale } from './notes';
import type { Key, Step } from './model';
import { emptyStep } from './model';
import { noteGate } from './engine/sequencer';

/** One bar of the roll: a note of a step. All pitches of a step share its length. */
export interface NoteRect {
  step: number;
  pitch: number;
  len: number;
}

/** Pitches shown top to bottom between `lo` and `hi` (inclusive); folded to the key, only its notes. */
export function rowsFor(key: Key, fold: boolean, lo: number, hi: number, always: number[] = []): number[] {
  const out: number[] = [];
  for (let n = hi; n >= lo; n--) if (!fold || key.scale === 'chromatic' || inScale(n, key) || always.includes(n)) out.push(n);
  return out;
}

/** The notes of a row as bars; a note never runs past the end of the loop. */
export function rects(row: Step[], trackLen: number): NoteRect[] {
  const out: NoteRect[] = [];
  for (let i = 0; i < Math.min(trackLen, row.length); i++) {
    const s = row[i];
    if (!s.on) continue;
    const len = Math.max(1, Math.min(s.len ?? 1, trackLen - i));
    for (const pitch of s.notes) out.push({ step: i, pitch, len });
  }
  return out;
}

/** Which bar covers (step, pitch), if any: a bar covers the steps it lasts for. */
export function noteAt(row: Step[], trackLen: number, step: number, pitch: number): NoteRect | null {
  return rects(row, trackLen).find((r) => r.pitch === pitch && step >= r.step && step < r.step + r.len) ?? null;
}

/** New notes land on a step with `len`; on a mono track they replace whatever the step held. */
export function addNote(row: Step[], step: number, pitch: number, len: number, poly: boolean, vel = 0.9): Step {
  const cur = row[step];
  if (cur?.on && poly) return { ...cur, notes: [...new Set([...cur.notes, pitch])].sort((a, b) => a - b) };
  // a drawn note does not inherit the timing of one that was played here and removed
  return { ...(cur ?? emptyStep()), ...(cur?.on ? {} : { nudge: 0, played: undefined }), on: true, notes: [pitch], len: Math.max(1, len), vel: cur?.on ? cur.vel : vel };
}

export const clampLen = (len: number, step: number, trackLen: number) => Math.max(1, Math.min(Math.round(len), trackLen - step));

/** Removes one pitch of a step; the step switches off when it was the last. */
export function removePitch(s: Step, pitch: number): Step {
  const notes = s.notes.filter((n) => n !== pitch);
  return notes.length ? { ...s, notes } : { ...s, notes: [], on: false };
}

/** Moves a pitch by `delta` rows of the visible pitch list (so a key-folded roll moves by scale degrees). */
export function shiftPitch(rows: number[], pitch: number, delta: number): number {
  const i = rows.indexOf(pitch);
  if (i < 0) return pitch;
  // rows run top (high) to bottom (low)
  return rows[Math.max(0, Math.min(rows.length - 1, i - delta))];
}

/** Window of pitches around the notes already in a row (or a default register), as [lo, hi]. */
export function windowFor(row: Step[], trackLen: number, fallback: number): [number, number] {
  const all = rects(row, trackLen).map((r) => r.pitch);
  const mid = all.length ? Math.round((Math.min(...all) + Math.max(...all)) / 2) : fallback;
  const lo = Math.max(0, Math.floor((mid - 12) / 12) * 12);
  return [lo, Math.min(127, lo + 36 - 1)];
}

/** Every MIDI note: C-1 to G9. */
export const LOWEST = 0;
export const HIGHEST = 127;

/** The row (high to low) of a pitch, or the closest one when the key leaves it out. */
export function nearestRow(rows: number[], pitch: number): number {
  let best = 0;
  rows.forEach((p, i) => { if (Math.abs(p - pitch) < Math.abs(rows[best] - pitch)) best = i; });
  return best;
}

/** How far to scroll in a frame while a drag is held near the edge of the view [from, to]: faster the further out. */
export function edgePull(at: number, from: number, to: number, zone = 18): number {
  const out = at < from + zone ? at - from - zone : at > to - zone ? at - to + zone : 0;
  return Math.max(-16, Math.min(16, Math.round(out / 2)));
}

/** Weight of the grid line before step `i`: a bar every 16 steps, a beat every 4. */
export function gridLevel(i: number): 'bar' | 'beat' | 'step' {
  return i % 16 === 0 ? 'bar' : i % 4 === 0 ? 'beat' : 'step';
}

/** Ruler text for step `i`: "2" on a bar, "2.3" on a beat, nothing between. */
export function rulerLabel(i: number): string {
  const lvl = gridLevel(i);
  if (lvl === 'step') return '';
  const bar = Math.floor(i / 16) + 1;
  return lvl === 'bar' ? String(bar) : `${bar}.${((i % 16) / 4) + 1}`;
}

/** How many steps the note at `step` really sounds: a mono note is cut by the next one, a ratcheted step plays one step. */
export function soundingLen(row: Step[], step: number, trackLen: number, mono: boolean): number {
  const s = row[step];
  if (!s) return 1;
  if ((s.ratchet ?? 1) > 1) return 1;
  const drawn = Math.max(1, Math.min(s.len ?? 1, trackLen - step));
  return Math.min(drawn, noteGate(row, step, trackLen, drawn, mono));
}

/** The note was asked to last longer than the loop has room for. */
export const clippedByLoop = (s: Step | undefined, step: number, trackLen: number) => (s?.len ?? 1) > trackLen - step;
