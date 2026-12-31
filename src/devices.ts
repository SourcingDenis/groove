import { EQ_LABELS, EQ_START, EQ_TYPES, FLAT_Q, THR_START } from './eq';
import { tl } from './i18n.svelte';
import { LANES, LENGTH_LABELS, timeTail } from './shaper';
import { SPACE_START } from './space';
import { type Device, type DeviceKind, MAX_DEVICES } from './model';

export interface ParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  /** what a project saved without this setting gets: it must sound as it did before the setting existed */
  def: number;
  /** what a newly added device starts with, when that is not `def` */
  fresh?: number;
  unit?: 'dB' | 'Hz' | '%' | 's' | 'x' | 'ms';
  /** the slider moves logarithmically (frequencies) */
  log?: boolean;
  /** a stepped choice instead of a number: value is the index */
  options?: string[];
  /** a track, counted from 1; 0: its own. No curve can drive it */
  track?: boolean;
  /** one of several alike bands (EQ Eight), counted from 1: lists group its settings under this number */
  band?: number;
}

export interface DeviceDef {
  kind: DeviceKind;
  name: string;
  /** the names of its bands, when they are not just numbered */
  bands?: string[];
  params: ParamDef[];
}

const MIX: ParamDef = { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, def: 0.35, unit: '%' };

export const FILTER_TYPES = ['lowpass', 'highpass', 'bandpass'] as const;
export const DELAY_TIMES = ['16n', '8n', '8n.', '4n', '4n.', '2n'] as const;

