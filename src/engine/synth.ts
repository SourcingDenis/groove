import type { BassCfg, ChordCfg, LeadCfg } from '../presets';
import { drawnHarmonics, isDrawn } from './drawn';
import { TEXTURES, type TextureId } from './textures';

/**
 * The maths of the modelled synths: how a patch and one note become numbers. The nodes are in instruments.ts.
 * Pure, so it is tested in Node.
 */
export type SynthCfg = BassCfg | LeadCfg | ChordCfg;

/** The waves a note can travel from, in the order of the `table` knob. */
export const TABLE_IDS = ['growl', 'vowel', 'glass', 'organ', 'metal', 'hollow'] as const;
export type TableId = (typeof TABLE_IDS)[number];
export const FILTERS = ['lowpass', 'bandpass', 'highpass'] as const;

/** The waves of the second oscillator, in the order of its knob. */
export const WAVES2 = ['sawtooth', 'square', 'triangle', 'sine', ...TABLE_IDS] as const;
export const LFO_WAVES = ['sine', 'triangle', 'sawtooth', 'square'] as const;

/** One patch with every knob filled in, whichever instrument it came from. */
export interface SynthSpec {
  osc: 'sine' | 'triangle' | 'sawtooth' | 'square';
  /** what the oscillator plays: `osc`, or the wave drawn over it */
  wave: Wave;
  /** detuned copies of the oscillator and how far the outer ones are, in cents */
  unison: number; detune: number;
  /** 0 = mono, 1 = the copies spread all the way to the sides */
  width: number;
  /** level of a sine an octave below, always in the middle */
  sub: number;
  /** tanh drive after the filter */
  drive: number;
  cutoff: number; octaves: number; Q: number;
  /** slow filter movement, in octaves */
  drift: number;
  /** vibrato that comes in on held notes, in cents */
  vibrato: number;
  /** a short bell partial at the start of the note */
  tine: number;
  attack: number; decay: number; sustain: number; release: number;
  glide: number;
  /** how far a note starts from another wave, and which */
  morph: number; table: TableId;
  /** the wave goes on travelling, moving pulse width, folding, FM and its ratio (SynthExtras in presets.ts) */
  scan: number; pwm: number; fold: number; fm: number; ratio: number;
  ftype: BiquadFilterType & ('lowpass' | 'bandpass' | 'highpass');
  age: number; chorus: number;
  /** second oscillator, the sampled layer, the filter's own decay and the movement of each note */
  osc2: number; wave2: Wave; semi: number; ring: number;
  layer: TextureId; lmix: number;
  fdecay: number;
  lfo: number; lshape: (typeof LFO_WAVES)[number]; lpitch: number; lcut: number; lamp: number;
  /** into the drive, and after it */
  level: number; post: number;
}

const PLAIN = { sawtooth: 'sawtooth', fatsawtooth: 'sawtooth', square: 'square', triangle: 'triangle', sine: 'sine' } as const;

