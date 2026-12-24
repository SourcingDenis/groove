import { FILTERS, foldAt, foldDrive, foldMix, harmonics, synthSpec, TABLE_IDS, travelOf, WAVES2, LFO_WAVES, type SynthCfg, type SynthSpec } from './engine/synth';
import { decodeWave, encodeWave, plainWave } from './engine/drawn';
import { TEXTURES } from './engine/textures';
import { fromUnit, GENES, isNum, mutate, toUnit, type LabKind, type NumGene, type Rng } from './lab/genome';
import type { VoiceConfig } from './presets';

/** The front panel of an instrument: which knobs it has, in which section, and the pictures over them. Pure. */
export type Bag = Record<string, number | string | undefined>;
export const bag = (c: VoiceConfig) => c as unknown as Bag;

export interface KnobDef { key: string; label: string; show: 'pct' | 'hz' | 'sec' | 'oct' | 'cents' | 'num' | 'x' | 'rate' | 'semi' }
export interface Choice { key: string; label: string; options: { value: number | string; label: string }[] }
export interface Section { id: string; label: string; choice?: Choice; knobs: KnobDef[] }

const k = (key: string, label: string, show: KnobDef['show'] = 'pct'): KnobDef => ({ key, label, show });
const OSC: Record<string, string> = { sine: 'Sine', triangle: 'Triangle', sawtooth: 'Saw', square: 'Square' };
const TABLES: Record<(typeof TABLE_IDS)[number], string> = { growl: 'Growl', vowel: 'Vowel', glass: 'Glass', organ: 'Organ', metal: 'Metal', hollow: 'Hollow' };
const FILTER: Record<(typeof FILTERS)[number], string> = { lowpass: 'Low-pass', bandpass: 'Band-pass', highpass: 'High-pass' };

const LAYERS: Record<(typeof TEXTURES)[number], string> = { choir: 'Choir', breath: 'Breath', bow: 'Bow', grains: 'Grains', tape: 'Tape', knock: 'Knock', strike: 'Strike', swell: 'Swell' };

const on = (v: unknown) => Number(v ?? 0) >= 0.5;
export type Machine = 'synth' | 'acid' | 'string' | 'struck' | 'fm' | 'drum';
export function machineOf(c: VoiceConfig): Machine {
  const b = bag(c);
  if (c.kind === 'bell') return on(b.model) ? 'struck' : 'fm';
  if (c.kind === 'bass' || c.kind === 'lead' || c.kind === 'chord') return on(b.string) ? 'string' : on(b.acid) ? 'acid' : 'synth';
  return 'drum';
}
export const MACHINES: Partial<Record<LabKind, { id: Machine; label: string }[]>> = {
  bass: [{ id: 'synth', label: 'Synth' }, { id: 'acid', label: 'Acid' }, { id: 'string', label: 'String' }],
  lead: [{ id: 'synth', label: 'Synth' }, { id: 'string', label: 'String' }],
  chord: [{ id: 'synth', label: 'Synth' }, { id: 'string', label: 'String' }],
  bell: [{ id: 'struck', label: 'Struck' }, { id: 'fm', label: 'FM' }],
};
/** The patch played by another machine: its knobs stay where they are. */
export function withMachine(c: VoiceConfig, m: Machine): VoiceConfig {
  const b: Bag = { ...bag(c), model: m === 'fm' ? 0 : 1 };
  if (c.kind !== 'bell') { b.string = m === 'string' ? 1 : 0; if (c.kind === 'bass') b.acid = m === 'acid' ? 1 : 0; }
  return b as unknown as VoiceConfig;
}