export const DEVICE_DEFS: DeviceDef[] = [
  { kind: 'shaper', name: 'Shaper', bands: LANES.map((l) => l.label), params: [
    ...LANES.flatMap((l, i): ParamDef[] => {
      const band = i + 1;
      return [
        { band, key: `on${band}`, label: 'Curve', min: 0, max: 1, step: 1, def: l.id === 'volume' ? 1 : 0, options: ['Off', 'On'] },
        { band, key: `len${band}`, label: 'Length', min: 0, max: LENGTH_LABELS.length - 1, step: 1, def: l.id === 'time' || l.id === 'pan' ? 4 : 2, options: LENGTH_LABELS },
        { band, key: `amt${band}`, label: 'Amount', min: 0, max: 1, step: 0.01, def: 1, unit: '%' },
      ];
    }),
    { key: 'cut', label: 'Filter', min: 0, max: 1, step: 1, def: 0, options: ['Closes from above', 'Closes from below'] },
    { key: 'res', label: 'Resonance', min: 0, max: 1, step: 0.01, def: 0.2, unit: '%' },
    { key: 'keep', label: 'Keep lows', min: 20, max: 500, step: 1, def: 20, unit: 'Hz', log: true },
    { ...MIX, def: 1 },
  ] },
  { kind: 'eq8', name: 'EQ Eight', params: [
    ...EQ_START.flatMap((b, i): ParamDef[] => {
      const band = i + 1;
      return [
        { band, key: `on${band}`, label: 'Band', min: 0, max: 1, step: 1, def: b.on ? 1 : 0, options: ['Off', 'On'] },
        { band, key: `type${band}`, label: 'Shape', min: 0, max: EQ_TYPES.length - 1, step: 1, def: EQ_TYPES.indexOf(b.type), options: EQ_LABELS },
        { band, key: `freq${band}`, label: 'Frequency', min: 20, max: 20000, step: 1, def: b.freq, unit: 'Hz', log: true },
        { band, key: `gain${band}`, label: 'Gain', min: -15, max: 15, step: 0.1, def: 0, unit: 'dB' },
        { band, key: `q${band}`, label: 'Resonance', min: 0.1, max: 18, step: 0.01, def: FLAT_Q, unit: 'x', log: true },
        { band, key: `dyn${band}`, label: 'Moves by', min: -15, max: 15, step: 0.1, def: 0, unit: 'dB' },
        { band, key: `by${band}`, label: 'Reacts to', min: 0, max: 1, step: 1, def: 0, options: ['Its loudness', 'The kick'] },
        { band, key: `thr${band}`, label: 'Threshold', min: -60, max: 0, step: 0.5, def: THR_START, unit: 'dB' },
      ];
    }),
    { key: 'out', label: 'Level', min: -12, max: 12, step: 0.1, def: 0, unit: 'dB' },
  ] },
  { kind: 'eq', name: 'EQ Three', params: [
    { key: 'low', label: 'Low', min: -12, max: 12, step: 0.5, def: 0, unit: 'dB' },
    { key: 'mid', label: 'Mid', min: -12, max: 12, step: 0.5, def: 0, unit: 'dB' },
    { key: 'high', label: 'High', min: -12, max: 12, step: 0.5, def: 0, unit: 'dB' },
    { key: 'lowFreq', label: 'Low cut-over', min: 80, max: 800, step: 1, def: 400, unit: 'Hz', log: true },
    { key: 'highFreq', label: 'High cut-over', min: 1000, max: 6000, step: 1, def: 2500, unit: 'Hz', log: true },
  ] },
  { kind: 'comp', name: 'Compressor', params: [
    { key: 'type', label: 'Character', min: 0, max: 1, step: 1, def: 0, fresh: 1, options: ['Classic', 'Clean'] },
    { key: 'threshold', label: 'Threshold', min: -60, max: 0, step: 1, def: -20, unit: 'dB' },
    { key: 'ratio', label: 'Ratio', min: 1, max: 20, step: 0.5, def: 4, unit: 'x' },
    { key: 'attack', label: 'Attack', min: 1, max: 200, step: 1, def: 10, unit: 'ms' },
    { key: 'release', label: 'Release', min: 10, max: 1000, step: 10, def: 200, unit: 'ms' },
    { key: 'knee', label: 'Knee', min: 0, max: 24, step: 1, def: 6, unit: 'dB' },
    { key: 'key', label: 'Listens to', min: 0, max: 64, step: 1, def: 0, track: true },
    { key: 'keycut', label: 'Ignore lows', min: 20, max: 500, step: 1, def: 20, unit: 'Hz', log: true },
    { key: 'makeup', label: 'Make-up', min: 0, max: 24, step: 0.5, def: 0, unit: 'dB' },
    { ...MIX, def: 1 },
  ] },
  { kind: 'filter', name: 'Filter', params: [
    { key: 'type', label: 'Type', min: 0, max: 2, step: 1, def: 0, options: ['LP', 'HP', 'BP'] },
    { key: 'cutoff', label: 'Cutoff', min: 40, max: 18000, step: 1, def: 2000, unit: 'Hz', log: true },
    { key: 'q', label: 'Resonance', min: 0.5, max: 12, step: 0.1, def: 1, unit: 'x' },
  ] },
  { kind: 'sat', name: 'Saturator', params: [
    // Classic is the curve it had before there was a choice; the others keep the loudness as they are driven
    { key: 'type', label: 'Character', min: 0, max: 3, step: 1, def: 0, fresh: 1, options: ['Classic', 'Warm', 'Tube', 'Clipper'] },
    { key: 'drive', label: 'Drive', min: 0, max: 1, step: 0.01, def: 0.4, unit: '%' },
    { key: 'out', label: 'Level', min: -12, max: 6, step: 0.5, def: 0, unit: 'dB' },
    { ...MIX, def: 1 },
  ] },
  { kind: 'heat', name: 'Analog drive', params: [
    { key: 'style', label: 'Character', min: 0, max: 4, step: 1, def: 0, options: ['Tape', 'Console', 'Transistor', 'Triode', 'Pentode'] },
    { key: 'drive', label: 'Drive', min: 0, max: 1, step: 0.01, def: 0.35, unit: '%' },
    { key: 'push', label: 'Push', min: 0, max: 1, step: 1, def: 0, options: ['Off', '+20 dB'] },
    { key: 'lowcut', label: 'Low cut', min: 20, max: 1000, step: 1, def: 20, unit: 'Hz', log: true },
    { key: 'thump', label: 'Thump', min: 0, max: 1, step: 1, def: 0, options: ['Off', 'On'] },
    { key: 'tone', label: 'Tilt', min: -1, max: 1, step: 0.01, def: 0, unit: '%' },
    { key: 'highcut', label: 'High cut', min: 1000, max: 18000, step: 1, def: 18000, unit: 'Hz', log: true },
    { key: 'steep', label: 'Steep cut', min: 0, max: 1, step: 1, def: 0, options: ['Off', 'On'] },
    { key: 'auto', label: 'Same loudness', min: 0, max: 1, step: 1, def: 1, options: ['Off', 'On'] },
    { key: 'out', label: 'Level', min: -24, max: 12, step: 0.5, def: 0, unit: 'dB' },
    { ...MIX, def: 1 },
  ] },
  { kind: 'crush', name: 'Bitcrusher', params: [
    { key: 'bits', label: 'Bits', min: 3, max: 12, step: 1, def: 8 },
    { key: 'rate', label: 'Sample rate', min: 1500, max: 16000, step: 1, def: 9000, unit: 'Hz', log: true },
    { ...MIX, def: 0.6 },
  ] },
  { kind: 'delay', name: 'Delay', params: [
    { key: 'time', label: 'Time', min: 0, max: 5, step: 1, def: 2, options: ['1/16', '1/8', '1/8.', '1/4', '1/4.', '1/2'] },
    { key: 'feedback', label: 'Repeats', min: 0, max: 0.9, step: 0.01, def: 0.4, unit: '%' },
    // dub: every repeat passes through these, so the echoes get darker and thinner as they die away
    { key: 'damp', label: 'Dark repeats', min: 600, max: 18000, step: 1, def: 18000, unit: 'Hz', log: true },
    { key: 'thin', label: 'Thin repeats', min: 20, max: 1500, step: 1, def: 20, unit: 'Hz', log: true },
    // spectral: a resonant band that every repeat passes through again, so the echoes bloom around one colour
    { key: 'color', label: 'Echo colour', min: 200, max: 8000, step: 1, def: 1200, unit: 'Hz', log: true },
    { key: 'focus', label: 'Echo focus', min: 0, max: 12, step: 0.5, def: 0, unit: 'dB' },
    // the colour slowly drifts up and down by this many octaves, so the repeats sweep
    { key: 'drift', label: 'Colour drift', min: 0, max: 2, step: 0.05, def: 0, unit: 'x' },
    { key: 'mode', label: 'Echo path', min: 0, max: 1, step: 1, def: 0, options: ['In place', 'Ping-pong'] },
    // tape: the repeats waver in pitch and soften a little more each time round
    { key: 'tape', label: 'Tape', min: 0, max: 1, step: 0.01, def: 0, fresh: 0.25, unit: '%' },
    MIX,
  ] },
  { kind: 'reverb', name: 'Reverb', params: [
    { key: 'type', label: 'Reverb type', min: 0, max: 3, step: 1, def: 0, fresh: 1, options: ['Classic', 'Room', 'Hall', 'Plate'] },
    { key: 'decay', label: 'Tail', min: 0.3, max: 8, step: 0.1, def: 2.5, unit: 's' },
    { key: 'predelay', label: 'Pre-delay', min: 0, max: 0.25, step: 0.005, def: 0.01, unit: 's' },
    // spectral: shape the tail itself, the way you would EQ a send
    { key: 'lowcut', label: 'Low cut', min: 20, max: 1500, step: 1, def: 20, unit: 'Hz', log: true },
    { key: 'highcut', label: 'High damp', min: 600, max: 18000, step: 1, def: 18000, unit: 'Hz', log: true },
    { key: 'bloom', label: 'Tail colour', min: 200, max: 8000, step: 1, def: 1000, unit: 'Hz', log: true },
    { key: 'bloomAmt', label: 'Tail bloom', min: -12, max: 12, step: 0.5, def: 0, unit: 'dB' },
    { ...MIX, def: 0.3 },
  ] },
  { kind: 'space', name: 'Space', params: [
    { key: 'mode', label: 'Reverb type', min: 0, max: 3, step: 1, def: SPACE_START.mode, options: ['Hall', 'Plate', 'Room', 'Cosmos'] },
    { key: 'era', label: 'Era', min: 0, max: 2, step: 1, def: SPACE_START.era, options: ['70s', '80s', 'Now'] },
    { key: 'decay', label: 'Tail', min: 0.3, max: 60, step: 0.1, def: SPACE_START.decay, unit: 's', log: true },
    { key: 'size', label: 'Size', min: 0.3, max: 1.5, step: 0.01, def: SPACE_START.size, unit: '%' },
    { key: 'predelay', label: 'Pre-delay', min: 0, max: 0.25, step: 0.005, def: SPACE_START.predelay, unit: 's' },
    { key: 'mod', label: 'Movement', min: 0, max: 1, step: 0.01, def: SPACE_START.mod, unit: '%' },
    { key: 'shimmer', label: 'Octave up', min: 0, max: 1, step: 0.01, def: SPACE_START.shimmer, unit: '%' },
    { key: 'duck', label: 'Make way', min: 0, max: 1, step: 0.01, def: SPACE_START.duck, unit: '%' },
    { key: 'bass', label: 'Length of lows', min: 0.3, max: 2.5, step: 0.05, def: SPACE_START.bass, unit: 'x' },
    { key: 'damp', label: 'High damp', min: 600, max: 18000, step: 1, def: SPACE_START.damp, unit: 'Hz', log: true },
    { key: 'lowcut', label: 'Low cut', min: 20, max: 1500, step: 1, def: SPACE_START.lowcut, unit: 'Hz', log: true },
    { key: 'highcut', label: 'High cut', min: 1000, max: 18000, step: 1, def: SPACE_START.highcut, unit: 'Hz', log: true },
    { key: 'freeze', label: 'Hold the tail', min: 0, max: 1, step: 1, def: SPACE_START.freeze, options: ['Off', 'On'] },
    { ...MIX, def: SPACE_START.mix },
  ] },
  { kind: 'chorus', name: 'Chorus', params: [
    { key: 'rate', label: 'Rate', min: 0.1, max: 8, step: 0.1, def: 1.5, unit: 'Hz' },
    { key: 'depth', label: 'Depth', min: 0, max: 1, step: 0.01, def: 0.5, unit: '%' },
    { ...MIX, def: 0.5 },
  ] },
  { kind: 'phaser', name: 'Phaser', params: [
    { key: 'rate', label: 'Rate', min: 0.02, max: 6, step: 0.01, def: 0.2, unit: 'Hz', log: true },
    { key: 'depth', label: 'Sweep', min: 0.5, max: 5, step: 0.1, def: 3, unit: 'x' },
    { key: 'base', label: 'Lowest', min: 80, max: 2000, step: 1, def: 250, unit: 'Hz', log: true },
    { ...MIX, def: 0.5 },
  ] },
  { kind: 'width', name: 'Stereo width', params: [
    { key: 'width', label: 'Width', min: 0, max: 2, step: 0.01, def: 1.2, unit: '%' },
    // for a sound that has no width of its own; what it adds cancels out in mono
    { key: 'spread', label: 'Spread', min: 0, max: 1, step: 0.01, def: 0.35, unit: '%' },
    { key: 'mono', label: 'Mono below', min: 20, max: 500, step: 1, def: 150, unit: 'Hz', log: true },
  ] },
];

