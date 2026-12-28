import type { Glyph } from './glyphs';

/**
 * Lays a one-line phrase out as a score: clef, key signature, notes with stems and beams, rests, ties, bar lines.
 * Pure geometry in units of a tenth of a staff space; `ui/Score.svelte` draws it. 4/4, sixteenths at the finest.
 */

/** A note as it is spelled: its place on the staff (0 = C0, one per letter) and its pitch. */
export interface Written { pos: number; midi: number }
export interface ScoreEvent { step: number; len: number; notes: Written[] }

/** whole octaves that bring most of `notes` into `range` */
export function guessOctave(notes: number[], [lo, hi]: [number, number]): number {
  const out = (o: number) => notes.reduce((s, n) => s + Math.max(0, lo - n - 12 * o, n + 12 * o - hi), 0);
  return [0, -1, 1, -2, 2, -3, 3].reduce((best, o) => (out(o) < out(best) ? o : best), 0);
}

export interface Sign { glyph: Glyph; x: number; y: number; /** index of the event it belongs to */ at?: number }
export interface Line { x1: number; y1: number; x2: number; y2: number; at?: number }
export interface Box { x: number; y: number; w: number; h: number; at?: number }
export interface Tie { d: string; at: number }
export interface System {
  bars: [number, number];
  width: number; top: number; height: number;
  signs: Sign[]; stems: Line[]; ledgers: Line[]; beams: Box[]; dots: { x: number; y: number; at: number }[]; ties: Tie[]; barlines: number[];
}

const SPACE = 10;
const HEAD = 11.8;
const STEM = 33;
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const mod = (a: number, n: number) => ((a % n) + n) % n;
const VALUES = [16, 12, 8, 6, 4, 3, 2, 1];
const DOTTED = [12, 6, 3];

/** order in which sharps and flats enter a signature, as letters (C = 0) */
const SHARPS = [3, 0, 4, 1, 5, 2, 6];
const FLATS = [6, 2, 5, 1, 4, 0, 3];
/** what the signature does to a letter: 1, -1 or 0 */
export const signatureOf = (fifths: number, letter: number) =>
  fifths > 0 ? (SHARPS.slice(0, fifths).includes(letter) ? 1 : 0) : FLATS.slice(0, -fifths).includes(letter) ? -1 : 0;

const alterOf = (n: Written) => n.midi - (12 * (Math.floor(n.pos / 7) + 1) + NATURAL[mod(n.pos, 7)]);
const ACCIDENTAL: Record<number, Glyph> = { [-2]: 'flat2', [-1]: 'flat', 0: 'natural', 1: 'sharp', 2: 'sharp2' };

/** A length as note values, never across a bar line: 10 steps are a half and an eighth, tied. */
export function valuesOf(step: number, len: number): { step: number; len: number }[] {
  const out: { step: number; len: number }[] = [];
  while (len > 0) {
    const room = Math.min(len, 16 - (step % 16));
    const v = VALUES.find((x) => x <= room)!;
    out.push({ step, len: v });
    step += v;
    len -= v;
  }
  return out;
}

/** Silence as rests, each inside its own beat, half or bar. */
export function restsOf(step: number, len: number): { step: number; len: number }[] {
  const out: { step: number; len: number }[] = [];
  while (len > 0) {
    const v = [16, 8, 4, 2, 1].find((x) => x <= len && step % x === 0)!;
    out.push({ step, len: v });
    step += v;
    len -= v;
  }
  return out;
}

export const clefOf = (events: ScoreEvent[]): 'treble' | 'bass' => {
  const all = events.flatMap((e) => e.notes.map((n) => n.midi));
  return all.reduce((a, b) => a + b, 0) / Math.max(1, all.length) >= 54 ? 'treble' : 'bass';
};

interface Piece { step: number; len: number; at: number; notes: Written[]; /** tied from the piece before */ tied: boolean }

