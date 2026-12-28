import { mulberry32 } from '../../lab/generate';
import { between, ease, type Rect } from './layout';

/**
 * The camera over the shapes: what part of the stage fills it. Pure: the same bar gives the same picture.
 * After a change everything is seen for a while, then it goes in to something, and it is back before the next change.
 */
export interface Moment {
  /** bars since the shapes changed places, and into the part and to its end (Infinity when the part is no measure) */
  since: number;
  into: number;
  left: number;
}
/** bars everything is seen for, and the bars the way in and the way back take */
const WIDE = 2;
const IN = 1.5;
const OUT = 1;

/** The smallest piece of the stage with the stage's own proportions that holds `r`, kept inside it. */
export function cover(stage: Rect, r: Rect): Rect {
  const k = Math.min(1, Math.max(r.w / stage.w, r.h / stage.h));
  const w = stage.w * k, h = stage.h * k;
  const inside = (v: number, lo: number, size: number, room: number) => Math.min(lo + room - size, Math.max(lo, v));
  return { x: inside(r.x + r.w / 2 - w / 2, stage.x, w, stage.w), y: inside(r.y + r.h / 2 - h / 2, stage.y, h, stage.h), w, h };
}
/** `k` of the size, its middle at (u, v) of the rectangle */
const piece = (r: Rect, k: number, u = 0.5, v = 0.5): Rect => ({ x: r.x + r.w * u - (r.w * k) / 2, y: r.y + r.h * v - (r.h * k) / 2, w: r.w * k, h: r.h * k });

/** Turn number `turn`: where to look. `t` 0..1 goes on slowly while it looks. */
export function aim(turn: number, seed: number, stage: Rect, big: Rect, small: Rect[], t: number): Rect {
  const rng = mulberry32(seed * 31 + turn * 7919 + 1);
  const kind = Math.floor(rng() * (small.length ? 4 : 3));
  const side = rng() < 0.5 ? -1 : 1;
  if (kind === 0) return cover(stage, piece(big, 0.62 - 0.14 * t));
  if (kind === 1) return cover(stage, piece(big, 0.5 - 0.06 * t, 0.5 + side * 0.24, rng() < 0.5 ? 0.3 : 0.7));
  if (kind === 2) return cover(stage, piece(big, 0.5, 0.5 + side * (0.25 - 0.5 * t), 0.5));
  return cover(stage, piece(small[Math.floor(rng() * small.length)], 1.06 - 0.12 * t));
}

/** How far in the camera is, 0..1: never in the way of a change. */
export function near({ since, into, left }: Moment, turn: number): number {
  const rise = ease((Math.min(since, into) - WIDE) / IN);
  return Math.min(rise, ease(Math.min(turn - since, left) / OUT));
}
/** `turn`: bars between two changes; `n`: the number of this one. */
export function look(at: Moment, turn: number, n: number, seed: number, stage: Rect, big: Rect, small: Rect[]): Rect {
  const k = near(at, turn);
  if (k <= 0) return stage;
  const t = Math.min(1, Math.max(0, (at.since - WIDE) / (turn - WIDE)));
  return between(stage, aim(n, seed, stage, big, small, t), k);
}
