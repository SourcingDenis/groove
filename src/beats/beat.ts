/**
 * A beat of the library as data: drums as text, a bass line and a tune as notes. Pure and light: the site reads it, the
 * build makes a page per beat from it (beats-plugin.ts), the app turns it into a project (project.ts).
 */
import type { Key, TrackKind } from '../model';

/** The drums a beat can have. `track` is its name in a project, `vol` in dB that track's own level, `preset` its sound; none: the kit's. */
export const DRUMS = {
  kick: { label: 'Kick', track: 'Kick', kind: 'kick', vol: -4, c: 0 },
  snare: { label: 'Snare', track: 'Snare', kind: 'snare', vol: -8, c: 1 },
  clap: { label: 'Clap', track: 'Clap', kind: 'snare', preset: 'clapx', vol: -8, c: 6 },
  rim: { label: 'Rim', track: 'Rim', kind: 'snare', preset: 'rimx', vol: -9, c: 6 },
  hat: { label: 'Closed hat', track: 'Closed hat', kind: 'hat', vol: -18, c: 2 },
  open: { label: 'Open hat', track: 'Open hat', kind: 'hat', preset: 'openx', vol: -18, c: 3 },
  ride: { label: 'Ride', track: 'Ride', kind: 'hat', preset: 'ridex', vol: -18, c: 3 },
  shaker: { label: 'Shaker', track: 'Shaker', kind: 'hat', preset: 'shakerx', vol: -18, c: 5 },
  tom: { label: 'Tom', track: 'Tom', kind: 'snare', preset: 'tomx', vol: -8, c: 5 },
  conga: { label: 'Conga', track: 'Conga', kind: 'snare', preset: 'congax', vol: -11, c: 5 },
  cowbell: { label: 'Cowbell', track: 'Cowbell', kind: 'hat', preset: 'cowbellx', vol: -18, c: 5 },
} as const satisfies Record<string, { label: string; track: string; kind: TrackKind; preset?: string; vol: number; c: number }>;
export type DrumId = keyof typeof DRUMS;

/** Only sounds computed into buffers (engine/tones.ts): the page plays them as the app does, without its engine. `gain`: `struck` in engine/instruments.ts. */
export const BASS = { label: 'Bass', track: 'Bass', kind: 'bass', preset: 'pickx', vol: -8, c: 4, gain: 0.75 } as const;
// louder than in a new project: here the tune has the room to itself
const bell = { track: 'Bell', kind: 'bell', vol: -10, c: 7, gain: 0.36 } as const;
const chord = { track: 'Chord', kind: 'chord', vol: -8, c: 7 } as const;
export const TUNES = {
  bell: { label: 'Bell', preset: 'bellx', ...bell },
  marimba: { label: 'Marimba', preset: 'marimbax', ...bell },
  glass: { label: 'Glass', preset: 'glassx', ...bell },
  kalimba: { label: 'Kalimba', preset: 'kalimbax', ...bell },
  guitar: { label: 'Guitar', preset: 'guitarx', ...chord, gain: 1.15 * 10 ** (-8 / 20) },
  harp: { label: 'Harp', preset: 'harpx', ...chord, gain: 1.15 * 10 ** (-8 / 20) },
  pizzicato: { label: 'Pizzicato', preset: 'pizzx', ...chord, gain: 1.15 * 10 ** (-6 / 20) },
  pluck: { label: 'Pluck', track: 'Lead', kind: 'lead', preset: 'pluckx', vol: -12, c: 7, gain: 1.2 },
} as const;
export type TuneId = keyof typeof TUNES;

export const GENRE_IDS = ['house', 'techno', 'garage', 'breaks', 'dnb', 'boombap', 'trap', 'drill', 'lofi', 'dembow', 'amapiano', 'electro'] as const;
export type GenreId = (typeof GENRE_IDS)[number];
export const GENRE_NAMES: Record<GenreId, string> = {
  house: 'House', techno: 'Techno', garage: 'UK garage', breaks: 'Breakbeat', dnb: 'Drum & bass', boombap: 'Boom bap',
  trap: 'Trap', drill: 'Drill', lofi: 'Lo-fi', dembow: 'Dembow', amapiano: 'Amapiano', electro: 'Electro',
};

