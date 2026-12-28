import { mulberry32 } from '../../lab/generate';

/** Where the shapes of the Board stand. Pure: sizes in, rectangles out. */
export interface Rect { x: number; y: number; w: number; h: number }
export type ShapeId = 'rings' | 'relief' | 'knot' | 'tunnel' | 'globe' | 'wave';
/** The order they become large in. Any three neighbours hold one that is drawn from the notes. */
export const SHAPES: ShapeId[] = ['rings', 'relief', 'knot', 'tunnel', 'globe', 'wave'];

/** One way to share the room: how much the large shape takes, how many small ones stand by it, and on which side. */
export interface Plan { order: ShapeId[]; share: number; small: number; side: 'end' | 'start' | 'both'; /** how the small ones share their side */ split: number[] }
const USUAL: Plan = { order: SHAPES, share: 0.66, small: 2, side: 'end', split: [1, 1, 1] };
/** Every number is a layout of its own, and always the same one; 0 is the usual. */
export function planOf(seed: number): Plan {
  if (!seed) return USUAL;
  const rng = mulberry32(seed);
  const order = [...SHAPES];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return {
    order,
    share: 0.52 + rng() * 0.22,
    small: [0, 1, 2, 2, 3, 3][Math.floor(rng() * 6)],
    side: (['end', 'start', 'both'] as const)[Math.floor(rng() * 3)],
    split: [0, 1, 2].map(() => 0.65 + rng() * 0.7),
  };
}

/** The song keeps its place whatever is large: it is pressed, and a target must not walk away. */
export interface Places { song: Rect; foot: Rect; /** all the room above the song */ stage: Rect; big: ShapeId; shapes: Partial<Record<ShapeId, Rect>> }

/** the narrowest a small shape may be */
const LEAST = 90;

/** `skip`: a shape that is not wanted (reduced motion). */
export function layout(w: number, h: number, main: number, plan: Plan = USUAL, skip?: ShapeId): Places {
  const m = Math.round(Math.max(10, Math.min(w, h) * 0.025));
  // the controls lie over the foot
  const foot: Rect = { x: m, y: h - 56, w: w - 2 * m, h: 48 };
  const songH = Math.round(Math.min(240, Math.max(88, h * 0.22)));
  const song: Rect = { x: m, y: foot.y - songH, w: w - 2 * m, h: songH };
  const top: Rect = { x: m, y: m, w: w - 2 * m, h: Math.max(60, song.y - 2 * m) };
  const wide = w > h * 1.1;
  // worked out along the way the small ones stand beside the large one, and turned for a tall screen
  const [along, across] = wide ? [top.w, top.h] : [top.h, top.w];
  const rect = (a: number, b: number, la: number, lb: number): Rect =>
    wide ? { x: top.x + a, y: top.y + b, w: la, h: lb } : { x: top.x + b, y: top.y + a, w: lb, h: la };
  const small = Math.min(plan.small, Math.max(1, Math.floor((across + m) / (LEAST + m))) * (plan.side === 'both' ? 2 : 1));
  const free = along * (1 - plan.share) - m;
  const both = plan.side === 'both' && small > 1 && (free - m) / 2 >= LEAST;
  const count = both ? small : Math.min(small, Math.max(1, Math.floor((across + m) / (LEAST + m))));
  const side = both ? (free - m) / 2 : free;
  const stack = (at: number, n: number, from: number): Rect[] => {
    const split = plan.split.slice(from, from + n);
    const sum = split.reduce((s, x) => s + x, 0);
    const room = across - m * (n - 1);
    // nobody gets less than the least while there is enough for all
    const base = Math.min(LEAST, room / n);
    let b = 0;
    return split.map((x) => {
      const l = base + (room - base * n) * (x / sum);
      const r = rect(at, b, side, l);
      b += l + m;
      return r;
    });
  };
  const places: Rect[] = !count
    ? [top]
    : both
      ? [rect(side + m, 0, along - 2 * (side + m), across), ...stack(0, 1, 0), ...stack(along - side, count - 1, 1)]
      : plan.side === 'start'
        ? [rect(side + m, 0, along - side - m, across), ...stack(0, count, 0)]
        : [rect(0, 0, along - side - m, across), ...stack(along - side, count, 0)];
  const order = plan.order.filter((id) => id !== skip);
  const shapes: Places['shapes'] = {};
  places.forEach((r, k) => { shapes[order[(main + k) % order.length]] = r; });
  return { song, foot, stage: { x: 0, y: 0, w, h: song.y - m / 2 }, big: order[main % order.length], shapes };
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const between = (a: Rect, b: Rect, k: number): Rect => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k), h: mix(a.h, b.h, k) });
export const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** the narrowest part a finger still hits */
export const MIN_CELL = 44;
export interface Cell { i: number; x: number; w: number }

/** The sections side by side, as wide as they are long. When they do not all fit, the ones around `current` are shown. */
export function cells(bars: number[], width: number, current: number): Cell[] {
  const n = Math.min(bars.length, Math.max(1, Math.floor(width / MIN_CELL)));
  const from = Math.max(0, Math.min(bars.length - n, current - 1));
  const shown = bars.slice(from, from + n);
  const total = shown.reduce((s, b) => s + b, 0) || 1;
  const min = Math.min(MIN_CELL, width / Math.max(1, n));
  let x = 0;
  return shown.map((b, k) => {
    const w = min + (width - min * n) * (b / total);
    const cell = { i: from + k, x, w };
    x += w;
    return cell;
  });
}
/** where in the song's strip the cells begin: the name stands above them */
export const cellTop = (song: Rect) => song.y + song.h * 0.46;
