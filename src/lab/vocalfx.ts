/**
 * Effects for a recorded voice. Everything here is pure (Float32Array in, Float32Array out) and runs offline
 * on the whole take, so it is deterministic and tested on synthetic signals; the microphone and the player
 * live in the UI. The chain order is fixed: pitch → vocoder → robot → drive → filter → chorus → delay → reverb.
 */
import { mulberry32 } from './genome';

export type FxId = 'pitch' | 'vocoder' | 'robot' | 'drive' | 'filter' | 'chorus' | 'delay' | 'reverb';

export interface FxParamSpec { key: string; label: string; min: number; max: number; step: number; unit?: string }
export interface FxSpec { id: FxId; label: string; params: FxParamSpec[]; hint: string }

export const FILTER_KINDS = ['Low-pass', 'High-pass', 'Band-pass'] as const;
export const CHORDS = ['Single note', 'Fifth', 'Major', 'Minor'] as const;
const CHORD_NOTES: number[][] = [[0], [0, 7], [0, 4, 7], [0, 3, 7]];

export const FX: FxSpec[] = [
  { id: 'pitch', label: 'Pitch', hint: 'Resamples the take: up is higher and faster (chipmunk), down is lower and slower.', params: [
    { key: 'semi', label: 'Semitones', min: -12, max: 12, step: 1 },
  ] },
  { id: 'vocoder', label: 'Vocoder', hint: 'The voice plays a synth chord through a bank of bands. Speak or sing clearly; the note sets the pitch.', params: [
    { key: 'note', label: 'Note', min: 36, max: 72, step: 1 },
    { key: 'chord', label: 'Chord', min: 0, max: 3, step: 1 },
    { key: 'bands', label: 'Bands', min: 8, max: 32, step: 1 },
    { key: 'hiss', label: 'Sibilance', min: 0, max: 1, step: 0.01 },
    { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01 },
  ] },
  { id: 'robot', label: 'Robot', hint: 'Ring modulation: metallic, Dalek-like voices.', params: [
    { key: 'freq', label: 'Frequency', min: 30, max: 800, step: 1, unit: 'Hz' },
    { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01 },
  ] },
  { id: 'drive', label: 'Drive', hint: 'Soft clipping: warmth to grit.', params: [
    { key: 'amount', label: 'Drive', min: 0, max: 1, step: 0.01 },
    { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01 },
  ] },
  { id: 'filter', label: 'Filter', hint: 'Low-, high- or band-pass, with an optional wobble of the cutoff.', params: [
    { key: 'kind', label: 'Type', min: 0, max: 2, step: 1 },
    { key: 'cutoff', label: 'Cutoff', min: 100, max: 12000, step: 1, unit: 'Hz' },
    { key: 'q', label: 'Resonance', min: 0.5, max: 12, step: 0.1 },
    { key: 'wobble', label: 'Wobble', min: 0, max: 1, step: 0.01 },
    { key: 'rate', label: 'Wobble rate', min: 0.1, max: 8, step: 0.1, unit: 'Hz' },
  ] },
  { id: 'chorus', label: 'Chorus', hint: 'A slowly detuned copy: thicker, wider.', params: [
    { key: 'rate', label: 'Rate', min: 0.1, max: 4, step: 0.05, unit: 'Hz' },
    { key: 'depth', label: 'Depth', min: 0, max: 1, step: 0.01 },
    { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01 },
  ] },
  { id: 'delay', label: 'Echo', hint: 'Repeats that fade away.', params: [
    { key: 'time', label: 'Time', min: 40, max: 900, step: 1, unit: 'ms' },
    { key: 'feedback', label: 'Feedback', min: 0, max: 0.9, step: 0.01 },
    { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01 },
  ] },
  { id: 'reverb', label: 'Reverb', hint: 'A room around the voice: from a booth to a cathedral.', params: [
    { key: 'size', label: 'Size', min: 0, max: 1, step: 0.01 },
    { key: 'damp', label: 'Damping', min: 0, max: 1, step: 0.01 },
    { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01 },
  ] },
];

export interface FxState { on: boolean; params: Record<string, number> }
export type FxChain = Record<FxId, FxState>;

