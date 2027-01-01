import { DEVICE_DEFS, groupOf, type ParamDef } from './devices';
import { type Envelope, MACROS, type Pattern, type Track } from './model';

export interface AutoParam {
  id: string;
  label: string;
  group: string;
  min: number;
  max: number;
  step: number;
  log?: boolean;
  unit?: ParamDef['unit'];
  options?: string[];
}

const MIXER: AutoParam[] = [
  { id: 'vol', label: 'Volume', group: 'Mixer', min: -60, max: 6, step: 0.5, unit: 'dB' },
  { id: 'pan', label: 'Panning', group: 'Mixer', min: -1, max: 1, step: 0.01 },
  { id: 'sendA', label: 'Delay send', group: 'Mixer', min: 0, max: 1, step: 0.01, unit: '%' },
  { id: 'sendB', label: 'Reverb send', group: 'Mixer', min: 0, max: 1, step: 0.01, unit: '%' },
];

/** Every parameter a curve can drive on this track: mixer, instrument macros, then each device. */
export function paramList(track: Track): AutoParam[] {
  const out: AutoParam[] = [...MIXER];
  for (const m of MACROS[track.kind]) {
    out.push({ id: m.key, label: m.label, group: 'Instrument', min: m.min, max: m.max, step: m.step });
  }
  for (const d of track.devices) {
    const def = DEVICE_DEFS.find((x) => x.kind === d.kind)!;
    for (const p of def.params) {
      if (p.track) continue;
      out.push({ id: `d:${d.id}.${p.key}`, label: p.label, group: groupOf(def, p), min: p.min, max: p.max, step: p.step, log: p.log, unit: p.unit, options: p.options });
    }
  }
  return out;
}

export const findParam = (track: Track, id: string) => paramList(track).find((p) => p.id === id);

/** 0..1 position of a value inside the parameter's range (logarithmic for frequencies). */
export function norm(p: AutoParam, v: number): number {
  const x = p.log ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min);
  return Math.min(1, Math.max(0, x));
}

/** The value at 0..1, snapped to the parameter's step. */
export function denorm(p: AutoParam, x: number): number {
  const c = Math.min(1, Math.max(0, x));
  const raw = p.log ? p.min * Math.pow(p.max / p.min, c) : p.min + c * (p.max - p.min);
  const snapped = Math.round((raw - p.min) / p.step) * p.step + p.min;
  return Math.min(p.max, Math.max(p.min, Math.round(snapped * 1e6) / 1e6));
}

/** Curve points sit on half steps. */
export const snapT = (t: number, len: number) => Math.min(len, Math.max(0, Math.round(t * 2) / 2));

/** Straight lines between points; the first and last value hold outside them. Null when there are none. */
export function valueAt(points: { t: number; v: number }[], t: number): number | null {
  if (!points.length) return null;
  if (t <= points[0].t) return points[0].v;
  const last = points[points.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 1; i < points.length; i++) {
    const b = points[i];
    if (t <= b.t) {
      const a = points[i - 1];
      return b.t === a.t ? b.v : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
    }
  }
  return last.v;
}

/** Puts a point at t (replacing one already there); keeps the points sorted. Returns a new array. */
export function setPoint(points: Envelope['points'], t: number, v: number): Envelope['points'] {
  const out = points.filter((p) => p.t !== t);
  out.push({ t, v });
  return out.sort((a, b) => a.t - b.t);
}

/** Moves point `index` to (t, v); whatever sat at the new t is replaced. */
export function movePoint(points: Envelope['points'], index: number, t: number, v: number): Envelope['points'] {
  if (index < 0 || index >= points.length) return points;
  const rest = points.filter((_, i) => i !== index);
  return setPoint(rest, t, v);
}

export function removePoint(points: Envelope['points'], index: number): Envelope['points'] {
  return points.filter((_, i) => i !== index);
}

/** Index of the point nearest to t within `reach` steps, or -1. */
export function nearestPoint(points: Envelope['points'], t: number, reach: number): number {
  let best = -1;
  let bestD = reach;
  points.forEach((p, i) => {
    const d = Math.abs(p.t - t);
    if (d <= bestD) { best = i; bestD = d; }
  });
  return best;
}

export const envelopesOf = (pattern: Pattern | undefined, track: number) => (pattern?.auto ?? []).filter((e) => e.track === track && e.points.length > 0);

export interface ActiveValue {
  param: string;
  /** value at this step */
  v0: number;
  /** value one step later: the ramp target; the clip's start when this is its last step */
  v1: number;
}

/**
 * What each of the track's curves says at clip step `pos` (0-based inside the clip) and at the step after it. `then`: where a
 * parameter stands there when the song goes on with something else; undefined: with nothing, and the curve comes to its end.
 */
export function activeValues(pattern: Pattern | undefined, track: number, pos: number, len: number, then?: (param: string) => number | undefined): ActiveValue[] {
  const out: ActiveValue[] = [];
  for (const e of envelopesOf(pattern, track)) {
    const v0 = valueAt(e.points, pos);
    const next = pos + 1 >= len ? 0 : pos + 1;
    const v1 = then ? (then(e.param) ?? valueAt(e.points, pos + 1)) : valueAt(e.points, next);
    if (v0 !== null && v1 !== null) out.push({ param: e.param, v0, v1 });
  }
  return out;
}

/** The value the track holds for this parameter when no curve drives it. */
export function storedValue(track: Track, param: string): number | undefined {
  if (param === 'vol' || param === 'pan' || param === 'sendA' || param === 'sendB') return track[param];
  if (param === 'tone' || param === 'decay' || param === 'tune') return track.params[param];
  if (param.startsWith('d:')) {
    const dot = param.indexOf('.');
    const d = track.devices.find((x) => x.id === param.slice(2, dot));
    return d?.params[param.slice(dot + 1)];
  }
  return undefined;
}

/** Same project, same track values, with each curve's value laid over the stored one (what the ear gets at that step). */
export function withAutomation(track: Track, values: { param: string; v: number }[]): Track {
  if (!values.length) return track;
  const t: Track = { ...track, params: { ...track.params }, devices: track.devices.map((d) => ({ ...d, params: { ...d.params } })) };
  for (const { param, v } of values) {
    if (param === 'vol' || param === 'pan' || param === 'sendA' || param === 'sendB') t[param] = v;
    else if (param === 'tone' || param === 'decay' || param === 'tune') t.params[param] = v;
    else if (param.startsWith('d:')) {
      const dot = param.indexOf('.');
      const d = t.devices.find((x) => x.id === param.slice(2, dot));
      if (d) d.params[param.slice(dot + 1)] = v;
    }
  }
  return t;
}
