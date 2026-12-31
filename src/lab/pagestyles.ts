/**
 * The styles of the make page (chain.ts). A style is not one tempo, one key and one set of sounds: each new track is
 * cast anew from what the style allows, so two tracks of one style differ before a note is written. Every sound here is
 * one that the page computes by itself (engine/tones.ts, engine/softsynth.ts). The beats are in looks.ts. Pure.
 */
import { mulberry32 } from './generate';
import { GENRES, type Genre } from './starter';

/** Presets of the three instruments. */
export interface Sounds { bass: string; chord: string; lead: string }
/** What a track is made with: drawn once, kept with it. `sounds`: which set of the style. */
export interface Cast { bpm: number; root: number; sounds: number }

export interface PageStyle extends Genre {
  /** the tempos it is made at */
  tempo: [number, number];
  /** the first is the one a track without a cast has */
  sounds: Sounds[];
  /** shapes of the melody, a throw takes one of them */
  melodies: string[];
  /** rhythms of a bass that has one of its own (bassline.ts): it goes between the kicks, not with them */
  lines?: string[];
}

const app = (id: string) => GENRES.find((g) => g.id === id)!;
const of = (g: Genre, more: Omit<PageStyle, keyof Genre | 'melodies'> & { melodies?: string[] }): PageStyle => ({ ...g, melodies: [g.styles.melody!], ...more });
const kit = (id: string, mix: Genre['sound']['mix'] = {}): Genre['sound'] => ({ kit: id, presets: {}, mix: { kick: { vol: -3 }, hat: { vol: -13 }, bass: { vol: -7 }, ...mix } });

