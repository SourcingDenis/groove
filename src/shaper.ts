/**
 * Shaper: seven things about a sound, each moved along a drawn curve that goes round in time with the beat. The curves, the
 * ready ones and their editing are here; the sound is in engine/shaperbox.ts. Pure, so it is tested.
 */
import type { Device } from './model';

/** in the order the sound goes through them; a setting of lane n ends in its number, from 1 */
export const LANES = [
  { id: 'time', label: 'Time', top: 'Now', bottom: 'Past', rest: 1 },
  { id: 'drive', label: 'Drive', top: 'Most', bottom: 'Clean', rest: 0 },
  { id: 'crush', label: 'Crush', top: 'Most', bottom: 'Clean', rest: 0 },
  { id: 'filter', label: 'Filter', top: 'Wide open', bottom: 'Shut', rest: 1 },
  { id: 'width', label: 'Width', top: 'Wide', bottom: 'Mono', rest: 0.5 },
  { id: 'pan', label: 'Pan', top: 'Right', bottom: 'Left', rest: 0.5 },
  { id: 'volume', label: 'Volume', top: 'Loud', bottom: 'Silent', rest: 1 },
] as const;
export type LaneId = (typeof LANES)[number]['id'];
export const laneNo = (id: LaneId) => LANES.findIndex((l) => l.id === id) + 1;

/** a curve is this many cells, and one more point where the next round begins */
export const CELLS = 64;
/** Between neighbours further apart than this the curve jumps on the edge of the cell and does not slide. */
export const jumpOf = (lane: LaneId) => (lane === 'time' ? 0.06 : 0.15);
/** steps of one round; all go into 64, so every curve stands at its start when four bars do */
export const LANE_LENGTHS = [1, 2, 4, 8, 16, 32, 64];
export const LENGTH_LABELS = ['1/16', '1/8', '1/4', '1/2', '1 bar', '2 bars', '4 bars'];

const lim = (v: number) => Math.min(1, Math.max(0, v));
const of = (f: (x: number) => number) => Array.from({ length: CELLS + 1 }, (_, i) => Math.round(lim(f(i / CELLS)) * 1000) / 1000);
/** `n` equal steps */
const stairs = (n: number, f: (i: number) => number) => of((x) => f(Math.min(n - 1, Math.floor(x * n))));
const within = (x: number, a: number, b: number) => lim((x - a) / (b - a));
const ease = (x: number) => x * x * (3 - 2 * x);

export interface Shape { id: string; label: string; curve: number[] }
export const SHAPES: Shape[] = [
  { id: 'pump', label: 'Pump', curve: of((x) => ease(within(x, 0.03, 0.72))) },
  { id: 'up', label: 'Ramp up', curve: of((x) => x) },
  { id: 'down', label: 'Ramp down', curve: of((x) => 1 - x) },
  { id: 'sine', label: 'Sine', curve: of((x) => 0.5 + 0.5 * Math.sin(2 * Math.PI * x)) },
  { id: 'tri', label: 'Triangle', curve: of((x) => 1 - Math.abs(2 * x - 1)) },
  { id: 'gate', label: 'Gate', curve: stairs(2, (i) => 1 - i) },
  { id: 'trance', label: 'Pattern', curve: stairs(16, (i) => ([1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1][i])) },
  { id: 'steps', label: 'Steps', curve: stairs(8, (i) => [1, 0.35, 0.7, 0.15, 0.85, 0.5, 0.25, 0.65][i]) },
];
/** What the curve of Time means: 1 is now, lower is longer ago; as steep down as the round is long, and the sound stands still. */
export const TIME_SHAPES: Shape[] = [
  { id: 'half', label: 'Half speed', curve: of((x) => 1 - x / 2) },
  { id: 'back', label: 'Backwards', curve: of((x) => (x < 0.5 ? 1 - 2 * x : 1)) },
  { id: 'stop', label: 'Tape stop', curve: of((x) => 1 - x * x * 0.5) },
  { id: 'spin', label: 'Stop at the end', curve: of((x) => 1 - 0.5 * (within(x, 0.75, 1) ** 2) * 0.25) },
  { id: 'st4', label: 'Stutter ×4', curve: stairs(4, (i) => 1 - i / 4) },
  { id: 'st8', label: 'Stutter ×8', curve: stairs(8, (i) => 1 - i / 8) },
  { id: 'scratch', label: 'Scratch', curve: of((x) => 1 - 0.25 * Math.sin(Math.PI * x) ** 2) },
  { id: 'live', label: 'As it is', curve: of(() => 1) },
];
export const shapesOf = (lane: LaneId) => (lane === 'time' ? TIME_SHAPES : SHAPES);
const FIRST: Record<LaneId, string> = { time: 'half', drive: 'down', crush: 'steps', filter: 'sine', width: 'sine', pan: 'sine', volume: 'pump' };
export const shapeOf = (lane: LaneId, id: string) => shapesOf(lane).find((s) => s.id === id)!.curve;

export type Curves = Partial<Record<LaneId, number[]>>;
/** The curve of a lane: the drawn one, or what it starts from. */
export const curveOf = (d: Pick<Device, 'curves'>, lane: LaneId): number[] => (d.curves as Curves | undefined)?.[lane] ?? shapeOf(lane, FIRST[lane]);
export const nameOfCurve = (lane: LaneId, curve: number[]): string | null => shapesOf(lane).find((s) => s.curve.every((v, i) => Math.abs(v - curve[i]) < 2e-3))?.label ?? null;

