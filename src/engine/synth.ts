import type { BassCfg, ChordCfg, LeadCfg } from '../presets';

/**
 * The maths of the modelled synths: how a patch and one note become numbers. The nodes are in instruments.ts.
 * Pure, so it is tested in Node.
 */
export type SynthCfg = BassCfg | LeadCfg | ChordCfg;

/** One patch with every knob filled in, whichever instrument it came from. */
export interface SynthSpec {
  osc: 'sine' | 'triangle' | 'sawtooth' | 'square';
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
  morph: number; table: 'growl' | 'vowel';
  /** into the drive, and after it */
  level: number; post: number;
}

const PLAIN = { sawtooth: 'sawtooth', fatsawtooth: 'sawtooth', square: 'square', triangle: 'triangle', sine: 'sine' } as const;

export function synthSpec(c: SynthCfg): SynthSpec {
  const fat = c.osc === 'fatsawtooth';
  const shared = {
    osc: PLAIN[c.osc],
    unison: Math.max(fat ? 3 : 1, Math.min(7, Math.round(c.unison ?? 1))),
    detune: c.detune ?? 12,
    width: c.width ?? 0,
    sustain: c.sustain,
    release: c.release,
    morph: ('morph' in c && c.morph) || 0,
    table: 'table' in c && (c.table ?? 0) >= 0.5 ? 'vowel' as const : 'growl' as const,
  };
  switch (c.kind) {
    case 'bass': return { ...shared, sub: c.sub ?? 0, drive: c.drive ?? 0, cutoff: c.base, octaves: c.octaves, Q: c.Q, drift: 0, vibrato: 0, tine: 0, attack: 0.003, decay: c.decay, glide: 0, level: 0.5, post: 1.35 };
    case 'lead': return { ...shared, sub: 0, drive: c.drive ?? 0, cutoff: c.base, octaves: c.octaves, Q: c.Q, drift: 0, vibrato: c.vibrato ?? 0, tine: 0, attack: 0.006, decay: 0.2, glide: c.portamento, level: 0.36, post: 2 };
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

/** The two waves a note can start from, by harmonic: a comb that snarls, and three humps like a mouth's. */
const TABLES = {
  growl: (n: number) => (n > 48 ? 0 : (n % 3 === 0 ? 1.5 : n % 4 === 1 ? 1 : 0.18) * Math.pow(n, -0.55)),
  vowel: (n: number) => Math.pow(n, -0.9) * (0.35 + 1.5 * Math.exp(-(((n - 4) / 1.6) ** 2)) + 2.2 * Math.exp(-(((n - 10) / 2.2) ** 2)) + 1.8 * Math.exp(-(((n - 21) / 3) ** 2))) * (n > 40 ? 0 : 1),
};
const TABLE_LEVEL = Object.fromEntries(Object.entries(TABLES).map(([k, f]) => {
  let sum = 0;
  for (let n = 1; n < 64; n++) sum += f(n) ** 2;
  // half the power of a saw (0.667): these harmonics sit where the ear is keenest
  return [k, Math.sqrt(0.333 / sum)];
})) as Record<keyof typeof TABLES, number>;

/** Harmonics of a waveform with its start moved by `phase` (0..1): copies that start in step would sound like one. */
export function harmonics(osc: SynthSpec['osc'] | SynthSpec['table'], phase: number, count = 512): { real: Float32Array<ArrayBuffer>; imag: Float32Array<ArrayBuffer> } {
  const real = new Float32Array(count);
  const imag = new Float32Array(count);
  for (let n = 1; n < count; n++) {
    const odd = n % 2 === 1;
    const a = osc === 'growl' || osc === 'vowel' ? TABLES[osc](n) * TABLE_LEVEL[osc]
      : osc === 'sine' ? (n === 1 ? 1 : 0)
      : osc === 'sawtooth' ? 2 / (Math.PI * n)
        : osc === 'square' ? (odd ? 4 / (Math.PI * n) : 0) * 0.7 // evened out against the saw
          : odd ? ((8 / (Math.PI * n) ** 2) * (n % 4 === 1 ? 1 : -1)) : 0;
    real[n] = a * Math.sin(2 * Math.PI * n * phase);
    imag[n] = a * Math.cos(2 * Math.PI * n * phase);
  }
  return { real, imag };
}