/** Sixteen letters a bar, as in looks.ts. */
export const PAGE_STYLES: PageStyle[] = [
  of(app('house'), { tempo: [120, 126], sounds: [{ bass: 'pickx', chord: 'harpx', lead: 'pluckx' }, { bass: 'sawx', chord: 'epianox', lead: 'softx' }, { bass: 'subx', chord: 'stabx', lead: 'pluckx' }], melodies: ['arp', 'motif', 'callresponse'] }),
  of(app('techno'), { tempo: [126, 134], sounds: [{ bass: 'pickx', chord: 'pizzx', lead: 'pluckx' }, { bass: 'ebmx', chord: 'stabx', lead: 'squarex' }, { bass: 'reesex', chord: 'stabx', lead: 'digitalx' }], melodies: ['ostinato', 'sequence'] }),
  {
    // long minor chords, a bass between the kicks and a broken chord that runs over both
    id: 'progtrance', label: 'Progressive trance', bpm: 132, tempo: [128, 134], key: { root: 9, scale: 'minor' }, density: 0.75, swing: 0, mood: 'melancholy',
    styles: { drums: 'four', bass: 'pulse', chords: 'pad' }, melodies: ['arp', 'sequence', 'arp', 'motif'], sound: kit('909x'),
    sounds: [{ bass: 'sawx', chord: 'stringsx', lead: 'pluckx' }, { bass: 'offbeatx', chord: 'padx', lead: 'sawx' }],
    lines: ['..X...X...X...X.', '..Xx..Xx..Xx..Xx', '.xX..xX..xX..xXx', '..X..xX...X..xX.'],
  },
  {
    // the rolling bass and the lead of trance over the kick and the few notes of techno
    id: 'trancetechno', label: 'Trance techno', bpm: 138, tempo: [134, 142], key: { root: 4, scale: 'minor' }, density: 0.75, swing: 0, mood: 'hypnotic',
    styles: { drums: 'four', bass: 'pulse', chords: 'pulse' }, melodies: ['ostinato', 'sequence', 'arp'], sound: kit('techx'),
    sounds: [{ bass: 'offbeatx', chord: 'stabx', lead: 'squarex' }, { bass: 'acid303', chord: 'padx', lead: 'sawx' }],
    lines: ['.xXx.xXx.xXx.xXx', '..Xx..Xx..Xx..Xx', '.xX..xXx.xX..xXx', '..X..xX...X..xXx'],
  },
  {
    id: 'downtempo', label: 'Downtempo', bpm: 92, tempo: [84, 100], key: { root: 2, scale: 'dorian' }, density: 0.5, swing: 0.12, mood: 'nostalgic',
    styles: { drums: 'broken', bass: 'riff', chords: 'pad' }, melodies: ['callresponse', 'motif', 'echo', 'question'], sound: kit('lofix', { hat: { vol: -14 } }),
    sounds: [{ bass: 'subx', chord: 'epianox', lead: 'softx' }, { bass: 'pickx', chord: 'padx', lead: 'pluckx' }],
  },
  {
    // chords that do not settle, a melody that slips along the bar, a beat that breaks into rolls
    id: 'idm', label: 'IDM', bpm: 118, tempo: [96, 142], key: { root: 6, scale: 'minor' }, density: 0.6, swing: 0, mood: 'obscure',
    styles: { drums: 'broken', bass: 'riff', chords: 'swell' }, melodies: ['displace', 'develop', 'echo', 'modulate'], sound: kit('techx'),
    sounds: [{ bass: 'subx', chord: 'padx', lead: 'digitalx' }, { bass: 'ebmx', chord: 'stringsx', lead: 'pluckx' }, { bass: 'reesex', chord: 'harpx', lead: 'softx' }],
  },
  {
    ...app('electro'), tempo: [122, 130], melodies: ['callresponse', 'sequence', 'ostinato'], sound: kit('808x'),
    sounds: [{ bass: 'ebmx', chord: 'padx', lead: 'digitalx' }, { bass: 'sawx', chord: 'stringsx', lead: 'squarex' }],
  },
  {
    ...app('breaks'), tempo: [126, 136], melodies: ['echo', 'motif', 'callresponse'], sound: kit('909x'), mood: 'melancholy',
    sounds: [{ bass: 'reesex', chord: 'padx', lead: 'pluckx' }, { bass: 'acid303', chord: 'stabx', lead: 'squarex' }],
  },
  {
    id: 'garage', label: 'UK garage', bpm: 132, tempo: [129, 135], key: { root: 5, scale: 'minor' }, density: 0.6, swing: 0.25, mood: 'nostalgic',
    styles: { drums: 'twostep', bass: 'riff', chords: 'push' }, melodies: ['callresponse', 'question', 'motif'], sound: kit('909x'),
    sounds: [{ bass: 'subx', chord: 'epianox', lead: 'pluckx' }, { bass: 'reesex', chord: 'stabx', lead: 'softx' }],
  },
  {
    id: 'dnb', label: 'Drum & bass', bpm: 172, tempo: [168, 176], key: { root: 7, scale: 'minor' }, density: 0.5, swing: 0, mood: 'melancholy',
    styles: { drums: 'dnb', bass: 'riff', chords: 'pad' }, melodies: ['motif', 'question', 'echo'], sound: kit('909x'),
    sounds: [{ bass: 'reesex', chord: 'padx', lead: 'pluckx' }, { bass: 'subx', chord: 'epianox', lead: 'softx' }],
  },
  of(app('lofi'), { tempo: [72, 84], sounds: [{ bass: 'pickx', chord: 'guitarx', lead: 'pluckx' }, { bass: 'subx', chord: 'epianox', lead: 'softx' }], melodies: ['motif', 'question', 'callresponse'] }),
  of(app('hiphop'), { tempo: [82, 94], sounds: [{ bass: 'pickx', chord: 'guitarx', lead: 'pluckx' }, { bass: 'subx', chord: 'epianox', lead: 'softx' }, { bass: 'subx', chord: 'harpx', lead: 'pluckx' }], melodies: ['motif', 'callresponse', 'echo'] }),
];

/** What brings a computed synth to the loudness of the strings the page began with, in dB (measured by ear-weighted level). */
export const TRIM: Record<string, number> = {
  'bass sawx': 3, 'bass subx': 3, 'bass reesex': 2, 'bass offbeatx': 5, 'bass ebmx': 3, 'bass acid303': 3,
  'chord padx': 3, 'chord stringsx': 5, 'chord stabx': 3,
  'lead squarex': -7, 'lead sawx': -5, 'lead softx': -7, 'lead digitalx': -4,
};

/** A tempo, a key and a set of sounds for a new track of the style. */
export function castOf(style: PageStyle, seed: number): Cast {
  const rng = mulberry32(seed ^ 0x6a09e667);
  const [lo, hi] = style.tempo;
  return { bpm: lo + Math.floor(rng() * (hi - lo + 1)), root: Math.floor(rng() * 12), sounds: Math.floor(rng() * style.sounds.length) };
}

/** A style for the next track. `seen`: the latest first; the later half of them may come again. */
export function drawStyle(seen: string[], seed: number): string {
  const away = new Set([...new Set(seen)].slice(0, PAGE_STYLES.length >> 1));
  const left = PAGE_STYLES.filter((s) => !away.has(s.id));
  return left[Math.floor(mulberry32(seed ^ 0x3c6ef372)() * left.length)].id;
}
