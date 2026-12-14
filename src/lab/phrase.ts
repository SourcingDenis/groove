import type { Key } from '../model';
import { snapToScale } from '../notes';
import { classifyByPitch, classifyHits, hitFeatures, onsets, pitchTrack, segmentNotes, snapToGrid, type DrumKind } from './analysis';

export const STEPS_PER_BAR = 16;

export interface DrumHit { drum: DrumKind; step: number; vel: number }
export interface NoteHit { step: number; midi: number; len: number; vel: number }

/**
 * Beatbox take -> drum steps. `x` starts at the first beat of the first bar and covers `bars` bars
 * (a little more is fine: later hits fall outside the phrase and are dropped).
 */
export function beatboxPhrase(x: Float32Array, sr: number, bpm: number, bars: number): { hits: DrumHit[]; offset: number } {
  const total = bars * STEPS_PER_BAR;
  const times = onsets(x, sr);
  if (!times.length) return { hits: [], offset: 0 };
  const feats = times.map((t) => hitFeatures(x, sr, t));
  const kinds = classifyHits(feats.map((f) => f.centroid));
  const { offset, steps } = snapToGrid(times, bpm);
  const top = Math.max(...feats.map((f) => f.level), 1e-6);
  const hits: DrumHit[] = [];
  const seen = new Set<string>();
  steps.forEach((step, i) => {
    if (step >= total) return;
    const key = `${kinds[i]}:${step}`;
    if (seen.has(key)) return;
    seen.add(key);
    hits.push({ drum: kinds[i], step, vel: Math.round((0.45 + 0.55 * (feats[i].level / top)) * 100) / 100 });
  });
  return { hits, offset };
}

/** Octave-fold a note into [lo, hi] so a hummed melody lands in the instrument's range. */
export function foldInto(midi: number, lo: number, hi: number): number {
  let m = midi;
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  return m;
}

/** Hummed take -> notes on the grid, snapped to the key, one note per step (the later one wins). */
export function humPhrase(x: Float32Array, sr: number, bpm: number, bars: number, key: Key, range: [number, number]): { notes: NoteHit[]; offset: number } {
  const total = bars * STEPS_PER_BAR;
  const found = segmentNotes(pitchTrack(x, sr));
  if (!found.length) return { notes: [], offset: 0 };
  const { offset, steps } = snapToGrid(found.map((n) => n.start), bpm);
  const stepSec = 60 / bpm / 4;
  const byStep = new Map<number, NoteHit>();
  found.forEach((n, i) => {
    const step = steps[i];
    if (step >= total) return;
    const len = Math.max(1, Math.min(total - step, Math.round((n.end - n.start) / stepSec)));
    byStep.set(step, { step, midi: snapToScale(foldInto(n.midi, range[0], range[1]), key), len, vel: 0.9 });
  });
  const notes = [...byStep.values()].sort((a, b) => a.step - b.step);
  // a note may not run into the next one
  notes.forEach((n, i) => { if (notes[i + 1]) n.len = Math.max(1, Math.min(n.len, notes[i + 1].step - n.step)); });
  return { notes, offset };
}

/**
 * Hummed melody -> drum steps. The rhythm of the tune is the rhythm of the beat; the pitch of each
 * note picks the drum: the lowest notes become kicks, the middle ones snares, the highest hats
 * (relative to this take, so any voice works). Louder notes hit harder. One drum per step.
 */
export function humDrumsPhrase(x: Float32Array, sr: number, bpm: number, bars: number): { hits: DrumHit[]; offset: number } {
  const total = bars * STEPS_PER_BAR;
  const found = segmentNotes(pitchTrack(x, sr));
  if (!found.length) return { hits: [], offset: 0 };
  const kinds = classifyByPitch(found.map((n) => n.midi));
  const { offset, steps } = snapToGrid(found.map((n) => n.start), bpm);
  const levels = found.map((n) => {
    let peak = 0;
    for (let i = Math.max(0, Math.floor(n.start * sr)); i < Math.min(x.length, Math.ceil(n.end * sr)); i++) peak = Math.max(peak, Math.abs(x[i]));
    return peak;
  });
  const top = Math.max(...levels, 1e-6);
  const byStep = new Map<number, DrumHit>();
  steps.forEach((step, i) => {
    if (step >= total) return;
    byStep.set(step, { drum: kinds[i], step, vel: Math.round((0.45 + 0.55 * (levels[i] / top)) * 100) / 100 });
  });
  return { hits: [...byStep.values()].sort((a, b) => a.step - b.step), offset };
}

/** Where each melodic kind sits comfortably. */
export const RANGE: Record<string, [number, number]> = {
  bass: [28, 52],
  lead: [55, 84],
  chord: [48, 76],
  bell: [60, 88],
};
