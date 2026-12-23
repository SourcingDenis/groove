import type { KickCfg, NoiseCfg } from '../presets';

/**
 * The modelled drums: each hit is computed sample by sample into a short buffer and then only played back.
 * That allows what a graph of ready-made nodes does not (a two-stage pitch drop, a drive that depends on the
 * hit, hands that are never quite together) and costs a phone one buffer source per hit.
 * Pure maths: no audio context, so it is tested in Node.
 */
export type DrumCfg = KickCfg | NoiseCfg;

/** A harder hit is not only louder but brighter and snappier: this many versions between soft and hard. */
export const VEL_LAYERS = 5;
/** Takes of every layer, played in turn, so that repeats are never the same sample twice. */
export const VARIANTS = 4;
/** A cymbal is twenty times as long as a hat, and seldom hit twice running. */
export const takesOf = (c: DrumCfg) => (c.kind === 'hat' && c.type === 3 ? 1 : VARIANTS);

/** Which layer a velocity plays, 0 (soft) .. VEL_LAYERS - 1 (hard). */
export const velLayer = (vel: number) => Math.min(VEL_LAYERS - 1, Math.max(0, Math.round(vel * (VEL_LAYERS - 1))));

const TAU = Math.PI * 2;
/** An envelope is this many nepers down (about -45 dB) after its `decay`. */
const FALL = 5.2;
/** Seconds rendered per second of decay: no longer than `ringSeconds` (presets.ts) promises. */
const LENGTH = 1.2;

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RBJ biquad, one channel. */
function biquad(type: 'lp' | 'hp' | 'bp', freq: number, q: number, sr: number) {
  const w = TAU * Math.min(freq, sr * 0.45) / sr;
  const c = Math.cos(w);
  const al = Math.sin(w) / (2 * q);
  const b1 = type === 'lp' ? 1 - c : type === 'hp' ? -(1 + c) : 0;
  const b0 = type === 'bp' ? al : Math.abs(b1) / 2;
  const b2 = type === 'bp' ? -al : b0;
  const a0 = 1 + al;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x: number) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - al) * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/** Band-limited square: a naive one at these pitches folds back into audible whistles. */
function square(freq: number, phase: number, sr: number) {
  const dt = freq / sr;
  let p = phase;
  const blep = (t: number) => {
    if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
    if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
    return 0;
  };
  return () => {
    const y = (p < 0.5 ? 1 : -1) + blep(p) - blep((p + 0.5) % 1);
    p = (p + dt) % 1;
    return y;
  };
}

function kick(c: KickCfg, decay: number, vel: number, rnd: () => number, sr: number, out: Float32Array) {
  const f0 = 440 * Math.pow(2, (c.base - 69) / 12) * (1 + (rnd() - 0.5) * 0.004);
  // the drop has two stages: a snap in the first milliseconds, then a slower sag into the note
  const drop = (c.octaves - 1) * (0.6 + 0.4 * vel) * (1 + (rnd() - 0.5) * 0.04);
  const fast = c.pitchDecay * 0.3;
  const slow = c.pitchDecay * 1.5;
  const drive = 0.6 + (c.drive ?? 0) * 5 * (0.5 + 0.5 * vel);
  const bias = 0.12; // a little asymmetry gives even harmonics: the note is heard on small speakers
  const rest = Math.tanh(bias * drive);
  const click = (c.click ?? 0) * Math.pow(vel, 1.3);
  const hp = biquad('hp', 1800, 0.7, sr);
  const lp = biquad('lp', 5000 + 7000 * vel, 0.7, sr);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    phase += (f0 * (1 + drop * (0.72 * Math.exp(-t / fast) + 0.28 * Math.exp(-t / slow)))) / sr;
    const x = c.wave === 'sine' ? Math.sin(TAU * phase) : (2 / Math.PI) * Math.asin(Math.sin(TAU * phase));
    const body = x * Math.exp((-FALL * t) / decay) * Math.min(1, t / 0.0006);
    const tick = click > 0 && t < 0.03 ? lp(hp((rnd() * 2 - 1) * Math.exp(-t / 0.0022) + Math.exp(-t / 0.0004))) : 0;
    out[i] = Math.tanh(drive * (body + bias)) - rest + tick * click * 1.6;
  }
}

