import { TRACKS } from './story/beat';

/** The start page's first picture: a wall of pads that spells GROOVE. Pure geometry and timing; Hero.svelte draws it. */

const G = ['01110', '10001', '10000', '10111', '10001', '10001', '01110'];
const R = ['11110', '10001', '10001', '11110', '10100', '10010', '10001'];
const O = ['01110', '10001', '10001', '10001', '10001', '10001', '01110'];
const V = ['10001', '10001', '10001', '10001', '10001', '01010', '00100'];
const E = ['11111', '10000', '10000', '11110', '10000', '10000', '11111'];
/** six letters, one for each track of the story's beat */
const WORD = [G, R, O, O, V, E];

export interface Pad { x: number; y: number; /** the letter it belongs to, -1 for the wall */ letter: number; /** its row in the letter */ row: number; /** 0..1, its own */ seed: number }
export interface Wall { cell: number; cols: number; rows: number; /** px of the first pad */ left: number; top: number; /** the middle of the word, in pads */ cx: number; cy: number; pads: Pad[] }

/** Fills a `w` × `h` px screen with pads: the word in one line on a wide one, GRO over OVE on a tall one. */
export function wall(w: number, h: number): Wall {
  const lines = w < h ? 2 : 1;
  const per = WORD.length / lines;
  const wide = per * 6 - 1;
  const high = lines * 9 - 2;
  const cell = Math.max(6, Math.min(w / (wide + 3), h / (high + (lines === 2 ? 9 : 8))));
  // whole pads to the left of the word and above it, so that the wall reaches past every edge
  const wx = (w - wide * cell) / 2;
  const wy = Math.max(cell, h * 0.43 - (high * cell) / 2);
  const x0 = Math.ceil(wx / cell);
  const y0 = Math.ceil(wy / cell);
  const cols = Math.ceil((w - wx) / cell) + x0;
  const rows = Math.ceil((h - wy) / cell) + y0;
  const pads: Pad[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const line = Math.floor((y - y0) / 9);
      const row = (y - y0) - line * 9;
      const at = Math.floor((x - x0) / 6);
      const inside = line >= 0 && line < lines && at >= 0 && at < per;
      const letter = inside ? line * per + at : -1;
      const lit = inside && WORD[letter][row]?.[(x - x0) - at * 6] === '1';
      const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      pads.push({ x, y, letter: lit ? letter : -1, row, seed: s - Math.floor(s) });
    }
  }
  return { cell, cols, rows, left: wx - x0 * cell, top: wy - y0 * cell, cx: x0 + wide / 2, cy: y0 + high / 2, pads };
}

/** seconds of a sixteenth at 120 BPM */
export const STEP = 0.125;
/** How hard letter `i` is hit at `t` seconds, 1 at the hit and fading: every letter plays its own track. */
export function hit(i: number, t: number): number {
  const at = t / STEP;
  let best = 0;
  for (const h of TRACKS[i].hits) best = Math.max(best, Math.exp(-((((at - h) % 16) + 16) % 16) * 0.75));
  return best;
}
