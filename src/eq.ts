/**
 * The maths of EQ Eight: what its settings mean as plain filters, and the curve they draw. The engine builds its
 * filters from the same `stagesOf`, so what is drawn is what is heard. Pure, tested in Node.
 */
export const EQ_BANDS = 8;
/** What a band can be, in the order of its Shape setting. */
export const EQ_TYPES = ['lowcut48', 'lowcut12', 'lowshelf', 'peak', 'notch', 'highshelf', 'highcut12', 'highcut48'] as const;
export type EqType = (typeof EQ_TYPES)[number];
export const EQ_LABELS = ['Low cut 48', 'Low cut 12', 'Low shelf', 'Peak', 'Notch', 'High shelf', 'High cut 12', 'High cut 48'];

export const FLAT_Q = 0.71;
export const THR_START = -30;
/** A new EQ: the cuts wait at both ends, switched off; the bands between them stand at 0 dB. It changes nothing until it is touched. */
export const EQ_START: { on: boolean; type: EqType; freq: number }[] = [
  { on: false, type: 'lowcut48', freq: 80 },
  { on: true, type: 'lowshelf', freq: 120 },
  { on: true, type: 'peak', freq: 350 },
  { on: true, type: 'peak', freq: 1000 },
  { on: true, type: 'peak', freq: 3000 },
  { on: true, type: 'highshelf', freq: 8000 },
  { on: false, type: 'peak', freq: 5000 },
  { on: false, type: 'highcut12', freq: 12000 },
];

export interface EqBand { /** 1..8 */ n: number; on: boolean; type: EqType; freq: number; gain: number; q: number;
  /** how many dB it moves by itself, what makes it move, and from which level up */
  dyn: number; kick: boolean; thr: number;
}

export const hasGain = (t: EqType) => t === 'lowshelf' || t === 'peak' || t === 'highshelf';
/** the browser's shelves have one slope */
export const hasQ = (t: EqType) => t !== 'lowshelf' && t !== 'highshelf';

/** it moves by itself: only a band with a gain can */
export const isDynamic = (b: EqBand) => b.on && b.dyn !== 0 && hasGain(b.type);

export function bandsOf(p: Record<string, number>): EqBand[] {
  return Array.from({ length: EQ_BANDS }, (_, i) => {
    const n = i + 1;
    return { n, on: p[`on${n}`] >= 0.5, type: EQ_TYPES[Math.round(p[`type${n}`])] ?? 'peak', freq: p[`freq${n}`], gain: p[`gain${n}`], q: p[`q${n}`], dyn: p[`dyn${n}`] ?? 0, kick: p[`by${n}`] >= 0.5, thr: p[`thr${n}`] ?? THR_START };
  });
}

/** One second-order filter. `q` is the plain ratio, not the decibels Web Audio wants for low- and high-pass. */
export interface Stage { type: 'lowpass' | 'highpass' | 'lowshelf' | 'highshelf' | 'peaking' | 'notch' | 'bandpass'; freq: number; gain: number; q: number }

/** Four filters of these resonances in a row fall 48 dB an octave, flat up to the edge (Butterworth, 8th order). */
const STEEP = [0.5098, 0.6013, 0.9, 2.5629];

export function stagesOf(b: EqBand): Stage[] {
  const cut = (type: 'lowpass' | 'highpass', steep: boolean): Stage[] =>
    (steep ? STEEP.map((q, i) => (i === 3 ? (q * b.q) / Math.SQRT1_2 : q)) : [b.q]).map((q) => ({ type, freq: b.freq, gain: 0, q }));
  switch (b.type) {
    case 'lowcut48': return cut('highpass', true);
    case 'lowcut12': return cut('highpass', false);
    case 'highcut12': return cut('lowpass', false);
    case 'highcut48': return cut('lowpass', true);
    case 'notch': return [{ type: 'notch', freq: b.freq, gain: 0, q: b.q }];
    case 'peak': return [{ type: 'peaking', freq: b.freq, gain: b.gain, q: b.q }];
    case 'lowshelf': case 'highshelf': return [{ type: b.type, freq: b.freq, gain: b.gain, q: 1 }];
  }
}