function snare(c: NoiseCfg, decay: number, vel: number, rnd: () => number, sr: number, out: Float32Array) {
  const f = Math.max(60, c.body ?? 0) * (1 + (rnd() - 0.5) * 0.012);
  const shell = (c.body ?? 0) >= 60 ? 1 : 0;
  const wires = c.wires ?? 0.5;
  const hp = biquad('hp', c.hp * (0.9 + rnd() * 0.2), 0.7, sr);
  const lp = biquad('lp', 5000 + 10000 * vel * vel, 0.6, sr);
  const strike = biquad('bp', 2600, 0.8, sr);
  const shellFall = 0.05 + decay * 0.35;
  // a soft hit hardly rattles the wires
  const wireLevel = wires * (0.55 + 0.45 * vel) * 1.7;
  const wireFall = decay * (0.8 + 0.2 * vel) * (0.96 + rnd() * 0.08);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const bend = 1 + (0.25 + 0.55 * vel) * Math.exp(-t / 0.008); // the skin is tighter while it is struck
    p1 += (f * bend) / sr;
    p2 += (f * 1.78 * bend) / sr; // the shell's second mode, gone sooner
    const tone = Math.sin(TAU * p1) * Math.exp((-FALL * t) / (shellFall * 1.5)) + 0.6 * Math.sin(TAU * p2) * Math.exp((-FALL * t) / shellFall);
    const n = rnd() * 2 - 1;
    const wire = lp(hp(n)) * (0.55 * Math.exp((-FALL * t) / (wireFall * 0.3)) + 0.45 * Math.exp((-FALL * t) / wireFall));
    const hit = strike(n) * Math.exp(-t / 0.003) * vel;
    out[i] = Math.tanh(1.4 * (shell * tone * (1.15 - wires) + wire * wireLevel + hit * 0.7)) * Math.min(1, t / 0.0003);
  }
}

function clap(c: NoiseCfg, decay: number, vel: number, rnd: () => number, sr: number, out: Float32Array) {
  const hands = Math.max(2, Math.round(c.bursts ?? 4));
  const at = Array.from({ length: hands }, (_, k) => k * 0.0098 + (k ? (rnd() - 0.5) * 0.004 : 0));
  const loud = at.map((_, k) => (k === hands - 1 ? 1 : 0.65 + rnd() * 0.3));
  const last = at[hands - 1];
  const mid = biquad('bp', c.hp * 1.1 * (0.96 + rnd() * 0.08), 1.6, sr);
  const air = biquad('bp', c.hp * 2.6, 0.8, sr);
  const lp = biquad('lp', 4500 + 9000 * vel, 0.7, sr);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    let env = 0;
    for (let k = 0; k < hands; k++) {
      const d = t - at[k];
      if (d >= 0) env = Math.max(env, loud[k] * Math.exp(-d / (k === hands - 1 ? 0.012 : 0.0032)));
    }
    // the room after the hands
    if (t > last) env += 0.3 * Math.exp((-FALL * (t - last)) / decay);
    const n = rnd() * 2 - 1;
    out[i] = Math.tanh(2 * lp(mid(n) + 0.45 * vel * air(n)) * env);
  }
}

/** A tom or a conga: a skin that drops in pitch, a second mode above it, and a stick or a hand. */
function tom(c: NoiseCfg, decay: number, vel: number, rnd: () => number, sr: number, out: Float32Array) {
  const f = Math.max(60, c.body ?? 110) * (1 + (rnd() - 0.5) * 0.01);
  const bp = biquad('bp', c.hp, 0.8, sr);
  const slap = c.wires ?? 0.1;
  let p1 = 0, p2 = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const bend = 1 + (0.12 + 0.3 * vel) * Math.exp(-t / 0.035);
    p1 += (f * bend) / sr;
    p2 += (f * 1.59 * bend) / sr;
    const skin = Math.sin(TAU * p1) * Math.exp((-FALL * t) / decay) + 0.35 * vel * Math.sin(TAU * p2) * Math.exp((-FALL * t) / (decay * 0.4));
    const n = bp(rnd() * 2 - 1);
    out[i] = Math.tanh(1.3 * (skin + n * slap * 5 * (vel * Math.exp(-t / 0.006) + 0.12 * Math.exp((-FALL * t) / (decay * 0.5))))) * Math.min(1, t / 0.0006);
  }
}

/** Beads: noise that swells for a moment before it stops, and rattles a little. */
function shaker(c: NoiseCfg, decay: number, vel: number, rnd: () => number, sr: number, out: Float32Array) {
  const hp = biquad('hp', c.hp, 0.8, sr);
  const lp = biquad('lp', 9000 + 6000 * vel, 0.7, sr);
  const swell = 0.022 - 0.014 * vel;
  let grain = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    if (rnd() < 900 / sr) grain = 1;
    grain *= 0.992;
    const env = t < swell ? (t / swell) ** 2 : Math.exp((-FALL * (t - swell)) / decay);
    out[i] = lp(hp((rnd() * 2 - 1) * (0.45 + 0.9 * grain))) * env;
  }
}

/** Two squares a rough fifth apart through a narrow filter. */
function cowbell(c: NoiseCfg, decay: number, vel: number, rnd: () => number, sr: number, out: Float32Array) {
  const tune = 1 + (rnd() - 0.5) * 0.004;
  const a = square(540 * tune, rnd(), sr), b = square(800 * tune, rnd(), sr);
  const bp = biquad('bp', 1100 + 500 * vel, 0.7, sr);
  const hp = biquad('hp', 500, 0.7, sr);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    out[i] = Math.tanh(1.5 * hp(bp(a() + b()))) * (0.55 * Math.exp(-t / 0.012) + 0.45 * Math.exp((-FALL * t) / decay)) * Math.min(1, t / 0.0004);
  }
}

