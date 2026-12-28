import { BEATS } from '../../beats/catalogue';
import { lanes, parseLine, parseRow, stepsOf, type GenreId } from '../../beats/beat';
import type { Key } from '../../model';
import { SCALES, snapToScale } from '../../notes';
import type { DrumHits, GenHit } from '../generate';
import { BASSES, FILLS, GROOVES, LEADS, type LineText, type Mode } from './phrases';

/**
 * The library's phrases as hits, in the key they were written in, and the way to carry one into another key and onto
 * other chords. Lines come from phrases.ts and from the beats of the site's library. Pure, so it is tested.
 */
export interface Phrase {
  id: string;
  role: 'lead' | 'bass';
  key: Key;
  bars: number;
  hits: GenHit[];
  /** the root (pitch class) heard in each bar; null where there is none to hear */
  roots: (number | null)[];
  /** first letters of the moods it suits */
  moods: string;
  /** written before the critic learnt anything: a beat of the site's library */
  site?: boolean;
}
export interface Groove { id: string; bars: number; drums: DrumHits; moods: string; site?: boolean }

const pc = (n: number) => ((n % 12) + 12) % 12;
const KEYS: Record<Mode, Key> = { m: { root: 9, scale: 'minor' }, M: { root: 0, scale: 'major' }, d: { root: 2, scale: 'dorian' }, p: { root: 4, scale: 'phrygian' } };
const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const GENRE_MOODS: Record<GenreId, string> = {
  house: 'hn', techno: 'ha', garage: 'hn', breaks: 'an', dnb: 'am', boombap: 'nm', trap: 'ao', drill: 'ao', lofi: 'nm', dembow: 'hn', amapiano: 'hn', electro: 'ha',
};

/** One voice: a note ends where the next one starts, and inside the phrase. */
export function fitMono(hits: GenHit[], total: number): GenHit[] {
  const by = new Map<number, GenHit>();
  for (const h of hits) if (h.step >= 0 && h.step < total) by.set(h.step, h);
  const out = [...by.values()].sort((a, b) => a.step - b.step);
  return out.map((h, i) => ({ ...h, len: Math.max(1, Math.min(h.len, (out[i + 1]?.step ?? total) - h.step)) }));
}

/** On the beat a little louder than off it, the way a hand plays: written lines carry no loudness of their own. */
export const touch = (step: number, base = 0.82): number =>
  Math.round((base + (step % 16 === 0 ? 0.08 : step % 4 === 0 ? 0.04 : step % 2 === 0 ? -0.04 : -0.12)) * 100) / 100;

function written(t: LineText, role: Phrase['role']): Phrase {
  const hits = parseLine(t.line);
  if (!hits) throw new Error(`phrase ${t.id} cannot be read`);
  return {
    id: t.id, role, key: KEYS[t.mode], bars: 2, moods: t.moods, roots: t.h.split(' ').map((n) => NAMES[n]),
    hits: fitMono(hits.map((h) => ({ step: h.step, notes: h.notes, vel: touch(h.step), len: h.len })), 32),
  };
}

const VOICES = ['kick', 'snare', 'hat'] as const;
const drumRow = (text: string, bars: number): GenHit[] => {
  const row = parseRow(text);
  if (!row) throw new Error(`row ${text} cannot be read`);
  return Array.from({ length: bars * 16 }, (_, step) => ({ step, h: row[step % row.length] }))
    .flatMap(({ step, h }) => (h ? [{ step, notes: [], vel: h.vel, len: 1, ...(h.ratchet > 1 ? { ratchet: h.ratchet } : {}) }] : []));
};

function fromSite(): { lines: Phrase[]; grooves: Groove[] } {
  const lines: Phrase[] = [];
  const grooves: Groove[] = [];
  for (const b of BEATS) {
    const all = lanes(b);
    const total = stepsOf(b);
    const bars = total / 16;
    const moods = GENRE_MOODS[b.genre];
    const mono = (id: string) => fitMono((all.find((l) => l.id === id)?.hits ?? []).map((h) => ({ step: h.step, notes: h.notes, vel: touch(h.step), len: h.len })), total);
    const bass = mono('bass');
    const roots = Array.from({ length: bars }, (_, k) => { const h = bass.find((x) => x.step >= k * 16 && x.step < k * 16 + 16); return h ? pc(h.notes[0]) : null; });
    const add = (role: Phrase['role'], hits: GenHit[]) => { if (hits.length >= 4) lines.push({ id: `${b.slug}/${role}`, role, key: b.key, bars, hits, roots, moods, site: true }); };
    add('bass', bass);
    add('lead', mono('tune'));
    const drums: DrumHits = { kick: [], snare: [], hat: [] };
    // the loudest of the drums that share a voice on a step (a clap over a snare)
    for (const v of VOICES) {
      const by = new Map<number, GenHit>();
      for (const l of all) if (l.kind === v) for (const h of l.hits) if ((by.get(h.step)?.vel ?? 0) < h.vel) by.set(h.step, { step: h.step, notes: [], vel: h.vel, len: 1, ...(h.ratchet > 1 ? { ratchet: h.ratchet } : {}) });
      drums[v] = [...by.values()].sort((x, y) => x.step - y.step);
    }
    grooves.push({ id: b.slug, bars, drums, moods, site: true });
  }
  return { lines, grooves };
}