const DEFAULTS: Record<FxId, Record<string, number>> = {
  pitch: { semi: 0 },
  vocoder: { note: 48, chord: 2, bands: 16, hiss: 0.5, mix: 1 },
  robot: { freq: 150, mix: 0.8 },
  drive: { amount: 0.4, mix: 0.7 },
  filter: { kind: 0, cutoff: 2500, q: 1.5, wobble: 0, rate: 1.5 },
  chorus: { rate: 0.8, depth: 0.5, mix: 0.5 },
  delay: { time: 320, feedback: 0.4, mix: 0.3 },
  reverb: { size: 0.6, damp: 0.4, mix: 0.3 },
};

export function defaultChain(): FxChain {
  const c = {} as FxChain;
  for (const s of FX) c[s.id] = { on: false, params: { ...DEFAULTS[s.id] } };
  return c;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Every parameter forced into its range, missing ones filled from the defaults; a chain from anywhere is safe to render. */
export function sanitize(chain: Partial<Record<FxId, Partial<FxState>>>): FxChain {
  const out = defaultChain();
  for (const s of FX) {
    const c = chain[s.id];
    if (!c) continue;
    out[s.id].on = !!c.on;
    for (const p of s.params) {
      const v = c.params?.[p.key];
      if (typeof v === 'number' && Number.isFinite(v)) out[s.id].params[p.key] = clamp(v, p.min, p.max);
    }
  }
  return out;
}

export interface VocalPreset { id: string; name: string; chain: Partial<Record<FxId, { on: boolean; params?: Record<string, number> }>> }

const withParams = (on: boolean, params: Record<string, number> = {}): FxState => ({ on, params });
export const VOCAL_PRESETS: VocalPreset[] = [
  { id: 'dry', name: 'Dry', chain: {} },
  { id: 'vocoder', name: 'Vocoder', chain: { vocoder: withParams(true), reverb: withParams(true, { size: 0.5, mix: 0.2 }) } },
  { id: 'choir', name: 'Robot choir', chain: { vocoder: withParams(true, { chord: 3, note: 55, bands: 24, mix: 0.9 }), chorus: withParams(true, { mix: 0.6 }), reverb: withParams(true, { size: 0.85, mix: 0.4 }) } },
  { id: 'robot', name: 'Robot', chain: { robot: withParams(true, { freq: 90, mix: 1 }), drive: withParams(true, { amount: 0.3, mix: 0.5 }) } },
  { id: 'radio', name: 'Radio', chain: { filter: withParams(true, { kind: 2, cutoff: 1800, q: 1.2 }), drive: withParams(true, { amount: 0.55, mix: 0.8 }) } },
  { id: 'wobble', name: 'Wobble', chain: { filter: withParams(true, { kind: 0, cutoff: 1400, q: 5, wobble: 0.8, rate: 2 }), delay: withParams(true, { time: 375, feedback: 0.45, mix: 0.3 }) } },
  { id: 'cathedral', name: 'Cathedral', chain: { reverb: withParams(true, { size: 1, damp: 0.3, mix: 0.55 }), delay: withParams(true, { time: 480, feedback: 0.35, mix: 0.2 }) } },
  { id: 'chipmunk', name: 'Chipmunk', chain: { pitch: withParams(true, { semi: 7 }), chorus: withParams(true) } },
  { id: 'deep', name: 'Deep', chain: { pitch: withParams(true, { semi: -6 }), drive: withParams(true, { amount: 0.25, mix: 0.4 }) } },
];

export function applyPreset(p: VocalPreset): FxChain {
  const base = defaultChain();
  for (const s of FX) {
    const c = p.chain[s.id];
    if (c) base[s.id] = { on: c.on, params: { ...base[s.id].params, ...(c.params ?? {}) } };
  }
  return sanitize(base);
}

// ---------- building blocks ----------

type BiquadKind = 'lp' | 'hp' | 'bp';

/** RBJ biquad (direct form I). `bp` has 0 dB gain at the centre. */
export class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  constructor(kind: BiquadKind, freq: number, q: number, private sr: number) { this.set(kind, freq, q); }

  set(kind: BiquadKind, freq: number, q: number) {
    const f = clamp(freq, 10, this.sr * 0.45);
    const w = (2 * Math.PI * f) / this.sr;
    const cs = Math.cos(w);
    const alpha = Math.sin(w) / (2 * Math.max(0.1, q));
    let b0: number, b1: number, b2: number;
    if (kind === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
    else if (kind === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
    else { b0 = alpha; b1 = 0; b2 = -alpha; }
    const a0 = 1 + alpha;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = (-2 * cs) / a0; this.a2 = (1 - alpha) / a0;
  }

  process(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

export function rms(x: Float32Array): number {
  if (!x.length) return 0;
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  return Math.sqrt(s / x.length);
}

export function peak(x: Float32Array): number {
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  return m;
}

const mixDW = (dry: Float32Array, wet: Float32Array, mix: number): Float32Array => {
  const out = new Float32Array(dry.length);
  for (let i = 0; i < out.length; i++) out[i] = dry[i] * (1 - mix) + wet[i] * mix;
  return out;
};

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

// ---------- effects ----------

/** Resample by `semi` semitones (linear interpolation). Length changes by the same ratio. */
export function pitchShift(x: Float32Array, semi: number): Float32Array {
  if (!semi) return x;
  const ratio = 2 ** (semi / 12);
  const n = Math.max(1, Math.floor((x.length - 1) / ratio));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * ratio;
    const k = Math.floor(p);
    const f = p - k;
    out[i] = x[k] * (1 - f) + (x[k + 1] ?? x[k]) * f;
  }
  return out;
}

/** Band-limited-ish saw: additive would be slow, so a naive saw through the band filters does the job (the bands are what shapes it). */
function carrier(n: number, sr: number, root: number, chord: number, seed: number): Float32Array {
  const out = new Float32Array(n);
  const rnd = mulberry32(seed);
  const notes = CHORD_NOTES[Math.round(clamp(chord, 0, 3))];
  const voices: { inc: number; ph: number }[] = [];
  for (const o of notes) {
    // two slightly detuned saws per note: a fuller, choir-like carrier
    for (const cents of [-6, 6]) voices.push({ inc: (midiHz(root + o) * 2 ** (cents / 1200)) / sr, ph: rnd() });
  }
  const g = 1 / voices.length;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const v of voices) {
      s += 2 * v.ph - 1;
      v.ph += v.inc;
      if (v.ph >= 1) v.ph -= 1;
    }
    out[i] = s * g;
  }
  return out;
}

export function vocode(x: Float32Array, sr: number, p: { note: number; chord: number; bands: number; hiss: number; mix: number }, seed = 1): Float32Array {
  const n = x.length;
  const bands = Math.round(clamp(p.bands, 4, 40));
  const lo = 120;
  const hi = Math.min(7500, sr * 0.4);
  const car = carrier(n, sr, p.note, p.chord, seed);
  const out = new Float32Array(n);
  // a quarter-octave-ish spacing; Q follows the band count so neighbours overlap a little
  const ratio = (hi / lo) ** (1 / bands);
  const q = clamp(Math.sqrt(ratio) / (ratio - 1), 1.2, 12);
  const attack = 1 - Math.exp(-1 / (0.003 * sr));
  const release = 1 - Math.exp(-1 / (0.02 * sr));
  for (let b = 0; b < bands; b++) {
    const f = lo * ratio ** (b + 0.5);
    const m1 = new Biquad('bp', f, q, sr);
    const m2 = new Biquad('bp', f, q, sr);
    const c1 = new Biquad('bp', f, q, sr);
    const c2 = new Biquad('bp', f, q, sr);
    let env = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(m2.process(m1.process(x[i])));
      env += (a > env ? attack : release) * (a - env);
      out[i] += c2.process(c1.process(car[i])) * env;
    }
  }
  // consonants have no pitch: let the top of the voice through as noise, shaped by its own envelope
  if (p.hiss > 0) {
    const rnd = mulberry32(seed + 7);
    const mh = new Biquad('hp', 4500, 0.7, sr);
    const nh = new Biquad('hp', 4500, 0.7, sr);
    let env = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(mh.process(x[i]));
      env += (a > env ? attack : release) * (a - env);
      out[i] += nh.process(rnd() * 2 - 1) * env * p.hiss * 2;
    }
  }
  // the carrier's level is arbitrary: bring the result back to the voice's own loudness
  const r = rms(out);
  const target = rms(x);
  if (r > 1e-9) {
    const g = Math.min(30, target / r);
    for (let i = 0; i < n; i++) out[i] *= g;
  }
  return mixDW(x, out, clamp(p.mix, 0, 1));
}