/** Bars that fit into `width` (in score units), 1, 2 or 4. */
export function barsPerLine(events: ScoreEvent[], bars: number, width: number, fifths: number): number {
  // steps are spaced evenly, so the closest two notes decide: room for a head and the accidental of the next one
  const gap = Math.min(4, ...events.slice(1).map((e, i) => e.step - events[i].step));
  const need = (16 * 24) / gap + 17;
  const n = (width - headWidth(fifths)) / need;
  return [4, 2, 1].find((k) => k <= bars && k <= n) ?? 1;
}
const headWidth = (fifths: number) => 40 + Math.abs(fifths) * 9.5;

export function layout(events: ScoreEvent[], bars: number, fifths: number, width: number): System[] {
  const clef = clefOf(events);
  /** staff place of the bottom line: E4 or G2 */
  const bottom = clef === 'treble' ? 30 : 18;
  /** y of a staff place; the bottom line is 40, the top one 0 */
  const y = (pos: number) => 4 * SPACE - ((pos - bottom) * SPACE) / 2;
  const per = barsPerLine(events, bars, width, fifths);

  const pieces: Piece[] = events.flatMap((e, at) => valuesOf(e.step, e.len).map((v, i) => ({ ...v, at, notes: [...e.notes].sort((a, b) => a.pos - b.pos), tied: i > 0 })));
  const rests: { step: number; len: number }[] = [];
  let t = 0;
  for (const e of [...events, { step: bars * 16, len: 0 }]) {
    if (e.step > t) rests.push(...restsOf(t, e.step - t));
    t = Math.max(t, e.step + e.len);
  }

  const systems: System[] = [];
  for (let first = 0; first < bars; first += per) {
    const last = Math.min(bars, first + per);
    const s: System = { bars: [first, last], width, top: 0, height: 0, signs: [], stems: [], ledgers: [], beams: [], dots: [], ties: [], barlines: [] };
    s.signs.push(clef === 'treble' ? { glyph: 'treble', x: 2, y: 30 } : { glyph: 'bass', x: 2, y: 10 });
    const order = fifths > 0 ? SHARPS : FLATS;
    for (let i = 0; i < Math.abs(fifths); i++) {
      // the usual zigzag: sharps from the top line down, flats from the middle one up
      const base = fifths > 0 ? [38, 35, 39, 36, 33, 37, 34][i] : [34, 37, 33, 36, 32, 35, 31][i];
      const pos = clef === 'treble' ? base : base - 14;
      if (mod(pos, 7) !== order[i]) throw new Error('signature');
      s.signs.push({ glyph: fifths > 0 ? 'sharp' : 'flat', x: 32 + i * 9.5, y: y(pos) });
    }
    const x0 = headWidth(fifths);
    const barW = (width - x0) / (last - first);
    const LEFT = 15;
    /** a step's x; the bar keeps a margin for an accidental on its first note */
    const x = (step: number) => x0 + (Math.floor(step / 16) - first) * barW + LEFT + ((step % 16) / 16) * (barW - LEFT - 2);
    for (let b = first; b < last; b++) s.barlines.push(x0 + (b - first + 1) * barW);

    const inside = <T extends { step: number }>(l: T[]) => l.filter((p) => p.step >= first * 16 && p.step < last * 16);
    for (const r of inside(rests)) {
      const whole = r.len === 16;
      s.signs.push({ glyph: `rest${16 / r.len}` as Glyph, x: whole ? x(r.step) + barW / 2 - 20 : x(r.step), y: whole ? 10 : 20 });
    }

    const mine = inside(pieces);
    // accidentals: only what the signature and the bar so far do not say
    let bar = -1;
    let said = new Map<number, number>();
    for (const p of mine) {
      const b = Math.floor(p.step / 16);
      if (b !== bar) { bar = b; said = new Map(); }
      let shift = 0;
      for (const n of p.notes) {
        const alter = alterOf(n);
        if (alter === (said.get(n.pos) ?? signatureOf(fifths, mod(n.pos, 7)))) continue;
        said.set(n.pos, alter);
        if (p.tied) continue;
        s.signs.push({ glyph: ACCIDENTAL[alter] ?? 'natural', x: x(p.step) - (alter === -2 ? 18 : 11.5) - shift, y: y(n.pos), at: p.at });
        shift += 10;
      }
    }

    // beams: neighbours shorter than a quarter inside one beat
    const groups: Piece[][] = [];
    for (const p of mine) {
      const g = groups[groups.length - 1];
      const prev = g?.[g.length - 1];
      if (prev && p.len < 4 && prev.len < 4 && Math.floor(prev.step / 4) === Math.floor(p.step / 4)) g.push(p);
      else groups.push([p]);
    }
    for (const g of groups) {
      const places = g.flatMap((p) => p.notes.map((n) => n.pos));
      const far = Math.max(...places) + Math.min(...places) - 2 * (bottom + 4);
      const up = far < 0;
      const tip = up ? y(Math.max(...places)) - STEM : y(Math.min(...places)) + STEM;
      const stemX = (p: Piece) => x(p.step) + (up ? HEAD - 0.6 : 0.6);
      for (const p of g) {
        const px = x(p.step);
        p.notes.forEach((n, i) => {
          // two notes a step apart cannot share a side of the stem
          const beside = i > 0 && n.pos - p.notes[i - 1].pos === 1;
          s.signs.push({ glyph: p.len >= 16 ? 'whole' : p.len >= 8 ? 'half' : 'black', x: px + (beside ? HEAD - 1 : 0), y: y(n.pos), at: p.at });
          if (DOTTED.includes(p.len)) s.dots.push({ x: px + HEAD + 5, y: y(n.pos % 2 === bottom % 2 ? n.pos + 1 : n.pos), at: p.at });
          for (let q = bottom - 2; q >= n.pos; q -= 2) s.ledgers.push({ x1: px - 4, x2: px + HEAD + 4, y1: y(q), y2: y(q), at: p.at });
          for (let q = bottom + 10; q <= n.pos; q += 2) s.ledgers.push({ x1: px - 4, x2: px + HEAD + 4, y1: y(q), y2: y(q), at: p.at });
          if (p.tied) {
            const from = p.step === first * 16 ? x0 : x(mine[mine.indexOf(p) - 1].step) + HEAD;
            const ty = y(n.pos) + (up ? 8 : -8);
            const bow = up ? 9 : -9;
            s.ties.push({ d: `M${from + 1} ${ty}Q${(from + px) / 2} ${ty + bow} ${px - 1} ${ty}Q${(from + px) / 2} ${ty + bow * 0.65} ${from + 1} ${ty}`, at: p.at });
          }
        });
        if (p.len < 16) s.stems.push({ x1: stemX(p), x2: stemX(p), y1: y(up ? p.notes[0].pos : p.notes[p.notes.length - 1].pos), y2: tip, at: p.at });
      }
      if (g.length === 1) {
        if (g[0].len < 4) s.signs.push({ glyph: `flag${g[0].len === 1 ? 16 : 8}${up ? 'up' : 'down'}`, x: stemX(g[0]) - (up ? 0.6 : 0.6), y: tip, at: g[0].at });
        continue;
      }
      const top = up ? tip : tip - 5;
      const half = 0.6;
      s.beams.push({ x: stemX(g[0]) - half, y: top, w: stemX(g[g.length - 1]) - stemX(g[0]) + 2 * half, h: 5 });
      const second = up ? top + 7.5 : top - 7.5;
      g.forEach((p, i) => {
        if (p.len !== 1) return;
        const next = g[i + 1];
        const prev = g[i - 1];
        if (next?.len === 1) s.beams.push({ x: stemX(p) - half, y: second, w: stemX(next) - stemX(p) + 2 * half, h: 5 });
        else if (prev?.len !== 1) s.beams.push({ x: next ? stemX(p) - half : stemX(p) - 9, y: second, w: 9 + half, h: 5 });
      });
    }
    const ys = [...s.stems.flatMap((l) => [l.y1 - 6, l.y1 + 6, l.y2]), ...s.ledgers.flatMap((l) => [l.y1 - 6, l.y1 + 6]), ...mine.flatMap((p) => p.notes.flatMap((n) => [y(n.pos) - 6, y(n.pos) + 6]))];
    s.top = Math.min(clef === 'treble' ? -18 : -6, ...ys) - 4;
    s.height = Math.max(clef === 'treble' ? 58 : 46, ...ys) + 4 - s.top;
    systems.push(s);
  }
  return systems;
}