/** The settings an article explains: of several alike bands, the first stands for all. */
export const explained = (def: DeviceDef): ParamDef[] => def.params.filter((p) => !p.band || p.band === 1);
/** A device's name in a list of settings, with the band. */
export const groupOf = (def: DeviceDef, p: ParamDef) => (p.band ? `${def.name} · ${def.bands ? tl(def.bands[p.band - 1]) : p.band}` : def.name);

export const defOf = (kind: DeviceKind): DeviceDef => DEVICE_DEFS.find((d) => d.kind === kind)!;

let counter = 0;
export function newDeviceId(): string {
  counter++;
  return `d${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function defaultDevice(kind: DeviceKind, id = newDeviceId()): Device {
  const params: Record<string, number> = {};
  for (const p of defOf(kind).params) params[p.key] = p.fresh ?? p.def;
  return { id, kind, on: true, params };
}

export const isDeviceKind = (kind: string): kind is DeviceKind => DEVICE_DEFS.some((d) => d.kind === kind);

/** Adds the settings a saved device lacks; the ones it has are not touched. */
export function fillParams(kind: DeviceKind, params: Record<string, number> | undefined): Record<string, number> {
  const out = { ...params };
  for (const p of defOf(kind).params) if (!Number.isFinite(out[p.key])) out[p.key] = p.def;
  return out;
}

/** Clamps each value to its range, snaps to its step, fills missing keys with defaults and drops unknown ones. */
export function clampParams(kind: DeviceKind, params: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of defOf(kind).params) {
    const v = Number.isFinite(params[p.key]) ? params[p.key] : p.def;
    const snapped = Math.round((v - p.min) / p.step) * p.step + p.min;
    out[p.key] = Math.min(p.max, Math.max(p.min, Math.round(snapped * 1e6) / 1e6));
  }
  return out;
}

/** Moves a device one place; edges stay put. Returns a new array. */
export function moveDevice(devices: Device[], id: string, delta: number): Device[] {
  const i = devices.findIndex((d) => d.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= devices.length) return devices;
  const out = [...devices];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** What the audio graph depends on: which devices, in which order. Parameter or on/off changes keep it. */
export const chainSignature = (devices: Device[]) => devices.map((d) => `${d.id}:${d.kind}`).join('|');

export const canAddDevice = (devices: Device[]) => devices.length < MAX_DEVICES;

/** Slider position 0..1 <-> value, linear or logarithmic. */
export function toSlider(p: ParamDef, v: number): number {
  return p.log ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min);
}
export function fromSlider(p: ParamDef, x: number): number {
  const raw = p.log ? p.min * Math.pow(p.max / p.min, x) : p.min + x * (p.max - p.min);
  return Math.min(p.max, Math.max(p.min, Math.round(raw / p.step) * p.step));
}

export function formatParam(p: ParamDef, v: number): string {
  if (p.track) return v ? `${tl('Track')} ${v}` : tl('Itself');
  if (p.options) return p.options[Math.round(v)] ?? '';
  switch (p.unit) {
    case '%': return `${Math.round(v * 100)}%`;
    case 'dB': return `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10} dB`;
    case 'Hz': return v >= 1000 ? `${Math.round(v / 100) / 10} kHz` : `${Math.round(v * 10) / 10} Hz`;
    case 's': if (p.max < 1) return `${Math.round(v * 1000)} ${tl('ms')}`;
      return `${Math.round(v * 10) / 10} ${tl('s')}`;
    case 'ms': return `${Math.round(v)} ${tl('ms')}`;
    case 'x': return `${Math.round(v * 10) / 10}×`;
    default: return String(Math.round(v * 100) / 100);
  }
}

/** Longest a chain keeps ringing after its input goes quiet (reverb tail, delay repeats); capped so a 90 % feedback does not hold memory for minutes. */
export const MAX_CHAIN_TAIL = 8;
/** Beats of each DELAY_TIMES entry. */
const DELAY_BEATS = [0.25, 0.5, 0.75, 1, 1.5, 2];

/** Seconds between the echoes of a delay set to DELAY_TIMES[time], at tempo `bpm`. */
export const delaySeconds = (time: number, bpm: number): number => (DELAY_BEATS[Math.round(time)] ?? 0.75) * (60 / bpm);
/** The shared delay (send A) always repeats on dotted eighths. */
export const SEND_DELAY_TIME = DELAY_TIMES.indexOf('8n.');

/** Seconds until the chain's effects have faded, at tempo `bpm`: what to wait before freeing an old chain. */
export function chainTailSeconds(devices: Device[], bpm: number): number {
  let tail = 0;
  for (const d of devices) {
    if (d.kind === 'space' && d.params.freeze >= 0.5) tail = MAX_CHAIN_TAIL;
    else if (d.kind === 'reverb' || d.kind === 'space') tail = Math.max(tail, (d.params.decay ?? 0) + (d.params.predelay ?? 0));
    else if (d.kind === 'delay') {
      const fb = Math.min(0.95, Math.max(0, d.params.feedback ?? 0));
      const t = delaySeconds(d.params.time ?? 0, bpm);
      // repeats until they are 60 dB down
      tail = Math.max(tail, fb > 0 ? t * (Math.log(0.001) / Math.log(fb)) : t);
    } else if (d.kind === 'shaper') tail = Math.max(tail, timeTail(d, bpm));
    else if (d.kind === 'comp') tail = Math.max(tail, (d.params.release ?? 0) / 1000);
  }
  return Math.min(MAX_CHAIN_TAIL, tail);
}
