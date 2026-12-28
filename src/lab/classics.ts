import { guessOctave, type Written } from './score';
import type { Key, Project } from '../model';
import type { GenHit } from './generate';
import type { MuseKind } from './muse';
import { RANGE } from './phrase';

/**
 * El Clásico: motifs of Bach, Beethoven and others, all in the public domain, as notes for the grid.
 * Each was checked against a score (Mutopia Project or the scores on Wikipedia). What had to change to fit
 * sixteenths in 4/4 is said in `about`. A motif keeps its spelling (C sharp is not D flat), so it can be drawn
 * as a score in any key.
 */

export type Composer = 'Bach' | 'Beethoven' | 'Other';
export const COMPOSERS: Composer[] = ['Bach', 'Beethoven', 'Other'];

export interface Classic {
  id: string;
  group: Composer;
  /** interface text (English source), like `title` and `about` */
  composer: string;
  title: string;
  /** catalogue number; not translated */
  opus: string;
  /** what it does in a beat, and how it differs from the score */
  about: string;
  /** the part it is made for */
  kind: MuseKind;
  /** spelled tonic, "F#" */
  tonic: string;
  minor: boolean;
  /** `note:steps`, `r:steps` for a rest, `A3+C4:2` for a chord; a step is a sixteenth. Whole bars of 16. */
  notes: string;
}

/** sixteenths without writing `:1` after each */
const run = (s: string) => s.trim().split(/\s+/).map((n) => `${n}:1`).join(' ');

