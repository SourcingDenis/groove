/**
 * What the big pads and the keys play, and how hard a touch is. Pure: the phone, the computer and the controller page
 * lay the same notes on the same places, and all of it is tested.
 */
import { isMelodic, isPoly, type Key, type Project } from '../model';
import { chordName, diatonicTriad, inScale, isBlackKey, noteName, pitchClassName, SCALES } from '../notes';
import { drumTracks, isDrum } from '../simple';

export interface Pad {
  id: string;
  label: string;
  /** the track it plays: its colour comes from there */
  track: number;
  /** none on a drum, which has one sound */
  notes: number[];
  /** the note the key is named after: a place to come home to */
  tonic?: boolean;
}

/** Sixteen, like the pad boxes this comes from. */
export const PADS = 16;

/** An octave number is the one in the note's name: 3 starts at C3, MIDI 48. */
const octaveStart = (octave: number) => (octave + 1) * 12;

/** The first `count` notes of the key from its tonic in this octave. */
export function scaleNotes(key: Key, octave: number, count = PADS): number[] {
  const steps = SCALES[key.scale].steps;
  const root = octaveStart(octave) + key.root;
  return Array.from({ length: count }, (_, i) => root + 12 * Math.floor(i / steps.length) + steps[i % steps.length]).filter((n) => n <= 127);
}

/** A triad on every degree. Scales of five or six notes have no thirds to build on: they take the chords of their minor key. */
export function scaleChords(key: Key, octave: number, count = PADS): number[][] {
  if (key.scale === 'chromatic') return scaleNotes(key, octave, count).map((n) => [n, n + 4, n + 7]);
  const from: Key = SCALES[key.scale].steps.length === 7 ? key : { ...key, scale: 'minor' };
  return scaleNotes(from, octave, count).map((n) => diatonicTriad(n, from));
}

/** "Am", "C", "B°": what a chord pad says. */
export const chordLabel = (notes: number[]): string => {
  const low = Math.min(...notes);
  return chordName(notes) ?? `${pitchClassName(low)}${notes.includes(low + 3) && notes.includes(low + 6) ? '°' : ''}`;
};

/**
 * The pads of an instrument, from the lowest. Drums: the whole kit, a pad per drum. Audio: a pad per slice. A synth: notes of
 * the key up from `octave`, or, for one that plays chords, a chord on each pad.
 */
export function padsOf(p: Project, track: number, octave: number): Pad[] {
  const t = p.tracks[track];
  if (!t) return [];
  if (isDrum(t.kind)) return drumTracks(p).map((i) => ({ id: `d${i}`, label: p.tracks[i].name, track: i, notes: [] }));
  if (t.kind === 'sampler') return Array.from({ length: Math.max(1, t.slices) }, (_, k) => ({ id: `s${k}`, label: String(k + 1), track, notes: [k] }));
  const home = (n: number) => (n - p.key.root) % 12 === 0;
  if (t.kind === 'chord') return scaleChords(p.key, octave).map((notes, i) => ({ id: `c${i}`, label: chordLabel(notes), track, notes, tonic: home(notes[0]) }));
  return scaleNotes(p.key, octave).map((n) => ({ id: `n${n}`, label: noteName(n), track, notes: [n], tonic: home(n) }));
}

/** Whether an instrument has a keyboard: drums and slices have no pitch to lay out. */
export const hasKeys = (p: Project, track: number) => !!p.tracks[track] && isMelodic(p.tracks[track].kind);
/** Whether several of its notes sound together. */
export const playsChords = (p: Project, track: number) => !!p.tracks[track] && isPoly(p.tracks[track].kind);

/** How many pads stand in a row. On an upright screen at most four, so a pad is never narrower than a thumb; sideways up to eight. */
export function padColumns(n: number, wide = false): number {
  if (n <= 0) return 1;
  if (wide) return n <= 8 ? n : n <= 12 ? 6 : 8;
  return n <= 2 ? n : n === 4 ? 2 : [3, 5, 6, 9].includes(n) ? 3 : 4;
}

export interface PianoKey { note: number; label: string; black: boolean; /** belongs to the key of the project */ fits: boolean; tonic: boolean }

/** One octave of a keyboard from C, with the C above when `top`. Notes outside the project's key are marked, not hidden. */
export function pianoKeys(key: Key, octave: number, top = false): PianoKey[] {
  return Array.from({ length: top ? 13 : 12 }, (_, i) => octaveStart(octave) + i).filter((n) => n <= 127)
    .map((note) => ({ note, label: noteName(note), black: isBlackKey(note), fits: inScale(note, key), tonic: (note - key.root) % 12 === 0 }));
}

/** What a touch weighs when its place says nothing: a mouse, a keyboard, or the choice switched off. */
export const FLAT_VEL = 0.9;

/**
 * How hard a touch is, from where on the pad it lands: 0 = its lower edge, 1 = its upper. A screen does not feel pressure, so the
 * height stands in for it: the upper half is loud, and it falls off quickly towards the lower edge, where ghost notes live.
 */
export const velocityAt = (height: number): number => 0.35 + 0.65 * Math.min(1, Math.max(0, height)) ** 0.45;