/** What a file or a link holds, made safe. */
export function cleanCurves(x: unknown): Curves | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const out: Curves = {};
  for (const { id } of LANES) {
    const c = (x as Record<string, unknown>)[id];
    if (Array.isArray(c) && c.length === CELLS + 1 && c.every((v) => Number.isFinite(v))) out[id] = c.map(lim);
  }
  return Object.keys(out).length ? out : undefined;
}

/** Whether the curve jumps at the end of cell `i`: the neighbours are far apart, or it is level on both sides, as a drawn step is. */
export function steps(curve: ArrayLike<number>, i: number, jump: number): boolean {
  const a = curve[i], b = curve[i + 1];
  return Math.abs(b - a) > jump || (a !== b && i > 0 && i < CELLS - 1 && curve[i - 1] === a && curve[i + 2] === b);
}

/** Where a curve stands at `x` of its round (0..1). The sound and the picture both ask this. */
export function valueAt(curve: ArrayLike<number>, x: number, jump: number): number {
  const at = Math.min(CELLS - 1e-9, Math.max(0, x * CELLS));
  const i = Math.floor(at);
  const a = curve[i], b = curve[i + 1];
  return steps(curve, i, jump) ? a : a + (b - a) * (at - i);
}

/** A finger went from `a` to `b` (0..1 both ways, y up). With `grid` whole steps are filled: 16 in a round. */
export function drawCurve(curve: number[], a: { x: number; y: number }, b: { x: number; y: number }, grid: boolean): number[] {
  const [l, r] = a.x <= b.x ? [a, b] : [b, a];
  const yAt = (x: number) => lim(r.x > l.x ? l.y + (r.y - l.y) * lim((x - l.x) / (r.x - l.x)) : b.y);
  const n = grid ? 16 : CELLS, size = CELLS / n;
  const cell = (x: number) => (grid ? Math.min(n - 1, Math.floor(x * n)) : Math.round(x * n));
  const from = cell(l.x), to = cell(r.x);
  return curve.map((v, i) => {
    const c = grid ? Math.min(n - 1, Math.floor(i / size)) : i;
    return c < from || c > to ? v : Math.round(yAt((c + (grid ? 0.5 : 0)) / n) * 1000) / 1000;
  });
}
export const flip = (c: number[]) => c.map((v) => Math.round((1 - v) * 1000) / 1000);
/** The cells in the opposite order, each keeping its level, so that steps stay on the grid. */
export const mirror = (c: number[]) => {
  const back = c.slice(0, CELLS).reverse();
  return [...back, back[CELLS - 1]];
};
/** Twice in a round. */
export const twice = (c: number[]) => c.map((_, i) => (i === CELLS ? c[CELLS] : c[(i * 2) % CELLS]));

/** Longest the Time curve can look back, seconds. */
export const TIME_REACH = 8;
export const timeTail = (d: Device, bpm: number) => (d.params.on1 >= 0.5 ? Math.min(TIME_REACH, (LANE_LENGTHS[Math.round(d.params.len1)] * 15) / bpm) : 0);

interface Use { shape: string; len: number; amt?: number }
/** Whole settings: the lanes they name are on, all others off. */
export const SHAPER_PRESETS: { id: string; label: string; lanes: Partial<Record<LaneId, Use>>; set?: Record<string, number> }[] = [
  { id: 'pump', label: 'Pump', lanes: { volume: { shape: 'pump', len: 2 } } },
  { id: 'gate', label: 'Trance gate', lanes: { volume: { shape: 'trance', len: 4, amt: 0.95 }, pan: { shape: 'steps', len: 4, amt: 0.4 } } },
  { id: 'wobble', label: 'Wobble', lanes: { filter: { shape: 'sine', len: 2 }, drive: { shape: 'sine', len: 2, amt: 0.4 } }, set: { res: 0.45 } },
  { id: 'half', label: 'Half-time', lanes: { time: { shape: 'half', len: 4 } } },
  { id: 'stop', label: 'Tape stop', lanes: { time: { shape: 'spin', len: 5 } } },
  { id: 'stutter', label: 'Stutter', lanes: { time: { shape: 'st4', len: 3 }, filter: { shape: 'up', len: 3, amt: 0.6 } } },
  { id: 'drift', label: 'Wide drift', lanes: { width: { shape: 'sine', len: 5 }, pan: { shape: 'tri', len: 6, amt: 0.35 } }, set: { keep: 150 } },
  { id: 'ruin', label: 'Broken machine', lanes: { crush: { shape: 'steps', len: 4, amt: 0.8 }, drive: { shape: 'down', len: 2, amt: 0.5 } }, set: { mix: 0.7 } },
];
/** The settings and curves of a ready one. */
export function presetOf(p: (typeof SHAPER_PRESETS)[number]): { params: Record<string, number>; curves: Curves } {
  const params: Record<string, number> = { cut: 0, res: 0.2, keep: 20, mix: 1, ...p.set };
  const curves: Curves = {};
  LANES.forEach(({ id }, i) => {
    const use = p.lanes[id];
    params[`on${i + 1}`] = use ? 1 : 0;
    if (!use) return;
    params[`len${i + 1}`] = use.len;
    params[`amt${i + 1}`] = use.amt ?? 1;
    curves[id] = [...shapeOf(id, use.shape)];
  });
  return { params, curves };
}