export const CLASSICS: Classic[] = [
  {
    id: 'toccata', group: 'Bach', composer: 'Bach', title: 'Toccata in D minor', opus: 'BWV 565', kind: 'lead', tonic: 'D', minor: true,
    about: 'The most famous organ entrance there is: a stab for a break, just before the drop. Free time in the score, here in two bars.',
    notes: 'A4:1 G4:1 A4:10 r:4 G4:1 F4:1 E4:1 D4:1 C#4:4 D4:4 r:4',
  },
  {
    id: 'toccata-fugue', group: 'Bach', composer: 'Bach', title: 'Fugue from the Toccata in D minor', opus: 'BWV 565', kind: 'lead', tonic: 'D', minor: true,
    about: 'One note keeps ringing while a line walks under it. A ready arpeggio for techno.',
    notes: run('r A4 G4 A4 F4 A4 E4 A4  D4 A4 C#4 A4 D4 A4 E4 A4  F4 A4 A3 A4 B3 A4 C#4 A4  D4 A4 C#4 A4 D4 A4 E4 A4'),
  },
  {
    id: 'prelude-cm', group: 'Bach', composer: 'Bach', title: 'Prelude in C minor', opus: 'BWV 847', kind: 'lead', tonic: 'C', minor: true,
    about: 'A motor of even sixteenths that never stops: only the chord inside it changes, once a bar.',
    notes: run(`${'C5 Eb4 D4 Eb4 C4 Eb4 D4 Eb4 '.repeat(2)} ${'Ab4 F4 E4 F4 C4 F4 E4 F4 '.repeat(2)} ${'B4 F4 Eb4 F4 D4 F4 Eb4 F4 '.repeat(2)} ${'C5 G4 F4 G4 Eb4 G4 F4 G4 '.repeat(2)}`),
  },
  {
    id: 'prelude-c', group: 'Bach', composer: 'Bach', title: 'Prelude in C major', opus: 'BWV 846', kind: 'bell', tonic: 'C', minor: false,
    about: 'Four chords laid out note by note. Quiet, bright, good for an intro or a sunrise break.',
    notes: run(`${'C4 E4 G4 C5 E5 G4 C5 E5 '.repeat(2)} ${'C4 D4 A4 D5 F5 A4 D5 F5 '.repeat(2)} ${'B3 D4 G4 D5 F5 G4 D5 F5 '.repeat(2)} ${'C4 E4 G4 C5 E5 G4 C5 E5 '.repeat(2)}`),
  },
  {
    id: 'cello', group: 'Bach', composer: 'Bach', title: 'Cello Suite No. 1, Prelude', opus: 'BWV 1007', kind: 'bass', tonic: 'G', minor: false,
    about: 'A low string that stays put and a wave above it. As a bass line it rolls like progressive house.',
    notes: run(`${'G2 D3 B3 A3 B3 D3 B3 D3 '.repeat(2)} ${'G2 E3 C4 B3 C4 E3 C4 E3 '.repeat(2)} ${'G2 F#3 C4 B3 C4 F#3 C4 F#3 '.repeat(2)} G2 G3 B3 A3 B3 G3 B3 G3 G2 G3 B3 A3 B3 G3 B3 F#3`),
  },
  {
    id: 'fugue-gm', group: 'Bach', composer: 'Bach', title: 'Little Fugue in G minor', opus: 'BWV 578', kind: 'lead', tonic: 'G', minor: true,
    about: 'Three long notes, then it starts to run. A theme you remember after one listen.',
    notes: 'G4:4 D5:4 Bb4:6 A4:2 G4:2 Bb4:2 A4:2 G4:2 F#4:2 A4:2 D4:4',
  },
  {
    id: 'invention', group: 'Bach', composer: 'Bach', title: 'Invention No. 13', opus: 'BWV 784', kind: 'lead', tonic: 'A', minor: true,
    about: 'Broken chords with a hole on the first beat: the kick falls right into it.',
    notes: `${run('r E4 A4 C5 B4 E4 B4 D5')} C5:2 E5:2 G#4:2 E5:2 ${run('A4 E4 A4 C5 B4 E4 B4 D5')} C5:2 A4:2 r:4`,
  },
  {
    id: 'fifth', group: 'Beethoven', composer: 'Beethoven', title: 'Symphony No. 5', opus: 'Op. 67', kind: 'lead', tonic: 'C', minor: true,
    about: 'Three short and one long: more rhythm than tune. The rest on the beat leaves room for the kick.',
    notes: 'r:2 G4:2 G4:2 G4:2 Eb4:8 r:2 F4:2 F4:2 F4:2 D4:8',
  },
  {
    id: 'elise', group: 'Beethoven', composer: 'Beethoven', title: 'Für Elise', opus: 'WoO 59', kind: 'bell', tonic: 'A', minor: true,
    about: 'Written in 3/8, so on a 4/4 beat the accents drift, and after two bars it lands exactly at its own beginning.',
    notes: `${run('E5 D#5 E5 D#5 E5 B4 D5 C5')} A4:2 r:1 ${run('C4 E4 A4')} B4:2 r:1 ${run('E4 G#4 B4')} C5:2 r:1 E4:1 ${run('E5 D#5 E5 D#5 E5 B4 D5 C5')}`,
  },
  {
    id: 'moonlight', group: 'Beethoven', composer: 'Beethoven', title: 'Moonlight Sonata, 1st movement', opus: 'Op. 27 No. 2', kind: 'bell', tonic: 'C#', minor: true,
    about: 'Triplets in the score. Here they are sixteenths grouped 3 + 3 + 2, the pulse half of club music stands on.',
    notes: run(`${'G#3 C#4 E4 G#3 C#4 E4 G#3 C#4 '.repeat(4)} ${'A3 C#4 E4 A3 C#4 E4 A3 C#4 '} ${'A3 D4 F#4 A3 D4 F#4 A3 D4 '} G#3 B#3 F#4 G#3 C#4 E4 G#3 C#4 G#3 C#4 D#4 F#3 B#3 D#4 F#3 B#3`),
  },
  {
    id: 'moonlight3', group: 'Beethoven', composer: 'Beethoven', title: 'Moonlight Sonata, 3rd movement', opus: 'Op. 27 No. 2', kind: 'lead', tonic: 'C#', minor: true,
    about: 'One chord thrown upwards until it hits the ceiling. A build-up that needs no riser.',
    notes: `${run('r G#3 C#4 E4 G#4 C#4 E4 G#4 C#5 E4 G#4 C#5 E5 G#4 C#5 E5')} ${run('G#4 C#4 E4 G#4 C#5 E4 G#4 C#5 E5 G#4 C#5 E5')} G#5:2 G#5:2`,
  },
  {
    id: 'seventh', group: 'Beethoven', composer: 'Beethoven', title: 'Symphony No. 7, 2nd movement', opus: 'Op. 92', kind: 'chord', tonic: 'A', minor: true,
    about: 'Long, short-short, long, long: two chords and a march. Slow in the score, at 120 BPM it is a house stab.',
    notes: 'A3+C4+E4:4 A3+C4+E4:2 A3+C4+E4:2 G#3+B3+E4:4 G#3+B3+E4:4 E3+B3+E4:4 E3+B3+E4:2 E3+B3+E4:2 A3+C4+E4:4 A3+C4+E4:4',
  },
  {
    id: 'ode', group: 'Beethoven', composer: 'Beethoven', title: 'Ode to Joy', opus: 'Op. 125', kind: 'lead', tonic: 'D', minor: false,
    about: 'Neighbouring notes only, one on every beat. Everybody sings along, that is the trick.',
    notes: 'F#4:4 F#4:4 G4:4 A4:4 A4:4 G4:4 F#4:4 E4:4 D4:4 D4:4 E4:4 F#4:4 F#4:6 E4:2 E4:8',
  },
  {
    id: 'mountain-king', group: 'Other', composer: 'Grieg', title: 'In the Hall of the Mountain King', opus: 'Op. 46 No. 4', kind: 'bass', tonic: 'B', minor: true,
    about: 'Sneaks up from below. Loop it and speed up, or open the filter bar by bar.',
    notes: 'B2:2 C#3:2 D3:2 E3:2 F#3:2 D3:2 F#3:4 E#3:2 C#3:2 E#3:4 E3:2 C3:2 E3:4 B2:2 C#3:2 D3:2 E3:2 F#3:2 D3:2 F#3:2 B3:2 A3:2 F#3:2 D3:2 F#3:2 A3:8',
  },
  {
    id: 'habanera', group: 'Other', composer: 'Bizet', title: 'Habanera from “Carmen”', opus: '', kind: 'bass', tonic: 'D', minor: true,
    about: 'The cello line under the aria. The same rhythm lives on in tango and reggaeton.',
    notes: 'D2:2 r:1 A2:1 F3:2 A2:2 D2:2 r:1 A2:1 F3:2 A2:2',
  },
  {
    id: 'dies-irae', group: 'Other', composer: 'Gregorian chant', title: 'Dies irae', opus: '', kind: 'bass', tonic: 'D', minor: true,
    about: 'Notes from the Middle Ages that mean trouble in every other film score. Dark techno on its own.',
    notes: 'F3:4 E3:4 F3:4 D3:4 E3:4 C3:4 D3:8',
  },
  {
    id: 'rachmaninoff', group: 'Other', composer: 'Rachmaninoff', title: 'Prelude in C-sharp minor', opus: 'Op. 3 No. 2', kind: 'bass', tonic: 'C#', minor: true,
    about: 'Three notes, as heavy as they come. Leave them alone with the kick.',
    notes: 'C#2:8 A2:4 G#2:4',
  },
  {
    id: 'mozart40', group: 'Other', composer: 'Mozart', title: 'Symphony No. 40', opus: 'K. 550', kind: 'lead', tonic: 'G', minor: true,
    about: 'A sigh repeated three times, then a jump. The theme begins before the bar; here the clip begins with it.',
    notes: 'Eb5:2 D5:2 D5:4 Eb5:2 D5:2 D5:4 Eb5:2 D5:2 D5:4 Bb5:4 r:4 Bb5:2 A5:2 G5:4 G5:2 F5:2 Eb5:4 Eb5:2 D5:2 C5:4 C5:4 r:4',
  },
  {
    id: 'turca', group: 'Other', composer: 'Mozart', title: 'Rondo alla Turca', opus: 'K. 331', kind: 'lead', tonic: 'A', minor: true,
    about: 'A turn around one note, climbing step by step. Works as a fast, playful hook.',
    notes: `${run('B4 A4 G#4 A4')} C5:2 r:2 ${run('D5 C5 B4 C5')} E5:2 r:2 ${run('F5 E5 D#5 E5 B5 A5 G#5 A5 B5 A5 G#5 A5')} C6:4`,
  },
  {
    id: 'spring', group: 'Other', composer: 'Vivaldi', title: 'Spring from “The Four Seasons”', opus: 'RV 269', kind: 'lead', tonic: 'E', minor: false,
    about: 'Bright and square, made of one bar and its echo. The upbeat moved to the end of the loop.',
    notes: 'G#4:2 G#4:2 G#4:2 F#4:1 E4:1 B4:6 B4:1 A4:1 G#4:2 G#4:2 G#4:2 F#4:1 E4:1 B4:6 E4:2',
  },
  {
    id: 'canon', group: 'Other', composer: 'Pachelbel', title: 'Canon in D: the melody', opus: '', kind: 'lead', tonic: 'D', minor: false,
    about: 'A scale going down over chords half of pop music borrowed. Put the Canon chords under it.',
    notes: 'F#5:4 E5:4 D5:4 C#5:4 B4:4 A4:4 B4:4 C#5:4',
  },
  {
    id: 'canon-chords', group: 'Other', composer: 'Pachelbel', title: 'Canon in D: the chords', opus: '', kind: 'chord', tonic: 'D', minor: false,
    about: 'Eight chords in a circle, one a beat, with no place where it has to end.',
    notes: 'A3+D4+F#4:4 A3+C#4+E4:4 F#3+B3+D4:4 F#3+A3+C#4:4 G3+B3+D4:4 F#3+A3+D4:4 G3+B3+D4:4 A3+C#4+E4:4',
  },
  {
    id: 'paganini', group: 'Other', composer: 'Paganini', title: 'Caprice No. 24', opus: 'Op. 1', kind: 'lead', tonic: 'A', minor: true,
    about: 'A question and its answer in one bar. Dozens of composers wrote variations on it: grow yours in Muse.',
    notes: `A4:3 A4:1 ${run('A4 C5 B4 A4')} E5:3 E4:1 ${run('E4 G#4 F#4 E4')}`,
  },
  {
    id: 'swan-lake', group: 'Other', composer: 'Tchaikovsky', title: 'Swan Lake', opus: 'Op. 20', kind: 'lead', tonic: 'B', minor: true,
    about: 'A long note and a slow climb back to it. Wide and sad, made for a breakdown with a lot of reverb.',
    notes: 'F#5:8 B4:2 C#5:2 D5:2 E5:2 F#5:6 D5:2 F#5:6 D5:2 F#5:6 B4:2 D5:2 B4:2 G4:2 D5:2 B4:10 E5:2 D5:2 C#5:2',
  },
  {
    id: 'gymnopedie', group: 'Other', composer: 'Satie', title: 'Gymnopédie No. 1: the chords', opus: '', kind: 'chord', tonic: 'D', minor: false,
    about: 'Two major sevenths swaying back and forth: deep house from 1888. A waltz in the score, here each chord waits one beat and stays.',
    notes: 'r:4 G3+B3+D4+F#4:12 r:4 D3+A3+C#4+F#4:12',
  },
];