export function synthSpec(c: SynthCfg): SynthSpec {
  const fat = c.osc === 'fatsawtooth';
  const shared = {
    osc: PLAIN[c.osc],
    wave: isDrawn(c.drawn) ? `~${c.drawn}` as const : PLAIN[c.osc],
    unison: Math.max(fat ? 3 : 1, Math.min(7, Math.round(c.unison ?? 1))),
    detune: c.detune ?? 12,
    width: c.width ?? 0,
    sustain: c.sustain,
    release: c.release,
    morph: c.morph ?? 0,
    table: TABLE_IDS[Math.round(c.table ?? 0)] ?? 'growl',
    scan: c.scan ?? 0, pwm: c.pwm ?? 0, fold: c.fold ?? 0, fm: c.fm ?? 0, ratio: c.ratio ?? 2,
    ftype: FILTERS[Math.round(c.ftype ?? 0)] ?? 'lowpass',
    age: c.age ?? 0, chorus: c.chorus ?? 0,
    osc2: c.osc2 ?? 0, wave2: WAVES2[Math.round(c.wave2 ?? 0)] ?? 'sawtooth', semi: Math.round(c.semi ?? 0), ring: c.ring ?? 0,
    layer: TEXTURES[Math.round(c.layer ?? 0)] ?? 'choir', lmix: c.lmix ?? 0,
    fdecay: c.fdecay ?? c.decay ?? 0.2,
    lfo: c.lfo ?? 4, lshape: LFO_WAVES[Math.round(c.lshape ?? 0)] ?? 'sine', lpitch: c.lpitch ?? 0, lcut: c.lcut ?? 0, lamp: c.lamp ?? 0,
  };
  switch (c.kind) {
    case 'bass': return { ...shared, sub: c.sub ?? 0, drive: c.drive ?? 0, cutoff: c.base, octaves: c.octaves, Q: c.Q, drift: 0, vibrato: 0, tine: 0, attack: c.attack ?? 0.003, decay: c.decay, glide: 0, level: 0.5, post: 1.35 };
    case 'lead': return { ...shared, sub: 0, drive: c.drive ?? 0, cutoff: c.base, octaves: c.octaves, Q: c.Q, drift: 0, vibrato: c.vibrato ?? 0, tine: 0, attack: c.attack ?? 0.006, decay: c.decay ?? 0.2, glide: c.portamento, level: 0.36, post: 2 };
    case 'chord': return { ...shared, sub: 0, drive: c.drive ?? 0, cutoff: c.base ?? 900, octaves: c.octaves ?? 2, Q: c.Q ?? 0.8, drift: c.drift ?? 0, vibrato: 0, tine: c.tine ?? 0, attack: c.attack, decay: c.decay, glide: 0, level: 0.5 * Math.pow(10, c.level / 20), post: 1 };
  }
}

export interface UnisonVoice { cents: number; pan: number; gain: number }

/** The copies of one oscillator: evenly detuned, neighbours on opposite sides, together as loud as a single one. */
export function unisonVoices(n: number, detune: number, width: number): UnisonVoice[] {
  if (n <= 1) return [{ cents: 0, pan: 0, gain: 1 }];
  const at = Array.from({ length: n }, (_, i) => (2 * i) / (n - 1) - 1); // -1 .. 1
  // the middle leads: equal copies cancel each other now and then, and the note itself would drop out
  const weight = (x: number) => 1 - 0.55 * Math.abs(x);
  const total = Math.sqrt(at.reduce((sum, x) => sum + weight(x) ** 2, 0));
  return at.map((x, i) => {
    // the outermost pair would sit on one side with a plain alternation of an odd count, so mirror it
    const side = x === 0 ? 0 : (i % 2 ? 1 : -1) * (n % 2 && x > 0 ? -1 : 1);
    return { cents: x * detune, pan: side * width * (0.4 + 0.6 * Math.abs(x)), gain: weight(x) / total };
  });
}

/**
 * An attack / decay / sustain curve whose value is known at any moment: a release can start from where the sound
 * is, without `cancelAndHoldAtTime`, which Firefox lacks.
 */
export interface Env { from: number; peak: number; sustain: number; attack: number; tau: number }

export function envAt(e: Env, t: number): number {
  if (t <= 0) return e.from;
  if (t < e.attack) return e.from + ((e.peak - e.from) * t) / e.attack;
  return e.sustain + (e.peak - e.sustain) * Math.exp(-(t - e.attack) / e.tau);
}

/** The filter's highest point for this hit: a soft one opens it much less. The cutoff follows the pitch part of the way. */
export function cutoffs(s: SynthSpec, midi: number, vel: number, ref: number) {
  const low = Math.min(16000, s.cutoff * Math.pow(2, ((midi - ref) / 12) * 0.4));
  return { low, high: Math.min(18000, low * Math.pow(2, s.octaves * (0.35 + 0.65 * vel))) };
}

/** Where in the travel from the other wave (1) to its own (0) a note of this strength starts, where it settles, and how far it swings there. */
export function travelOf(s: Pick<SynthSpec, 'morph' | 'scan'>, vel: number) {
  const from = s.morph * (0.5 + 0.5 * vel);
  return { from, to: Math.max(from * 0.25, s.scan * 0.5), swing: s.scan * 0.45 };
}

/** How far the movement of a note bends its pitch and its filter, in cents each way: a little of it is a vibrato, all of it an octave. */
export const lfoReach = (s: Pick<SynthSpec, 'lpitch' | 'lcut'>) => ({ pitch: 1200 * s.lpitch ** 2, cutoff: 3000 * s.lcut });

