import { mulberry32 } from './genome';
import type { Classic } from './classics';
import type { MuseKind } from './muse';
import { holdsNotes } from '../engine/sequencer';
import { DEFAULT_PRESET, isSampled, type Project } from '../model';
import { getPreset, presetParams } from '../presets';
import { MAX_TRACKS } from '../tracks';

/**
 * Film moods. Soundtracks are under copyright, and so is a variation one can recognise, so no theme is quoted or
 * stored here. A mood is a set of devices the whole genre shares: a ladder of notes, rhythms, the tones it leans
 * on, how it moves. From them every seed writes a new phrase. Pure: the same mood and seed give the same notes.
 */
export interface Mood extends Omit<Classic, 'notes' | 'group' | 'composer' | 'opus'> {
  shelf: Shelf;
  /** the preset for each part that may play it */
  sound: Record<MuseKind, string>;
  /** the notes it walks on, low to high, spelled */
  ladder: string;
  /** where it leans on the beat, and where it comes home */
  strong: string;
  home: string;
  /** bars as note lengths in steps, a rest below zero; each adds up to 16 */
  rhythms: number[][];
  /** the last bar's rhythms: they come to rest */
  ends: number[][];
  /** moves on the ladder; one written twice is twice as likely */
  moves: number[];
  /** chords, one a bar, to be broken into the rhythm instead of walking the ladder */
  chords?: string[][];
  /** a line of its own, one note a beat, that leads the walk: the creeping chromatic voice */
  creep?: string[][];
}

export const SHELVES = [{ id: 'action', label: 'Action' }, { id: 'night', label: 'Night city' }, { id: 'spooky', label: 'Spooky' }] as const;
export type Shelf = (typeof SHELVES)[number]['id'];

