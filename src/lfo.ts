import { type Lfo, type LfoShape, MACROS, MAX_LFOS, type Track } from './model';

/**
 * Movement in time with the beat. An LFO is a pure function of the song's step, not an oscillator that runs free:
 * it starts with the bar, follows a change of tempo, and an export moves exactly as it was heard.
 */
export const LFO_SHAPES: { id: LfoShape; label: string }[] = [
  { id: 'sine', label: 'Sine' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'saw', label: 'Saw' },
  { id: 'square', label: 'Square' },
  { id: 'random', label: 'Random' },
];
/** Steps one cycle takes, slowest first, and how it is written. */
export const LFO_RATES: { steps: number; bars?: number; label: string }[] = [
  { steps: 128, bars: 8, label: '8' }, { steps: 64, bars: 4, label: '4' }, { steps: 32, bars: 2, label: '2' }, { steps: 16, bars: 1, label: '1' },
  { steps: 8, label: '1/2' }, { steps: 4, label: '1/4' }, { steps: 2, label: '1/8' }, { steps: 1, label: '1/16' },
];

/** What full depth means: cents each way for a filter, the whole way to either side for the pan, down to silence for the volume. */
const SWEEP_CENTS = 3600;
export const reachOf = (target: string) => (target === 'pan' || target === 'vol' ? 1 : SWEEP_CENTS);

/** What can be moved on this track: the sound's brightness, the strip, and the cutoff of every Filter in the chain. */
export function lfoTargets(track: Track): { id: string; label: string; group?: string }[] {
  return [
    ...(MACROS[track.kind].some((m) => m.key === 'tone') ? [{ id: 'tone', label: 'Brightness' }] : []),
    { id: 'vol', label: 'Volume' },
    { id: 'pan', label: 'Panning' },
    ...track.devices.filter((d) => d.kind === 'filter').map((d) => ({ id: `d:${d.id}.cutoff`, label: 'Cutoff', group: 'Filter' })),
  ];
}

export const canAddLfo = (track: Track) => (track.lfos?.length ?? 0) < MAX_LFOS;

/** A new LFO takes the first target that nothing moves yet. */
export function defaultLfo(track: Track, id: string): Lfo {
  const taken = new Set(track.lfos?.map((l) => l.target));
  const list = lfoTargets(track);
  return { id, on: true, target: (list.find((t) => !taken.has(t.id)) ?? list[0]).id, shape: 'sine', rate: 32, depth: 0.4 };
}

/** What a saved or shared project may hold; null when it makes no sense on this track. */
export function cleanLfo(track: Track, l: Partial<Lfo> | null | undefined): Lfo | null {
  if (!l || typeof l.id !== 'string' || !lfoTargets(track).some((t) => t.id === l.target)) return null;
  if (!LFO_SHAPES.some((s) => s.id === l.shape) || !LFO_RATES.some((r) => r.steps === l.rate) || !Number.isFinite(l.depth)) return null;
  return { id: l.id, on: l.on !== false, target: l.target!, shape: l.shape!, rate: l.rate!, depth: Math.min(1, Math.max(0, l.depth!)) };
}

/** -1..1, always the same for the same cycle of the same LFO. */
function dice(id: string, cycle: number): number {
  let h = 2166136261;
  for (const c of `${id}:${cycle}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483647.5 - 1;
}

/** The wave at `phase` (0..1) of a cycle, -1..1. Sine and triangle set out from the middle, so a song starts on its own sound. */
export function wave(shape: LfoShape, phase: number, id = '', cycle = 0): number {
  switch (shape) {
    case 'sine': return Math.sin(2 * Math.PI * phase);
    case 'triangle': return 1 - 4 * Math.abs(((phase + 0.25) % 1) - 0.5);
    case 'saw': return 1 - 2 * phase;
    case 'square': return phase < 0.5 ? 1 : -1;
    case 'random': return dice(id, cycle);
  }
}

/** The volume only goes down from where the fader is; everything else moves both ways. 0 is always "not moved". */
const placed = (l: Lfo, v: number) => (l.target === 'vol' ? (v - 1) / 2 : v);

export interface LfoPoint { at: number; v: number }

/**
 * The straight lines that draw the LFO over `steps` steps from step `from`: each point is reached `at` steps after
 * `from`. `prev` is the value it stands at now. A jump takes `edge` steps, so that it does not click.
 */
export function lfoPoints(l: Lfo, from: number, steps: number, prev: number, edge: number): LfoPoint[] {
  const seg = Math.min(steps, l.rate / (l.shape === 'sine' ? (l.rate < 2 ? 8 : 16) : l.shape === 'triangle' ? 4 : 2));
  const out: LfoPoint[] = [];
  let last = prev;
  for (let t = 0; t < steps - 1e-9; t += seg) {
    const cycle = Math.floor((from + t) / l.rate + 1e-9);
    const a = Math.max(0, (from + t) / l.rate - cycle);
    // just before the end of the segment: a saw has not jumped back yet
    const v0 = placed(l, wave(l.shape, a, l.id, cycle));
    const v1 = placed(l, wave(l.shape, Math.min(1 - 1e-9, a + seg / l.rate - 1e-9), l.id, cycle));
    if (Math.abs(v0 - last) > 1e-6) out.push({ at: t + Math.min(edge, seg / 2), v: v0 });
    out.push({ at: t + seg, v: v1 });
    last = v1;
  }
  return out;
}
