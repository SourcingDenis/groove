import type { Key, ScaleId } from './model';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** MIDI 60 -> "C4" */
export function noteName(midi: number): string {
  return `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

export const pitchClassName = (pc: number) => NAMES[((pc % 12) + 12) % 12];
export const isBlackKey = (pc: number) => [1, 3, 6, 8, 10].includes(((pc % 12) + 12) % 12);

export type ChordType = 'maj' | 'min' | '7' | 'm7' | 'sus4';
export const CHORDS: Record<ChordType, { label: string; intervals: number[] }> = {
  maj: { label: 'Maj', intervals: [0, 4, 7] },
  min: { label: 'min', intervals: [0, 3, 7] },
  '7': { label: '7', intervals: [0, 4, 7, 10] },
  m7: { label: 'm7', intervals: [0, 3, 7, 10] },
  sus4: { label: 'sus4', intervals: [0, 5, 7] },
};

export const chordNotes = (root: number, type: ChordType): number[] => CHORDS[type].intervals.map((i) => root + i);

const CHORD_SUFFIX: Record<ChordType, string> = { maj: '', min: 'm', '7': '7', m7: 'm7', sus4: 'sus4' };
/** [57, 60, 64, 67] -> "Am7"; null when the notes are not one of CHORDS in any inversion */
export function chordName(notes: number[]): string | null {
  const pcs = [...new Set(notes.map((n) => ((n % 12) + 12) % 12))];
  if (pcs.length < 3) return null;
  // try the lowest note as the root first, so an inversion still names its bass when it can
  const low = ((Math.min(...notes) % 12) + 12) % 12;
  const roots = [low, ...pcs.filter((p) => p !== low)];
  for (const root of roots) {
    const set = pcs.map((p) => (p - root + 12) % 12).sort((a, b) => a - b).join();
    for (const [type, c] of Object.entries(CHORDS) as [ChordType, (typeof CHORDS)[ChordType]][]) {
      if (c.intervals.join() === set) return pitchClassName(root) + CHORD_SUFFIX[type];
    }
  }
  return null;
}

// --- keys and scales ---

export const SCALES: Record<ScaleId, { label: string; steps: number[] }> = {
  chromatic: { label: 'All notes', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  major: { label: 'Major', steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: 'Minor', steps: [0, 2, 3, 5, 7, 8, 10] },
  dorian: { label: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { label: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] },
  pentaMinor: { label: 'Pentatonic', steps: [0, 3, 5, 7, 10] },
  blues: { label: 'Blues', steps: [0, 3, 5, 6, 7, 10] },
};

const pcOf = (n: number) => ((n % 12) + 12) % 12;

export function inScale(midi: number, key: Key): boolean {
  return SCALES[key.scale].steps.includes(pcOf(midi - key.root));
}

/** Nearest note of the key; on a tie the lower one. */
export function snapToScale(midi: number, key: Key): number {
  for (let d = 0; d < 12; d++) {
    if (inScale(midi - d, key)) return midi - d;
    if (inScale(midi + d, key)) return midi + d;
  }
  return midi;
}

/** Move a note by `degrees` steps of the key (the note is snapped into the key first). */
export function transposeInScale(midi: number, degrees: number, key: Key): number {
  const steps = SCALES[key.scale].steps;
  const n = steps.length;
  const snapped = snapToScale(midi, key);
  const rel = snapped - key.root;
  const oct = Math.floor(rel / 12);
  const idx = steps.indexOf(pcOf(rel));
  const target = idx + degrees;
  const o = oct + Math.floor(target / n);
  const i = ((target % n) + n) % n;
  return key.root + o * 12 + steps[i];
}

/**
 * The major or minor key that fits the notes best: the one that holds most of them, then the one whose root
 * and fifth are heard most, then minor on the first note. For writing new notes in a project set to "All notes".
 */
export function guessKey(notes: number[], fallback: Key): Key {
  if (!notes.length) return fallback;
  const first = notes[0];
  const share = (pc: number) => notes.filter((n) => pcOf(n) === pcOf(pc)).length / notes.length;
  let best: Key = { root: first, scale: 'minor' };
  let top = -1;
  for (let i = 0; i < 12; i++) {
    for (const scale of ['minor', 'major'] as const) {
      const key: Key = { root: pcOf(first + i), scale };
      const score = notes.filter((n) => inScale(n, key)).length / notes.length + 0.3 * share(key.root) + 0.15 * share(key.root + 7);
      if (score > top + 1e-9) { top = score; best = key; }
    }
  }
  return best;
}

/** Triad built on `root` from the key's own notes (1-3-5 by degree). */
export function diatonicTriad(root: number, key: Key): number[] {
  const r = snapToScale(root, key);
  return [r, transposeInScale(r, 2, key), transposeInScale(r, 4, key)];
}