export function ringMod(x: Float32Array, sr: number, p: { freq: number; mix: number }): Float32Array {
  const wet = new Float32Array(x.length);
  const inc = (2 * Math.PI * p.freq) / sr;
  for (let i = 0; i < x.length; i++) wet[i] = x[i] * Math.sin(inc * i);
  // the product of two signals is quieter than either: restore the level
  const r = rms(wet);
  if (r > 1e-9) { const g = Math.min(8, rms(x) / r); for (let i = 0; i < wet.length; i++) wet[i] *= g; }
  return mixDW(x, wet, clamp(p.mix, 0, 1));
}

export function drive(x: Float32Array, p: { amount: number; mix: number }): Float32Array {
  const k = 1 + p.amount * 14;
  const norm = 1 / Math.tanh(k);
  const wet = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) wet[i] = Math.tanh(x[i] * k) * norm;
  // saturation raises the level: match the input's
  const r = rms(wet);
  if (r > 1e-9) { const g = Math.min(2, rms(x) / r); for (let i = 0; i < wet.length; i++) wet[i] *= g; }
  return mixDW(x, wet, clamp(p.mix, 0, 1));
}

export function filter(x: Float32Array, sr: number, p: { kind: number; cutoff: number; q: number; wobble: number; rate: number }): Float32Array {
  const kind: BiquadKind = (['lp', 'hp', 'bp'] as const)[Math.round(clamp(p.kind, 0, 2))];
  const f = new Biquad(kind, p.cutoff, p.q, sr);
  const out = new Float32Array(x.length);
  const BLOCK = 32;
  for (let i = 0; i < x.length; i++) {
    if (p.wobble > 0 && i % BLOCK === 0) {
      // the LFO swings the cutoff up to ±2 octaves
      const oct = Math.sin((2 * Math.PI * p.rate * i) / sr) * p.wobble * 2;
      f.set(kind, p.cutoff * 2 ** oct, p.q);
    }
    out[i] = f.process(x[i]);
  }
  return out;
}