export const MOODS_FILM: Mood[] = [
  {
    id: 'spy', title: 'Spy thriller', kind: 'lead', tonic: 'D', minor: true,
    shelf: 'action', sound: { lead: 'cinetwang', bass: 'cinespy', chord: 'cinebrass', bell: 'cinevibes' },
    about: 'A voice creeps by semitones and the rhythm trips over itself. Dinner jacket, casino, somebody is watching.',
    ladder: 'D4 F4 G4 G#4 A4 Bb4 B4 C5 C#5 D5 E5 F5', strong: 'D4 F4 A4 C#5 E5', home: 'D4',
    creep: [['D5', 'C#5', 'C5', 'B4'], ['A4', 'G#4', 'G4', 'F4'], ['B4', 'C5', 'C#5', 'D5'], ['F5', 'E5', 'D5', 'C#5']],
    rhythms: [[3, 3, 2, -2, 2, 4], [2, -1, 1, 4, 2, 2, 4], [-2, 2, 2, 2, 3, 3, 2], [6, 2, 3, 3, 2]],
    ends: [[3, 3, 10], [2, 2, 4, 8], [-2, 2, 12]], moves: [-1, -1, 1, 1, -2, 3],
  },
  {
    id: 'western', title: 'Western duel', kind: 'lead', tonic: 'A', minor: true,
    shelf: 'action', sound: { lead: 'cinewhistle', bass: 'cinespy', chord: 'cinetremolo', bell: 'bellx' },
    about: 'Open fifths, a galloping rhythm and long looks between the notes. Leave space, let the reverb do the talking.',
    ladder: 'E4 A4 B4 C5 D5 E5 G5 A5', strong: 'A4 E5 A5', home: 'A4',
    rhythms: [[2, 1, 1, 2, 1, 1, 8], [1, 1, 2, 4, 1, 1, 6], [4, 1, 1, 2, 8], [6, 1, 1, 4, 4]],
    ends: [[2, 2, 12], [4, 12], [1, 1, 2, 12]], moves: [-1, 1, 1, -2, 2, 3, -3],
  },
  {
    id: 'horror', title: 'Something in the house', kind: 'bell', tonic: 'E', minor: true,
    shelf: 'spooky', sound: { lead: 'spookscream', bass: 'spookcellar', chord: 'spookmetal', bell: 'spookbox' },
    about: 'A music box that got a semitone wrong. The pattern does not fit the bar, so you never know where it lands.',
    ladder: 'E4 G4 Bb4 B4 C5 E5 F5 G5', strong: 'E4 B4 E5', home: 'E5',
    rhythms: [[3, 3, 3, 3, 4], [2, 1, 2, 1, 2, 1, 2, 1, 4], [3, 2, 3, 2, 3, 3], [2, 3, 2, 3, 2, 4]],
    ends: [[3, 3, -2, 8], [3, 1, 12], [2, 3, 11]], moves: [-1, 1, -1, 1, 3, -3],
  },
  {
    id: 'space', title: 'Space epic', kind: 'lead', tonic: 'C', minor: false,
    shelf: 'action', sound: { lead: 'cinehorn', bass: 'cinebraam', chord: 'cinestrings', bell: 'cinestar' },
    about: 'Jumps of a fourth and a fifth, then a long note to look out of the window. The raised fourth is the starlight.',
    ladder: 'G4 C5 D5 E5 F#5 G5 A5 C6', strong: 'G4 C5 G5 E5', home: 'C5',
    rhythms: [[4, 12], [2, 2, 8, 4], [6, 2, 8], [3, 1, 8, 4]],
    ends: [[4, 12], [16], [2, 2, 12]], moves: [2, 2, 1, -1, -1, 3, -2],
  },
  {
    id: 'chase', title: 'Car chase', kind: 'bass', tonic: 'E', minor: true,
    shelf: 'action', sound: { lead: 'brutex', bass: 'cinechase', chord: 'cinetremolo', bell: 'marimbax' },
    about: 'Sixteenths on one low note, with the others biting in off the beat. It pushes the track without touching the tempo.',
    ladder: 'E2 F2 G2 A2 Bb2 B2 D3 E3', strong: 'E2', home: 'E2',
    rhythms: [[1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 2], [1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1, 2], [2, 1, 2, 1, 2, 2, 1, 2, 1, 2], [1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 2, 2]],
    ends: [[1, 1, 1, 1, 2, 2, 2, 2, 4], [2, 1, 2, 1, 2, 2, 2, 4]], moves: [0, 0, 0, 1, 2, -2, 4, -1],
  },
  {
    id: 'noir', title: 'Night detective', kind: 'lead', tonic: 'C', minor: true,
    shelf: 'night', sound: { lead: 'cinesax', bass: 'cinespy', chord: 'epianox', bell: 'cinevibes' },
    about: 'Late, rain, a saxophone somewhere. Blue notes that slide down and arrive after the beat.',
    ladder: 'C4 Eb4 F4 F#4 G4 Bb4 C5 D5 Eb5', strong: 'C4 Eb4 G4 Bb4 D5', home: 'G4',
    rhythms: [[-2, 2, 3, 3, 6], [3, 3, 6, -4], [-4, 2, 2, 3, 5], [6, 2, 2, 6]],
    ends: [[-2, 2, 12], [3, 13], [2, 2, 2, 10]], moves: [-1, -1, -1, 1, 2, -2],
  },
  {
    id: 'heist', title: 'The perfect heist', kind: 'bass', tonic: 'G', minor: true,
    shelf: 'action', sound: { lead: 'cinetwang', bass: 'cinetoe', chord: 'pizzx', bell: 'marimbax' },
    about: 'A bass on tiptoe: short steps, a chromatic slip, a stop to listen. Works with nothing but hats and snaps.',
    ladder: 'D2 F2 F#2 G2 Bb2 C3 C#3 D3 F3 G3', strong: 'G2 D3 G3', home: 'G2',
    rhythms: [[2, -2, 2, 2, -2, 2, 2, 2], [2, -1, 1, 2, -2, 2, 2, 2, 2], [2, 2, -2, 2, 2, -2, 2, 2], [2, -2, 1, 1, 2, -2, 2, 2, 2]],
    ends: [[2, 2, 2, 2, 2, -6], [2, -2, 2, 2, 4, -4]], moves: [1, 1, 1, -1, -1, 2, -3],
  },
  {
    id: 'neon', title: 'Neon city', kind: 'lead', tonic: 'A', minor: true,
    shelf: 'night', sound: { lead: 'cineneon', bass: 'poly106bass', chord: 'cineneonpad', bell: 'cinestar' },
    about: 'Chords broken into sixteenths, as on an old synthesiser with the arpeggiator left on. Wet streets, a long drive.',
    ladder: '', strong: '', home: 'A4',
    chords: [['A3 C4 E4 A4 B4', 'F3 A3 C4 F4 G4', 'C4 E4 G4 B4 C5', 'G3 B3 D4 G4 A4'], ['A3 E4 A4 C5 E5', 'G3 D4 G4 B4 D5', 'F3 C4 F4 A4 C5', 'E3 B3 E4 G4 B4'], ['D4 F4 A4 C5 E5', 'A3 C4 E4 G4 B4', 'F3 A3 C4 E4 G4', 'E3 G#3 B3 E4 G#4']],
    rhythms: [[1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1], [1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 2, 2]],
    ends: [], moves: [],
  },
  {
    id: 'ghost', title: 'A ghost in the attic', kind: 'lead', tonic: 'B', minor: true,
    shelf: 'spooky', sound: { lead: 'spooktheremin', bass: 'spookcellar', chord: 'spookchoir', bell: 'spooktoll' },
    about: 'A voice without a body: long notes that slide into each other and never quite settle. Try it with nothing under it.',
    ladder: 'F#4 G4 A#4 B4 C5 D5 E5 F5 F#5 G5', strong: 'F#4 B4 D5 F#5', home: 'B4',
    rhythms: [[8, 8], [6, 6, 4], [12, 4], [4, 8, 4]],
    ends: [[16], [6, 10], [4, 12]], moves: [1, 1, -1, -1, 3, -3, 4],
  },
  {
    id: 'castle', title: 'The count’s castle', kind: 'chord', tonic: 'D', minor: true,
    shelf: 'spooky', sound: { lead: 'spookghost', bass: 'spookbeast', chord: 'spookorgan', bell: 'spookbox' },
    about: 'An organ nobody is sitting at. Minor and diminished chords, broken from the bottom up, by candlelight.',
    ladder: '', strong: '', home: 'D4',
    chords: [['D3 A3 D4 F4 A4', 'C#3 G3 Bb3 E4 G4', 'D3 A3 D4 F4 A4', 'G3 Bb3 C#4 E4 A4'], ['D3 F3 A3 D4 F4', 'Eb3 G3 Bb3 Eb4 G4', 'C#3 E3 G3 Bb3 E4', 'D3 F3 A3 D4 A4'], ['Bb2 F3 Bb3 D4 F4', 'G#2 F3 B3 D4 F4', 'A2 E3 A3 C#4 G4', 'D3 A3 D4 F4 A4']],
    rhythms: [[2, 2, 2, 2, 2, 2, 2, 2], [1, 1, 1, 1, 4, 1, 1, 1, 1, 4], [3, 1, 2, 2, 3, 1, 2, 2]],
    ends: [], moves: [],
  },
  {
    id: 'cellar', title: 'Down to the cellar', kind: 'bass', tonic: 'C', minor: true,
    shelf: 'spooky', sound: { lead: 'spookghost', bass: 'spookcellar', chord: 'spookstab', bell: 'spooktoll' },
    about: 'Low steps with too much silence between them. The tritone is the stair that creaks.',
    ladder: 'C2 Db2 Eb2 F#2 G2 Ab2 B2 C3', strong: 'C2 F#2 C3', home: 'C2',
    rhythms: [[3, -5, 2, 2, -4], [2, -2, 4, -4, 4], [6, -2, 1, 1, 2, -4], [-4, 4, 2, -2, 4]],
    ends: [[4, -4, 8], [2, -2, 12], [-4, 12]], moves: [-1, 1, 3, -3, 4, 2],
  },
];