export function sections(c: VoiceConfig): Section[] {
  const m = machineOf(c);
  const osc = (ids: string[]): Choice => ({ key: 'osc', label: 'Wave', options: ids.map((value) => ({ value, label: OSC[value] })) });
  const filter = (types: boolean): Section => ({
    id: 'filter', label: 'Filter',
    choice: types ? { key: 'ftype', label: 'Filter', options: FILTERS.map((f, value) => ({ value, label: FILTER[f] })) } : undefined,
    knobs: [k('base', 'Cutoff', 'hz'), k('Q', 'Resonance', 'num'), k('octaves', 'Envelope', 'oct'), ...(types ? [k('fdecay', 'Filter decay', 'sec')] : []), ...(c.kind === 'chord' && types ? [k('drift', 'Drift')] : [])],
  });
  const env = (...keys: string[]): Section => ({
    id: 'env', label: 'Envelope',
    knobs: [k('attack', 'Attack', 'sec'), k('decay', 'Decay', 'sec'), k('sustain', 'Sustain'), k('release', 'Release', 'sec'), k('portamento', 'Glide', 'sec')].filter((x) => keys.includes(x.key)),
  });
  switch (c.kind) {
    case 'kick': return [
      { id: 'body', label: 'Body', knobs: [k('base', 'Pitch', 'hz'), k('octaves', 'Punch', 'oct'), k('pitchDecay', 'Pitch drop', 'sec'), k('decay', 'Decay', 'sec')] },
      { id: 'colour', label: 'Character', knobs: [k('click', 'Click'), k('drive', 'Drive')] }];
    case 'snare': return [{ id: 'body', label: 'Body', knobs: [k('body', 'Pitch', 'hz'), ...(on(bag(c).model) ? [k('wires', 'Wires')] : []), k('hp', 'Low cut', 'hz'), k('decay', 'Decay', 'sec')] }];
    case 'hat': return [{ id: 'body', label: 'Body', knobs: [k('hp', 'Low cut', 'hz'), k('decay', 'Decay', 'sec')] }];
    case 'bell': return m === 'struck'
      ? [{ id: 'body', label: 'Body', choice: { key: 'material', label: 'Material', options: ['Metal', 'Wood', 'Glass', 'Tongue'].map((label, value) => ({ value, label })) },
        knobs: [k('bright', 'Bright'), k('strike', 'Strike'), k('shimmer', 'Shimmer'), k('decay', 'Decay', 'sec')] }]
      : [{ id: 'fm', label: 'FM', choice: { key: 'modulation', label: 'Wave', options: ['sine', 'square'].map((value) => ({ value, label: OSC[value] })) },
        knobs: [k('modulationIndex', 'Amount', 'num'), k('harmonicity', 'Ratio', 'x'), k('decay', 'Decay', 'sec'), k('release', 'Release', 'sec')] }];
    case 'sampler': return [];
  }
  if (m === 'string') return [filter(false), env('decay', 'release')];
  if (m === 'acid') return [
    { id: 'osc', label: 'Oscillator', choice: osc(['sawtooth', 'square']), knobs: [] }, filter(false), env('decay'),
    { id: 'colour', label: 'Character', knobs: [k('drive', 'Drive')] }];
  const waves = c.kind === 'bass' ? ['sawtooth', 'square', 'sine'] : ['sawtooth', 'square', 'triangle'];
  return [
    { id: 'osc', label: 'Oscillator', choice: osc(waves), knobs: [k('unison', 'Voices', 'num'), k('detune', 'Detune', 'cents'), k('width', 'Width'), k('pwm', 'Pulse'), ...(c.kind === 'bass' ? [k('sub', 'Sub')] : [])] },
    { id: 'osc2', label: 'Oscillator 2', choice: { key: 'wave2', label: 'Wave', options: WAVES2.map((w, value) => ({ value, label: OSC[w] ?? TABLES[w as keyof typeof TABLES] })) }, knobs: [k('osc2', 'Level'), k('semi', 'Interval', 'semi'), k('ring', 'Ring')] },
    { id: 'layer', label: 'Sample layer', choice: { key: 'layer', label: 'Sample layer', options: TEXTURES.map((t, value) => ({ value, label: LAYERS[t] })) }, knobs: [k('lmix', 'Level')] },
    { id: 'table', label: 'Wavetable', choice: { key: 'table', label: 'Wavetable', options: TABLE_IDS.map((t, value) => ({ value, label: TABLES[t] })) }, knobs: [k('morph', 'Position'), k('scan', 'Scan')] },
    { id: 'colour', label: 'Character', knobs: [k('fold', 'Wavefold'), k('fm', 'FM'), k('ratio', 'FM ratio', 'x'), k('drive', 'Drive'), k('age', 'Analog'), k('chorus', 'Ensemble'),
      ...(c.kind === 'lead' ? [k('vibrato', 'Vibrato', 'cents')] : []), ...(c.kind === 'chord' ? [k('tine', 'Tine')] : [])] },
    filter(true),
    { id: 'lfo', label: 'Movement', choice: { key: 'lshape', label: 'Movement', options: LFO_WAVES.map((w, value) => ({ value, label: OSC[w] })) }, knobs: [k('lfo', 'Speed', 'rate'), k('lpitch', 'Pitch'), k('lcut', 'Filter'), k('lamp', 'Tremolo')] },
    env('attack', 'decay', 'sustain', 'release', ...(c.kind === 'lead' ? ['portamento'] : [])),
  ];
}