export function chorus(x: Float32Array, sr: number, p: { rate: number; depth: number; mix: number }): Float32Array {
  const base = 0.018 * sr;
  const swing = (0.002 + 0.008 * p.depth) * sr;
  const size = Math.ceil(base + swing) + 4;
  const buf = new Float32Array(size);
  const wet = new Float32Array(x.length);
  let w = 0;
  for (let i = 0; i < x.length; i++) {
    buf[w] = x[i];
    const d = base + Math.sin((2 * Math.PI * p.rate * i) / sr) * swing;
    let r = w - d;
    if (r < 0) r += size;
    const k = Math.floor(r);
    const fr = r - k;
    wet[i] = buf[k % size] * (1 - fr) + buf[(k + 1) % size] * fr;
    w = (w + 1) % size;
  }
  return mixDW(x, wet, clamp(p.mix, 0, 1));
}

export function echo(x: Float32Array, sr: number, p: { time: number; feedback: number; mix: number }): Float32Array {
  const d = Math.max(1, Math.round((p.time / 1000) * sr));
  const buf = new Float32Array(d);
  const wet = new Float32Array(x.length);
  let w = 0;
  for (let i = 0; i < x.length; i++) {
    const delayed = buf[w];
    wet[i] = delayed;
    buf[w] = x[i] + delayed * p.feedback;
    w = (w + 1) % d;
  }
  // dry stays at full level: an echo adds repeats, it does not take the voice away
  const out = new Float32Array(x.length);
  for (let i = 0; i < out.length; i++) out[i] = x[i] + wet[i] * p.mix;
  return out;
}