/**
 * Where a phrase with this sound goes: a track that has the sound already, else one of its kind that plays nothing yet
 * and is as it was added, else a new one (its number is the count of tracks). A sound somebody uses or chose is never changed. Null = no room.
 */
export function seatFor(p: Pick<Project, 'tracks' | 'patterns'>, kind: MuseKind, preset: string): number | null {
  const base = presetParams(getPreset(kind, DEFAULT_PRESET[kind]));
  const fresh = (t: Project['tracks'][number]) => t.kind === kind && t.preset === DEFAULT_PRESET[kind] && !t.patch && !isSampled(t)
    && Object.entries(base).every(([k, v]) => t.params[k as keyof typeof base] === v);
  const free = (i: number) => !p.patterns.some((pt) => pt.has[i] || holdsNotes(pt, i));
  const has = p.tracks.findIndex((t) => t.kind === kind && t.preset === preset && !t.patch && !isSampled(t));
  if (has >= 0) return has;
  const idle = p.tracks.findIndex((t, i) => fresh(t) && free(i));
  if (idle >= 0) return idle;
  return p.tracks.length < MAX_TRACKS ? p.tracks.length : null;
}

const words = (s: string) => s.split(' ').filter(Boolean);

/** A new phrase in a mood: four bars, A A′ A B, or four chords broken in one figure. */
export function film(m: Mood, seed: number): Classic {
  const rng = mulberry32(seed);
  const pick = <T>(l: T[]): T => l[Math.floor(rng() * l.length)];
  const bars: string[][] = [];
  const write = (lens: number[], notes: string[]) => {
    let i = 0;
    return lens.map((n) => (n < 0 ? `r:${-n}` : `${notes[i++]}:${n}`));
  };
  const sounding = (lens: number[]) => lens.filter((n) => n > 0).length;

  if (m.chords) {
    const lens = pick(m.rhythms);
    // one figure for all four chords: a bass note, then the others in an order that comes round every 4, 6 or 8
    const cell = [0, ...Array.from({ length: pick([3, 5, 7]) }, () => 1 + Math.floor(rng() * 4))];
    for (let i = 2; i < cell.length; i++) if (cell[i] === cell[i - 1]) cell[i] = 1 + (cell[i] % 4);
    for (const chord of pick(m.chords)) bars.push(write(lens, lens.map((_, i) => words(chord)[cell[i % cell.length]])));
  } else {
    const ladder = words(m.ladder);
    const strong = words(m.strong).map((n) => ladder.indexOf(n));
    const home = ladder.indexOf(m.home);
    const creep = m.creep && pick(m.creep).map((n) => ladder.indexOf(n));
    const clamp = (i: number) => Math.max(0, Math.min(ladder.length - 1, i));
    const nearest = (i: number) => strong.reduce((b, x) => (Math.abs(x - i) < Math.abs(b - i) ? x : b), strong[0]);
    /**
     * A walk from `from`; notes on the first and third beat lean on a strong tone; a creeping voice
     * takes the first note of every beat, up in one bar and back in the next.
     */
    const walk = (lens: number[], from: number, bar: number): number[] => {
      let at = from;
      let step = 0;
      let beat = -1;
      const out: number[] = [];
      for (const n of lens) {
        if (n > 0) {
          if (out.length) {
            const d = pick(m.moves);
            // at an edge it turns back instead of standing still
            at = clamp(at + d) === at && d ? clamp(at - d) : clamp(at + d);
          }
          const q = Math.floor(step / 4);
          if (creep && q !== beat) at = creep[bar ? 3 - q : q];
          else if (!creep && step % 8 === 0) at = nearest(at);
          beat = q;
          out.push(at);
        }
        step += Math.abs(n);
      }
      return out;
    };
    const rhythm = pick(m.rhythms);
    const a = walk(rhythm, pick(strong), 0);
    // the answer: the same rhythm and beginning, another end
    const cut = Math.ceil(a.length / 2);
    const a2 = [...a.slice(0, cut), ...walk(rhythm, a[0], 1).slice(cut)];
    const end = pick(m.ends);
    const b = walk(end, a2[a2.length - 1], 1).slice(0, sounding(end) - 1).concat(home);
    // a melody that never leaves its place is no melody; a bass may stay
    if (m.kind !== 'bass' && new Set([...a, ...a2]).size < 4) return film(m, seed + 0x9e3779b9);
    for (const [lens, line] of [[rhythm, a], [rhythm, a2], [rhythm, a], [end, b]] as const) bars.push(write([...lens], line.map((i) => ladder[i])));
  }
  return { id: m.id, group: 'Other', composer: '', opus: '', title: m.title, about: m.about, kind: m.kind, tonic: m.tonic, minor: m.minor, notes: bars.flat().join(' ') };
}
