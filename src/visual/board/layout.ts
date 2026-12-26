/** Where the shapes of the Board stand. Pure: sizes in, rectangles out. */
export interface Rect { x: number; y: number; w: number; h: number }
export type ShapeId = 'rings' | 'wave' | 'relief';
export const SHAPES: ShapeId[] = ['rings', 'wave', 'relief'];
/** The song keeps its place whatever is large: it is pressed, and a target must not walk away. */
export type Places = Record<ShapeId | 'song' | 'foot', Rect>;

export function layout(w: number, h: number, main: number): Places {
  const m = Math.round(Math.max(10, Math.min(w, h) * 0.025));
  // the controls lie over the foot
  const foot: Rect = { x: m, y: h - 56, w: w - 2 * m, h: 48 };
  const songH = Math.round(Math.min(240, Math.max(88, h * 0.22)));
  const song: Rect = { x: m, y: foot.y - songH, w: w - 2 * m, h: songH };
  const top: Rect = { x: m, y: m, w: w - 2 * m, h: Math.max(60, song.y - 2 * m) };
  const wide = w > h * 1.1;
  const big = wide
    ? { ...top, w: Math.round(top.w * 0.66) }
    : { ...top, h: Math.round((top.h - m) * 0.66) };
  const rest: Rect[] = wide
    ? [0, 1].map((i) => ({ x: big.x + big.w + m, y: top.y + i * ((top.h + m) / 2), w: top.w - big.w - m, h: (top.h - m) / 2 }))
    : [0, 1].map((i) => ({ x: top.x + i * ((top.w + m) / 2), y: big.y + big.h + m, w: (top.w - m) / 2, h: top.h - big.h - m }));
  const out = { song, foot } as Places;
  SHAPES.forEach((id, i) => {
    const k = (i - main + SHAPES.length) % SHAPES.length;
    out[id] = k === 0 ? big : rest[k - 1];
  });
  return out;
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