const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALLPASS = [556, 441, 341, 225];
const SPREAD = 23;

/** Freeverb: eight damped feedback combs into four all-passes, the right channel slightly detuned for width. */
export function reverb(x: Float32Array, sr: number, p: { size: number; damp: number; mix: number }): [Float32Array, Float32Array] {
  const scale = sr / 44100;
  const feedback = 0.7 + clamp(p.size, 0, 1) * 0.28;
  const damp = clamp(p.damp, 0, 1) * 0.4;
  const mix = clamp(p.mix, 0, 1);
  const run = (spread: number): Float32Array => {
    const combs = COMBS.map((c) => ({ buf: new Float32Array(Math.round((c + spread) * scale)), i: 0, store: 0 }));
    const aps = ALLPASS.map((c) => ({ buf: new Float32Array(Math.round((c + spread) * scale)), i: 0 }));
    const out = new Float32Array(x.length);
    for (let n = 0; n < x.length; n++) {
      const input = x[n] * 0.015;
      let s = 0;
      for (const c of combs) {
        const y = c.buf[c.i];
        c.store = y * (1 - damp) + c.store * damp;
        c.buf[c.i] = input + c.store * feedback;
        c.i = (c.i + 1) % c.buf.length;
        s += y;
      }
      for (const a of aps) {
        const b = a.buf[a.i];
        const y = -s + b;
        a.buf[a.i] = s + b * 0.5;
        a.i = (a.i + 1) % a.buf.length;
        s = y;
      }
      out[n] = s * 3;
    }
    return out;
  };
  const l = run(0);
  const r = run(SPREAD);
  const L = new Float32Array(x.length);
  const R = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    L[i] = x[i] * (1 - mix * 0.5) + l[i] * mix * 2;
    R[i] = x[i] * (1 - mix * 0.5) + r[i] * mix * 2;
  }
  return [L, R];
}

// ---------- the chain ----------

export const MAX_TAIL = 6;

/** Seconds of silence to add so an echo or reverb can ring out. */
export function tailSeconds(chain: FxChain): number {
  let t = 0;
  if (chain.delay.on) {
    const fb = clamp(chain.delay.params.feedback, 0, 0.9);
    const repeats = fb < 0.02 ? 1 : Math.ceil(Math.log(0.01) / Math.log(fb));
    t += Math.min(4, (chain.delay.params.time / 1000) * Math.min(repeats, 12));
  }
  if (chain.reverb.on) t += 0.5 + chain.reverb.params.size * 2.5;
  return Math.min(MAX_TAIL, t);
}

/**
 * Run the whole chain over a mono take. Returns two equal-length channels at -1 dBFS peak, so what comes out is
 * always a usable sample, whatever the settings. Effects that are off are skipped.
 */
export function renderVocal(input: Float32Array, sr: number, chainIn: Partial<Record<FxId, Partial<FxState>>>): [Float32Array, Float32Array] {
  const chain = sanitize(chainIn);
  let x: Float32Array = input;
  if (chain.pitch.on && chain.pitch.params.semi) x = pitchShift(x, chain.pitch.params.semi);
  const tail = Math.round(tailSeconds(chain) * sr);
  if (tail) {
    const padded = new Float32Array(x.length + tail);
    padded.set(x);
    x = padded;
  }
  if (chain.vocoder.on) x = vocode(x, sr, chain.vocoder.params as never);
  if (chain.robot.on) x = ringMod(x, sr, chain.robot.params as never);
  if (chain.drive.on) x = drive(x, chain.drive.params as never);
  if (chain.filter.on) x = filter(x, sr, chain.filter.params as never);
  if (chain.chorus.on) x = chorus(x, sr, chain.chorus.params as never);
  if (chain.delay.on) x = echo(x, sr, chain.delay.params as never);
  let out: [Float32Array, Float32Array] = [x, x];
  if (chain.reverb.on) out = reverb(x, sr, chain.reverb.params as never);
  else out = [x, Float32Array.from(x)];
  const pk = Math.max(peak(out[0]), peak(out[1]));
  if (pk > 1e-6) {
    const g = 0.89 / pk; // -1 dBFS
    for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] *= g;
  }
  return out;
}