/** The wavefolder takes a wave of about ±1 and is driven up to this many times over; its curve covers the whole of that. */
const FOLD_REACH = 8;
/** What goes into the folder (as a share of its curve) at `fold`, and how much of the folded sound is heard: near 0 it fades out. */
export const foldDrive = (fold: number) => (0.6 + 4.4 * fold) / FOLD_REACH;
export const foldMix = (fold: number) => Math.min(1, fold * 4);
export const foldAt = (x: number) => Math.sin((x * FOLD_REACH * Math.PI) / 2) * 0.8;

/** Drawbars. */
const PIPES: Record<number, number> = { 1: 1, 2: 0.8, 3: 0.6, 4: 0.6, 6: 0.4, 8: 0.45, 10: 0.2, 12: 0.2, 16: 0.3 };
const PRIMES = [1, 2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41];
/** The waves a note can start from, by harmonic: a comb that snarls, three humps like a mouth's, a few far partials, pipes, primes, a reed. */
const TABLES: Record<TableId, (n: number) => number> = {
  glass: (n) => (n === 1 ? 1 : n % 5 === 4 && n < 40 ? 0.7 * Math.pow(n, -0.35) : 0),
  organ: (n) => PIPES[n] ?? 0,
  metal: (n) => (PRIMES.includes(n) ? Math.pow(n, -0.35) : 0),
  hollow: (n) => (n % 2 && n % 3 && n < 40 ? Math.pow(n, -0.8) : 0),
  growl: (n: number) => (n > 48 ? 0 : (n % 3 === 0 ? 1.5 : n % 4 === 1 ? 1 : 0.18) * Math.pow(n, -0.55)),
  vowel: (n: number) => Math.pow(n, -0.9) * (0.35 + 1.5 * Math.exp(-(((n - 4) / 1.6) ** 2)) + 2.2 * Math.exp(-(((n - 10) / 2.2) ** 2)) + 1.8 * Math.exp(-(((n - 21) / 3) ** 2))) * (n > 40 ? 0 : 1),
};
const TABLE_LEVEL = Object.fromEntries(Object.entries(TABLES).map(([k, f]) => {
  let sum = 0;
  for (let n = 1; n < 64; n++) sum += f(n) ** 2;
  // half the power of a saw (0.667): these harmonics sit where the ear is keenest
  return [k, Math.sqrt(0.333 / sum)];
})) as Record<keyof typeof TABLES, number>;

export type Wave = SynthSpec['osc'] | TableId | `~${string}`;
const isTable = (w: Wave): w is TableId => w in TABLES;

/** Harmonics of a waveform with its start moved by `phase` (0..1): copies that start in step would sound like one. */
export function harmonics(osc: Wave, phase: number, count = 512): { real: Float32Array<ArrayBuffer>; imag: Float32Array<ArrayBuffer> } {
  const real = new Float32Array(count);
  const imag = new Float32Array(count);
  if (osc.startsWith('~')) {
    const h = drawnHarmonics(osc.slice(1), count);
    for (let n = 1; n < count; n++) {
      const [s, c] = [Math.sin(2 * Math.PI * n * phase), Math.cos(2 * Math.PI * n * phase)];
      real[n] = h.cos[n] * c + h.sin[n] * s;
      imag[n] = h.sin[n] * c - h.cos[n] * s;
    }
    return { real, imag };
  }
  for (let n = 1; n < count; n++) {
    const odd = n % 2 === 1;
    const a = isTable(osc) ? TABLES[osc](n) * TABLE_LEVEL[osc]
      : osc === 'sine' ? (n === 1 ? 1 : 0)
      : osc === 'sawtooth' ? 2 / (Math.PI * n)
        : osc === 'square' ? (odd ? 4 / (Math.PI * n) : 0) * 0.7 // evened out against the saw
          : odd ? ((8 / (Math.PI * n) ** 2) * (n % 4 === 1 ? 1 : -1)) : 0;
    real[n] = a * Math.sin(2 * Math.PI * n * phase);
    imag[n] = a * Math.cos(2 * Math.PI * n * phase);
  }
  return { real, imag };
}