const site = fromSite();
export const LINES: Phrase[] = [...site.lines, ...LEADS.map((t) => written(t, 'lead')), ...BASSES.map((t) => written(t, 'bass'))];
export const BEAT_GROOVES: Groove[] = [
  ...site.grooves,
  ...GROOVES.map((g) => ({ id: g.id, bars: 2, moods: g.moods, drums: { kick: drumRow(g.kick, 2), snare: drumRow(g.snare, 2), hat: drumRow(g.hat, 2) } })),
];
/** A fill's bar per drum; null keeps what the drum played. */
export const FILL_BARS: { id: string; drums: Record<keyof DrumHits, GenHit[] | null> }[] = FILLS.map((f) => ({
  id: f.id,
  drums: Object.fromEntries(VOICES.map((v) => [v, f[v] === '=' ? null : drumRow(f[v], 1)])) as Record<keyof DrumHits, GenHit[] | null>,
}));

const majorish = (k: Key) => k.scale === 'major';
/** The key new notes are written in: one with seven notes when the project is set to all of them. */
export const tonalKey = (k: Key): Key => (k.scale === 'chromatic' ? { root: k.root, scale: 'minor' } : k);
export const sameFamily = (a: Key, b: Key) => majorish(a) === majorish(tonalKey(b));

/** How many scale steps `midi` is above the tonic of `key`, and how far it is off the scale. */
function degree(midi: number, key: Key): { d: number; off: number } {
  const steps = SCALES[key.scale].steps;
  const m = snapToScale(midi, key);
  const rel = m - key.root;
  return { d: Math.floor(rel / 12) * steps.length + steps.indexOf(pc(rel)), off: midi - m };
}

/** A note carried from one key to the same place of another: by scale step, or by the nearest note when the scales differ in size. */
export function carry(midi: number, from: Key, to: Key): number {
  const a = SCALES[from.scale].steps, b = SCALES[to.scale].steps;
  if (a.length !== b.length) return snapToScale(midi - from.root + to.root, to);
  const { d, off } = degree(midi, from);
  const oct = Math.floor(d / b.length);
  return to.root + oct * 12 + b[d - oct * b.length] + off;
}

/** The nearest note of `pcs` to `midi`, the lower one on a tie. */
export function toward(midi: number, pcs: number[]): number {
  for (let k = 0; k < 7; k++) {
    if (pcs.includes(pc(midi - k))) return midi - k;
    if (pcs.includes(pc(midi + k))) return midi + k;
  }
  return midi;
}

/**
 * A phrase in another key, over other chords. Each bar moves by the distance between its own root and the chord's, and
 * the notes that held the phrase up (long ones, the ones on the beat) land on tones of the chord. Then the whole
 * line goes to the octave that fits `range` best, so its shape stays.
 */
export function carryPhrase(p: Phrase, to: Key, chords: { root: number; pcs: number[] }[] | null, range: [number, number]): GenHit[] {
  const key = tonalKey(to);
  const hits = p.hits.map((h) => {
    const b = Math.floor(h.step / 16);
    const ch = chords?.[b % chords.length];
    const from = p.roots[b % p.roots.length];
    const notes = h.notes.map((n0) => {
      let n = carry(n0, p.key, key);
      if (!ch || from === null) return n;
      const rootNow = pc(carry(from + 60, p.key, key));
      let by = pc(ch.root - rootNow);
      if (by > 6) by -= 12;
      n = snapToScale(n + by, key);
      const holds = h.len >= 3 || h.step % 4 === 0;
      const wasTone = [0, 3, 4, 7].includes(pc(n0 - from));
      return holds && (wasTone || h.step % 16 === 0) ? toward(n, ch.pcs) : n;
    });
    return { ...h, notes: [...new Set(notes)].sort((x, y) => x - y) };
  });
  const all = hits.flatMap((h) => h.notes);
  const mid = (Math.min(...all) + Math.max(...all)) / 2;
  const shift = Math.round(((range[0] + range[1]) / 2 - mid) / 12) * 12;
  const fold = (n: number) => { let x = n + shift; while (x > range[1]) x -= 12; while (x < range[0]) x += 12; return x; };
  return hits.map((h) => ({ ...h, notes: [...new Set(h.notes.map(fold))].sort((x, y) => x - y) }));
}