/** A ride (`metal` 1: a stick's ping over a quiet wash) or a crash (all wash, and it opens after the hit). */
function cymbal(c: NoiseCfg, decay: number, vel: number, rnd: () => number, sr: number, out: Float32Array) {
  const ride = (c.metal ?? 0) >= 0.5;
  const osc = [1, 1.483, 1.932, 2.546, 2.63, 3.897].map((r) => square(317 * r * (1 + (rnd() - 0.5) * 0.004), rnd(), sr));
  const hp1 = biquad('hp', c.hp, 0.7, sr), hp2 = biquad('hp', c.hp * 0.7, 0.7, sr);
  const lp = biquad('lp', 9000 + 8000 * vel, 0.6, sr);
  const dark = biquad('lp', 5200, 0.6, sr);
  const ping = [3140, 4710, 6890].map((f) => (TAU * f * (1 + (rnd() - 0.5) * 0.006)) / sr);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const [a, b, d, e, f, g] = osc.map((o) => o());
    const ring = (a * d + b * e + f * g) / 3 + 0.4 * (a * g + b * f) / 2;
    const x = hp2(hp1(ring * 0.9 + (rnd() * 2 - 1) * (ride ? 0.35 : 0.7)));
    // the top goes first: what is left after a second is the dark part
    const wash = lp(x) * Math.exp((-FALL * t) / (decay * 0.45)) + dark(x) * 0.8 * Math.exp((-FALL * t) / decay);
    const bell = ride ? ping.reduce((s, w, k) => s + (Math.sin(w * i) * Math.exp((-FALL * t) / (decay * (0.4 - 0.1 * k)))) * (k ? 0.25 + 0.5 * vel : 1 - 0.3 * vel), 0) : 0;
    out[i] = (ride ? wash * 0.55 + bell * 0.22 : wash * Math.min(1, 0.6 + t / 0.03)) * Math.min(1, t / 0.0003);
  }
}

/** The 808's six oscillators (Hz). */
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];

function hat(c: NoiseCfg, decay: number, vel: number, rnd: () => number, sr: number, out: Float32Array) {
  const metal = (c.metal ?? 0) >= 0.5;
  const spread = (metal ? 1 : 1.37) * (1 + (rnd() - 0.5) * 0.006);
  const osc = METAL.map((f) => square(f * spread, rnd(), sr));
  const body = biquad('bp', metal ? 7100 : 8800, metal ? 0.9 : 0.6, sr);
  const hp1 = biquad('hp', c.hp, 0.8, sr);
  const hp2 = biquad('hp', c.hp * 0.8, 0.7, sr);
  const lp = biquad('lp', 7000 + 11000 * vel, 0.7, sr);
  const noise = metal ? 0.12 : 0.6;
  const fall = decay * (0.75 + 0.25 * vel) * (0.95 + rnd() * 0.1);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const [a, b, d, e, f, g] = osc.map((o) => o());
    // the sum rings like the machine; the products between pairs fill the gaps like a real cymbal
    const ring = (a + b + d + e + f + g) / 6 + (metal ? 0.25 : 0.6) * (a * g + b * f + d * e) / 3;
    const n = rnd() * 2 - 1;
    const x = lp(hp2(hp1(body(ring) + noise * n)));
    const stick = 0.5 * vel * Math.exp(-t / 0.0025);
    out[i] = x * (stick + Math.exp((-FALL * t) / fall)) * Math.min(1, t / 0.0002);
  }
}

/**
 * One hit as samples, peak 1 (times the patch's `gain`): the player scales it by the velocity.
 * `stretch` is the decay macro (1 = as designed), `layer` 0..VEL_LAYERS-1, `variant` 0..VARIANTS-1.
 */
export function renderDrum(c: DrumCfg, stretch: number, layer: number, variant: number, sr: number): Float32Array {
  const decay = c.decay * stretch;
  const out = new Float32Array(Math.ceil((decay * LENGTH + 0.06) * sr));
  const rnd = prng(layer * 131 + variant * 7919 + 17);
  const vel = layer / (VEL_LAYERS - 1);
  if (c.kind === 'kick') kick(c, decay, vel, rnd, sr, out);
  else if (c.kind === 'snare' && c.type === 1) tom(c, decay, vel, rnd, sr, out);
  else if (c.kind === 'hat' && c.type) (c.type === 1 ? shaker : c.type === 2 ? cowbell : cymbal)(c, decay, vel, rnd, sr, out);
  else if (c.kind === 'hat') hat(c, decay, vel, rnd, sr, out);
  else if ((c.bursts ?? 0) >= 2) clap(c, decay, vel, rnd, sr, out);
  else snare(c, decay, vel, rnd, sr, out);
  // no offset left over from the asymmetric drive, a rounded end, an even level
  let sum = 0;
  for (const x of out) sum += x;
  const dc = c.kind === 'kick' ? 0 : sum / out.length;
  const tail = Math.min(out.length, Math.round(0.012 * sr));
  let peak = 1e-6;
  for (let i = 0; i < out.length; i++) {
    out[i] = (out[i] - dc) * Math.min(1, (out.length - 1 - i) / tail);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const g = (c.gain ?? 1) / peak;
  for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
}