const LETTERS = 'CDEFGAB';
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** the natural note of a staff position (0 = C0) */
const naturalOf = (pos: number) => 12 * (Math.floor(pos / 7) + 1) + NATURAL[mod(pos, 7)];

/** "F#4" → its place on the staff and its pitch */
export function readNote(s: string): Written {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(s);
  if (!m) throw new Error(`not a note: ${s}`);
  const pos = LETTERS.indexOf(m[1]) + 7 * Number(m[3]);
  return { pos, midi: naturalOf(pos) + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) };
}

export interface Event { step: number; len: number; notes: Written[] }

export function eventsOf(c: Classic): { events: Event[]; bars: number } {
  let step = 0;
  const events: Event[] = [];
  for (const word of c.notes.trim().split(/\s+/)) {
    const [what, n] = word.split(':');
    const len = Number(n);
    if (what !== 'r') events.push({ step, len, notes: what.split('+').map(readNote) });
    step += len;
  }
  return { events, bars: step / 16 };
}

/** how a tonic is spelled so that the key signature stays short */
const MINOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
const MAJOR = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const FIFTHS: Record<string, number> = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };
/** sharps (or flats, below zero) of a key signature */
export const fifthsOf = (tonic: string, minor: boolean) => FIFTHS[tonic[0]] + (tonic[1] === '#' ? 7 : tonic[1] === 'b' ? -7 : 0) - (minor ? 3 : 0);