const geneOf = (kind: LabKind, key: string) => GENES[kind].find((g) => g.key === key) as NumGene | undefined;
/** The knob's value, its place in the travel (0..1) and the size of one click for a knob that counts. */
export function reading(c: VoiceConfig, key: string): { value: number; at: number; step: number } {
  const g = geneOf(c.kind as LabKind, key)!;
  // the filter closes with the note until it is told otherwise
  const value = Number(bag(c)[key] ?? (key === 'fdecay' ? bag(c).decay : undefined) ?? g.def ?? g.min);
  return { value, at: Math.min(1, Math.max(0, toUnit(g, Math.min(g.max, Math.max(g.min, value))))), step: g.digits === 0 && !g.log && g.max - g.min <= 48 ? 1 / (g.max - g.min) : 0.005 };
}
/** The patch with one knob turned to `at` (0..1). The plain synths have few of the knobs, so the modelled one takes over. */
export function turned(c: VoiceConfig, key: string, at: number): VoiceConfig {
  return withValue(c, key, fromUnit(geneOf(c.kind as LabKind, key)!, at));
}
export function withValue(c: VoiceConfig, key: string, value: number | string): VoiceConfig {
  const b: Bag = { ...bag(c), [key]: value };
  const m = machineOf(c);
  // another oscillator takes the place of a drawn one
  if (key === 'osc' && m === 'synth') delete b.drawn;
  if (m === 'synth' || m === 'acid' || m === 'string') {
    if (b.osc === 'fatsawtooth') { b.osc = 'sawtooth'; b.unison ??= 3; }
    b.model = 1;
  }
  return b as unknown as VoiceConfig;
}
/** Where `value` of the knob lies, for a graph that is dragged. */
export const unitOf = (c: VoiceConfig, key: string, value: number) => { const g = geneOf(c.kind as LabKind, key)!; return Math.min(1, Math.max(0, toUnit(g, Math.min(g.max, Math.max(g.min, value))))); };

export function sayValue(v: number, show: KnobDef['show']): string {
  switch (show) {
    case 'pct': return `${Math.round(v * 100)}%`;
    case 'hz': return v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)} Hz`;
    case 'sec': return v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(1)} s`;
    case 'oct': return v.toFixed(1);
    case 'cents': return `${Math.round(v)} ct`;
    case 'rate': return `${v.toFixed(1)} Hz`;
    case 'semi': return `${v > 0 ? '+' : ''}${Math.round(v)}`;
    case 'x': return `×${v.toFixed(1)}`;
    case 'num': return String(Math.round(v * 10) / 10);
  }
}

/** The cycle the oscillator plays, as points to draw on. */
export function wavePoints(c: VoiceConfig): number[] {
  const s = synthSpec(c as SynthCfg);
  return s.wave.startsWith('~') ? decodeWave(s.wave.slice(1)) : plainWave(s.osc);
}
export const withWave = (c: VoiceConfig, points: number[]) => withValue(c, 'drawn', encodeWave(points));
/** Two knobs under one finger: sideways and up. */
export const PAIRS: { x: string; y: string; label: [string, string] }[] = [
  { x: 'morph', y: 'fold', label: ['Position', 'Wavefold'] },
  { x: 'fm', y: 'ratio', label: ['FM', 'FM ratio'] },
  { x: 'pwm', y: 'scan', label: ['Pulse', 'Scan'] },
  { x: 'ring', y: 'semi', label: ['Ring', 'Interval'] },
  { x: 'lcut', y: 'lfo', label: ['Filter', 'Speed'] },
];