export interface Beat {
  /** its address: /b/<slug>/. Never change one that was published: people have the link */
  slug: string;
  name: string;
  genre: GenreId;
  bpm: number;
  swing?: number;
  kit: '808x' | '909x' | 'techx' | 'lofix';
  key: Key;
  /** 16 or 32 steps: X accent, x hit, o soft, - ghost, 2 3 4 a roll of so many, . nothing. A row of 16 repeats in a beat of 32. Spaces are for the eye */
  drums: Partial<Record<DrumId, string>>;
  /** a drum behind the grid (or ahead of it, below 0), in steps */
  late?: Partial<Record<DrumId, number>>;
  /** `step:note`, `step:note*steps`, `step:note+note`; C4 is MIDI 60 */
  bass?: string;
  tune?: { sound: TuneId; line: string };
}

export interface Hit { step: number; vel: number; ratchet: number; notes: number[]; len: number }
export interface Lane { id: string; label: string; track: string; kind: TrackKind; preset: string; vol: number; c: number; gain: number; late: number; hits: Hit[] }

const VEL: Record<string, number> = { X: 1, x: 0.85, o: 0.55, '-': 0.3 };

/** Null for text that is not a row. */
export function parseRow(text: string): (Pick<Hit, 'vel' | 'ratchet'> | null)[] | null {
  const row = text.replace(/\s/g, '');
  if (!/^[Xxo\-234.]+$/.test(row) || (row.length !== 16 && row.length !== 32)) return null;
  return [...row].map((ch) => (ch === '.' ? null : ch in VEL ? { vel: VEL[ch], ratchet: 1 } : { vel: 0.6, ratchet: Number(ch) }));
}

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function parseLine(text: string): Hit[] | null {
  const out: Hit[] = [];
  for (const word of text.trim().split(/\s+/)) {
    const m = /^(\d+):([A-G#b\d+]+)(?:\*(\d+))?$/.exec(word);
    if (!m) return null;
    const notes: number[] = [];
    for (const n of m[2].split('+')) {
      const k = /^([A-G])([#b]?)(\d)$/.exec(n);
      if (!k) return null;
      notes.push(PC[k[1]] + (k[2] === '#' ? 1 : k[2] ? -1 : 0) + (Number(k[3]) + 1) * 12);
    }
    out.push({ step: Number(m[1]), vel: 0.85, ratchet: 1, notes, len: Number(m[3] ?? 2) });
  }
  return out;
}

const size = (row: string) => row.replace(/\s/g, '').length;
/** 16 steps, or 32 when a drum or a line goes on into a second bar. */
export function stepsOf(b: Beat): number {
  const lines = [b.bass, b.tune?.line].flatMap((l) => (l ? parseLine(l) ?? [] : []));
  return Object.values(b.drums).some((r) => size(r) > 16) || lines.some((h) => h.step > 15) ? 32 : 16;
}

/** The beat, a row per instrument, drums first, as long as the beat. */
export function lanes(b: Beat): Lane[] {
  const n = stepsOf(b);
  const out: Lane[] = [];
  for (const [id, text] of Object.entries(b.drums) as [DrumId, string][]) {
    const row = parseRow(text) ?? [];
    const d = DRUMS[id];
    const hits = Array.from({ length: row.length ? n : 0 }, (_, step) => ({ step, h: row[step % row.length] }))
      .flatMap(({ step, h }) => (h ? [{ ...h, step, notes: [], len: 1 }] : []));
    out.push({ id, ...d, preset: 'preset' in d ? d.preset : b.kit, gain: 1, late: b.late?.[id] ?? 0, hits });
  }
  // a line of one bar repeats too
  const line = (text: string) => {
    const hits = parseLine(text) ?? [];
    return n === 32 && hits.every((h) => h.step < 16) ? [...hits, ...hits.map((h) => ({ ...h, step: h.step + 16 }))] : hits;
  };
  if (b.bass) out.push({ id: 'bass', ...BASS, late: 0, hits: line(b.bass) });
  if (b.tune) out.push({ id: 'tune', ...TUNES[b.tune.sound], late: 0, hits: line(b.tune.line) });
  return out;
}

/** Seconds a step starts after the grid's start: swing and all, as Tone's transport does it for sixteenths. */
export const stepTime = (step: number, bpm: number, swing = 0) => ((step + (step % 2 ? (swing * 2) / 3 : 0)) * 60) / bpm / 4;

const ROOTS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const rootName = (k: Key) => ROOTS[k.root];
