/**
 * The first screen's picture: the word GROOVE in pads that fly apart into the sequencer's grid, over a dim wall of pads.
 * Pure geometry and timing; Hero.svelte draws it.
 */

const G = ['01110', '10001', '10000', '10111', '10001', '10001', '01110'];
const R = ['11110', '10001', '10001', '11110', '10100', '10010', '10001'];
const O = ['01110', '10001', '10001', '10001', '10001', '10001', '01110'];
const V = ['10001', '10001', '10001', '10001', '10001', '01010', '00100'];
const E = ['11111', '10000', '10000', '11110', '10000', '10000', '11111'];
const WORD = [G, R, O, O, V, E];
const COLS = WORD.length * 6 - 1;
const ROWS = 7;

export interface Box { x: number; y: number; w: number; h: number }
export interface Pad extends Box { letter: number }

/** The word in one line in the middle of `box`, its pads from left to right. */
export function word(box: Box): Pad[] {
  const cell = Math.min(box.w / COLS, box.h / ROWS);
  const left = box.x + (box.w - COLS * cell) / 2;
  const top = box.y + (box.h - ROWS * cell) / 2;
  const s = cell * 0.84;
  const pads: Pad[] = [];
  WORD.forEach((rows, letter) => rows.forEach((row, y) => [...row].forEach((on, x) => {
    if (on === '1') pads.push({ letter, x: left + (letter * 6 + x) * cell + (cell - s) / 2, y: top + y * cell + (cell - s) / 2, w: s, h: s });
  })));
  return pads.sort((a, b) => a.x - b.x || a.y - b.y);
}

/** Which of `cells` (column by column) pad `i` of `n` flies to: there are more pads than cells, so none stays empty. */
export const cellOf = (i: number, n: number, cells: number) => Math.floor((i * cells) / n);

/** seconds: the word is laid, stays to be read, and flies */
export const FLY = 1.1;
export const FLIGHT = 0.5;
const SPREAD = 0.25;
export const INTRO = FLY + FLIGHT + SPREAD;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** How much of pad `i` of `n` has been laid at `t`. */
export const laid = (i: number, n: number, t: number) => 1 - (1 - clamp((t - (i / n) * 0.35) / 0.25)) ** 3;
/** How far it has flown. */
export function flown(i: number, n: number, t: number): number {
  const k = clamp((t - FLY - (i / n) * SPREAD) / FLIGHT);
  return k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
}
export const mix = (a: Box, b: Box, k: number): Box => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k });

/** The wall behind: the size of its pads and how many cover the screen, the middle one in the middle. */
export function wall(w: number, h: number): { cell: number; cols: number; rows: number; left: number; top: number } {
  const cell = Math.min(44, Math.max(24, w / 30));
  const cols = Math.ceil(w / cell / 2) * 2 + 1;
  const rows = Math.ceil(h / cell / 2) * 2 + 1;
  return { cell, cols, rows, left: (w - cols * cell) / 2, top: (h - rows * cell) / 2 };
}

/** seconds the dot of the demonstration rests on a place, and takes to the next */
export const REST = 0.9;
export const GLIDE = 1.8;
/** Where that dot is `t` seconds in: from place to place in their order, and round again. */
export function tour(places: { x: number; y: number }[], t: number): [number, number] {
  const leg = Math.floor(t / (REST + GLIDE));
  const a = places[leg % places.length], b = places[(leg + 1) % places.length];
  const k = clamp((t - leg * (REST + GLIDE) - REST) / GLIDE);
  const e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
  return [a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e];
}
