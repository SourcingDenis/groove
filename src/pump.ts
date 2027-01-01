/**
 * The sidechain as a shape: after every kick, or on every beat even with no kick at all, the volume of a track runs along a
 * drawn curve. How deep it goes is the track's own amount (`Track.duck`), and a track may have a curve of its own (`Track.pump`). A project without a shape has the plain duck: down
 * at once and back in a straight line over `duckRelease`. Pure, so it is tested.
 */
export interface Pump {
  /** the volume at evenly spaced moments, 0..1 */
  shape: number[];
  /** how long the curve lasts, in 16ths */
  len: number;
  /** what starts it */
  by: 'kick' | 'beat';
}

export const PUMP_POINTS = 33;
export const PUMP_LENGTHS = [{ len: 2, label: '1/8' }, { len: 4, label: '1/4' }, { len: 8, label: '1/2' }, { len: 16, label: '1 bar' }];

const of = (f: (x: number) => number) => Array.from({ length: PUMP_POINTS }, (_, i) => Math.round(Math.min(1, Math.max(0, f(i / (PUMP_POINTS - 1)))) * 1000) / 1000);
const ease = (x: number) => x * x * (3 - 2 * x);
const within = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

export const PUMP_SHAPES: { id: string; label: string; hint: string; shape: number[] }[] = [
  { id: 'pump', label: 'Pump', hint: 'House: down on the kick, back up on the off-beat', shape: of((x) => ease(within(x, 0.04, 0.72))) },
  { id: 'soft', label: 'Soft', hint: 'Comes back slowly over the whole beat', shape: of((x) => ease(within(x, 0, 1)) ** 0.8) },
  { id: 'tight', label: 'Tight', hint: 'Only clears the hit of the kick', shape: of((x) => ease(within(x, 0.03, 0.28))) },
  { id: 'late', label: 'Late', hint: 'Stays down, then jumps back on the off-beat', shape: of((x) => ease(within(x, 0.38, 0.62))) },
  { id: 'gate', label: 'Gate', hint: 'Shut for a half, open for a half', shape: of((x) => within(x, 0.47, 0.53)) },
  { id: 'double', label: 'Double', hint: 'Two breaths in one beat', shape: of((x) => ease(within((x * 2) % 1.0001, 0.06, 0.75))) },
  { id: 'swell', label: 'Swell', hint: 'Fades in like a tape played backwards', shape: of((x) => x ** 2.6) },
];
export const DEFAULT_PUMP: Pump = { shape: [...PUMP_SHAPES[0].shape], len: 4, by: 'kick' };

/** which ready curve this is, if any */
export const shapeId = (p: Pump | undefined): string | null =>
  PUMP_SHAPES.find((s) => p && s.shape.every((v, i) => Math.abs(v - p.shape[i]) < 1e-3))?.id ?? null;

/** What a file or a link holds, made safe; undefined: the plain duck. */
export function cleanPump(x: unknown): Pump | undefined {
  const p = x as Partial<Pump> | null | undefined;
  if (!p || !Array.isArray(p.shape) || p.shape.length !== PUMP_POINTS || !p.shape.every((v) => Number.isFinite(v))) return undefined;
  return {
    shape: p.shape.map((v) => Math.min(1, Math.max(0, v))),
    len: PUMP_LENGTHS.some((l) => l.len === p.len) ? p.len! : 4,
    by: p.by === 'beat' ? 'beat' : 'kick',
  };
}

/** A finger went from `a` to `b` (0..1 both ways, y up): the curve follows it and stays as it was elsewhere. */
export function drawPump(shape: number[], a: { x: number; y: number }, b: { x: number; y: number }): number[] {
  const n = shape.length - 1;
  const [l, r] = a.x <= b.x ? [a, b] : [b, a];
  const from = Math.round(l.x * n), to = Math.round(r.x * n);
  return shape.map((v, i) => {
    if (i < from || i > to) return v;
    const t = r.x > l.x ? Math.min(1, Math.max(0, (i / n - l.x) / (r.x - l.x))) : 1;
    return Math.min(1, Math.max(0, l.y + (r.y - l.y) * t));
  });
}

/** The plain duck as a curve over a beat: what a track's own curve starts from when the project has none. */
export const plainPump = (release: number, stepSeconds: number): Pump =>
  ({ shape: of((x) => (x * 4 * stepSeconds) / Math.max(0.01, release)), len: 4, by: 'kick' });

/** The curve a track goes along: its own, or the project's; undefined: the plain duck. */
export const pumpOf = (p: { pump?: Pump; tracks: { pump?: Pump }[] }, track: number): Pump | undefined => p.tracks[track]?.pump ?? p.pump;

/** no volume jumps in less than this: it would click */
export const PUMP_EDGE = 0.004;

/**
 * Where the gain goes after a trigger at `time`: straight lines between these points. After a kick it ends fully open, so
 * nothing stays down when no other kick comes; on every beat it ends where the next one begins. Points on one line are left out.
 */
export function pumpPoints(time: number, amount: number, p: Pump, stepSeconds: number): { time: number; gain: number }[] {
  const a = Math.min(1, Math.max(0, amount));
  const total = Math.max(0.03, p.len * stepSeconds);
  const n = p.shape.length - 1;
  const gain = (v: number) => 1 - a * (1 - v);
  const all = p.shape.map((v, i) => ({ time: time + Math.max(PUMP_EDGE, (i / n) * total), gain: gain(v) }));
  const out = all.filter((q, i) => {
    if (!i || i === n) return true;
    return Math.abs(q.gain - (all[i - 1].gain + all[i + 1].gain) / 2) > 1e-5;
  });
  if (p.by === 'kick' && out[out.length - 1].gain < 1) out.push({ time: time + total + PUMP_EDGE, gain: 1 });
  return out;
}