/** Another sound close to this one: every knob nudged, the machine left alone. */
export function surprise(c: VoiceConfig, rng: Rng): VoiceConfig {
  let next = bag(mutate(c, 0.45, rng));
  // a sound at the edge of its range may be nudged into itself; the loudness, put back below, does not count
  const moved = () => Object.keys(next).some((key) => !['model', 'level', 'gain'].includes(key) && next[key] !== bag(c)[key]);
  for (let i = 0; i < 8 && !moved(); i++) next = bag(mutate(c, 0.45, rng));
  const out: Bag = { ...next };
  // the loudness is not a colour, and the machine was chosen
  for (const key of ['model', 'level', 'gain']) out[key] = bag(c)[key];
  if (machineOf(c) === 'synth') {
    out.model = 1;
    // one special ingredient that was not there
    const spice = ['fold', 'fm', 'pwm', 'scan', 'chorus', 'morph', 'osc2', 'ring', 'lmix', 'lcut'];
    const s = spice[Math.floor(rng() * spice.length)];
    out[s] = Math.round((0.35 + rng() * 0.5) * 100) / 100;
    if (s === 'scan' || s === 'morph') out.table = Math.floor(rng() * TABLE_IDS.length);
    if (s === 'osc2' || s === 'ring') { out.wave2 = Math.floor(rng() * WAVES2.length); out.semi = [-12, 7, 12, 19][Math.floor(rng() * 4)]; }
    if (s === 'lmix') out.layer = Math.floor(rng() * TEXTURES.length);
    if (s === 'lcut') out.lfo = [0.3, 1, 2, 4, 6][Math.floor(rng() * 5)];
  }
  for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
  return out as unknown as VoiceConfig;
}

// --- pictures ---
const POINTS = 96;
const PARTIALS = 28;
const cycles = new Map<string, Float32Array>();
/** One cycle of a wave, from its harmonics. */
function cycle(w: Parameters<typeof harmonics>[0]): Float32Array {
  let c = cycles.get(w);
  if (c) return c;
  const { real, imag } = harmonics(w, 0, PARTIALS);
  c = Float32Array.from({ length: POINTS }, (_, i) => { let v = 0; for (let n = 1; n < PARTIALS; n++) v += imag[n] * Math.sin((2 * Math.PI * n * i) / POINTS) + real[n] * Math.cos((2 * Math.PI * n * i) / POINTS); return v; });
  if (w.startsWith('~')) return c; // one of very many
  cycles.set(w, c);
  return c;
}
/**
 * The wave as a note goes on, first moment first: `frames` lines of one cycle each, about -1..1. It is what the
 * oscillator, the table, the pulse width, FM and the folder make, before the filter.
 */
export function waveFrames(s: SynthSpec, frames = 9): number[][] {
  const [own, other] = [cycle(s.wave), cycle(s.table)];
  const way = travelOf(s, 0.9);
  const second = s.osc2 || s.ring ? cycle(s.wave2) : null;
  const apart = Math.pow(2, s.semi / 12);
  return Array.from({ length: frames }, (_, f) => {
    const t = f / (frames - 1);
    const calm = 1 - t * 0.7;
    const x = Math.min(1, Math.max(0, way.from + (way.to - way.from) * Math.min(1, t * 2) + way.swing * Math.sin(t * Math.PI * 2)));
    const at = (i: number) => { const j = ((Math.round(i) % POINTS) + POINTS) % POINTS; return own[j] * (1 - x) + other[j] * x; };
    const width = POINTS * (0.5 + 0.32 * Math.sin(t * Math.PI * 2) * s.pwm);
    return Array.from({ length: POINTS + 1 }, (_, i) => {
      const bent = i + (s.fm ? ((3.2 * s.fm * s.fm * calm * POINTS) / (2 * Math.PI)) * Math.sin((2 * Math.PI * s.ratio * i) / POINTS) : 0);
      let v = (at(bent) - s.pwm * 0.9 * at(bent - width)) / Math.hypot(1, s.pwm * 0.9);
      if (second) { const o = second[Math.round(i * apart) % POINTS]; v = v * (1 - s.ring + s.ring * 1.5 * o) + s.osc2 * 0.85 * o; }
      if (s.fold) v = v * (1 - foldMix(s.fold)) + foldAt(Math.min(1, Math.max(-1, v * foldDrive(s.fold * calm)))) * foldMix(s.fold);
      return v;
    });
  });
}

/** The level in dB the filter lets through at `f` Hz, when it stands at `cutoff`. */
export function filterDb(type: SynthSpec['ftype'], cutoff: number, q: number, f: number): number {
  const w = f / cutoff;
  const pole = (res: number) => {
    const den = Math.hypot(1 - w * w, w / res);
    return (type === 'lowpass' ? 1 : type === 'highpass' ? w * w : w / res) / den;
  };
  const g = type === 'bandpass' ? pole(0.55) * pole(0.4 + q * 0.25) : pole(0.6) * pole(q);
  return Math.max(-60, 20 * Math.log10(g + 1e-6));
}
export type { SynthCfg };