/** A motif ready to be drawn, heard and written: in a key, for a part. */
export interface Setting { kind: MuseKind; bars: number; tonic: string; minor: boolean; fifths: number; events: Event[]; hits: GenHit[] }

/**
 * `root`: the pitch class to move the tonic to, the shorter way round; null = as written.
 * `kind`: another part than the one it is made for takes it into its own octaves; one that plays single
 * notes takes the bottom of a chord as a bass and the top of it as a melody.
 */
export function settle(c: Classic, root: number | null = null, kind: MuseKind = c.kind): Setting {
  const { events, bars } = eventsOf(c);
  const from = readNote(`${c.tonic}4`);
  const tonic = root === null ? c.tonic : (c.minor ? MINOR : MAJOR)[mod(root, 12)];
  const to = readNote(`${tonic}4`);
  let semis = to.midi - from.midi;
  let places = to.pos - from.pos;
  if (semis > 6) { semis -= 12; places -= 7; }
  if (semis < -5) { semis += 12; places += 7; }
  const one = (e: Event): Written[] => {
    if (kind === 'chord' || kind === 'bell' || e.notes.length === 1) return e.notes;
    const byPitch = [...e.notes].sort((a, b) => a.midi - b.midi);
    return [kind === 'bass' ? byPitch[0] : byPitch[byPitch.length - 1]];
  };
  const moved = events.map((e) => ({ ...e, notes: one(e).map((n) => ({ pos: n.pos + places, midi: n.midi + semis })) }));
  const oct = kind === c.kind ? 0 : guessOctave(moved.flatMap((e) => e.notes.map((n) => n.midi)), RANGE[kind]);
  const placed = moved.map((e) => ({ ...e, notes: e.notes.map((n) => ({ pos: n.pos + 7 * oct, midi: n.midi + 12 * oct })) }));
  return {
    kind, bars, tonic, minor: c.minor, fifths: fifthsOf(tonic, c.minor), events: placed,
    hits: placed.map((e) => ({ step: e.step, notes: e.notes.map((n) => n.midi), len: e.len, vel: e.step % 16 === 0 ? 0.95 : e.step % 4 === 0 ? 0.86 : e.step % 2 === 0 ? 0.76 : 0.7 })),
  };
}

/** The track that plays a part: the first of its kind, else the nearest thing that can. -1 = no melodic track at all. */
export function trackFor(p: Pick<Project, 'tracks'>, kind: MuseKind): number {
  const near: Record<MuseKind, MuseKind[]> = {
    lead: ['lead', 'bell', 'chord', 'bass'], bell: ['bell', 'lead', 'chord', 'bass'], chord: ['chord', 'bell', 'lead', 'bass'], bass: ['bass', 'lead', 'bell', 'chord'],
  };
  for (const k of near[kind]) {
    const i = p.tracks.findIndex((t) => t.kind === k);
    if (i >= 0) return i;
  }
  return -1;
}

export const keyOf = (s: Setting): Key => ({ root: readNote(`${s.tonic}4`).midi % 12, scale: s.minor ? 'minor' : 'major' });