/** What Web Audio's BiquadFilterNode takes as Q for this stage. */
export const nativeQ = (s: Stage) => (s.type === 'lowpass' || s.type === 'highpass' ? 20 * Math.log10(s.q) : s.q);

/** Decibels a stage adds at `f`: the coefficients of the Web Audio specification, read on the unit circle. */
export function stageDb(s: Stage, f: number, sr: number): number {
  const w0 = (2 * Math.PI * Math.min(s.freq, sr / 2)) / sr;
  const c = Math.cos(w0), sn = Math.sin(w0);
  const A = 10 ** (s.gain / 40);
  const al = sn / (2 * s.q);
  const k = 2 * Math.sqrt(A) * (sn / 2) * Math.SQRT2;
  let b: number[], a: number[];
  switch (s.type) {
    case 'lowpass': b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + al, -2 * c, 1 - al]; break;
    case 'highpass': b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]; break;
    case 'bandpass': b = [al, 0, -al]; a = [1 + al, -2 * c, 1 - al]; break;
    case 'notch': b = [1, -2 * c, 1]; a = [1 + al, -2 * c, 1 - al]; break;
    case 'peaking': b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]; break;
    case 'lowshelf':
      b = [A * (A + 1 - (A - 1) * c + k), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - k)];
      a = [A + 1 + (A - 1) * c + k, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - k];
      break;
    case 'highshelf':
      b = [A * (A + 1 + (A - 1) * c + k), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - k)];
      a = [A + 1 - (A - 1) * c + k, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - k];
  }
  const w = (2 * Math.PI * f) / sr;
  const power = ([x, y, z]: number[]) => (x + y * Math.cos(w) + z * Math.cos(2 * w)) ** 2 + (y * Math.sin(w) + z * Math.sin(2 * w)) ** 2;
  return 10 * Math.log10(Math.max(1e-12, power(b)) / Math.max(1e-24, power(a)));
}

/** The filter that lets through only what a band works on, for listening to it alone; of a cut, what it takes away. */
export function soloStage(b: EqBand): Stage {
  if (b.type === 'peak' || b.type === 'notch') return { type: 'bandpass', freq: b.freq, gain: 0, q: Math.max(0.5, b.q) };
  return { type: b.type.startsWith('low') ? 'lowpass' : 'highpass', freq: b.freq, gain: 0, q: Math.SQRT1_2 };
}

/** Decibels all the switched-on bands add at `f`, without the output level. */
export const eqDb = (bands: EqBand[], f: number, sr = 48000) =>
  bands.reduce((sum, b) => (b.on ? sum + stagesOf(b).reduce((s, x) => s + stageDb(x, f, sr), 0) : sum), 0);

// --- the picture: 20 Hz .. 20 kHz across, +-18 dB up and down ---
export const F_MIN = 20;
export const F_MAX = 20000;
export const DB_SPAN = 18;
/** place on the picture, 0..1 from the left and from the top, and back */
export const freqX = (f: number) => Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN);
export const xFreq = (x: number) => F_MIN * (F_MAX / F_MIN) ** Math.min(1, Math.max(0, x));
export const dbY = (db: number) => 0.5 - db / (2 * DB_SPAN);
export const yDb = (y: number) => (0.5 - y) * 2 * DB_SPAN;

/** The height of a band's handle, in dB: its gain, or for a cut or a notch its resonance, which is where the curve of a cut passes. */
export const handleDb = (b: EqBand) => Math.min(DB_SPAN, Math.max(-DB_SPAN, hasGain(b.type) ? b.gain : 20 * Math.log10(b.q)));
/** What a handle left at `db` sets. */
export const handleSets = (t: EqType, db: number): { gain: number } | { q: number } => (hasGain(t) ? { gain: db } : { q: 10 ** (db / 20) });
