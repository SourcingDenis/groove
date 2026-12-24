import { emptyStep, type Project, type Step } from '../model';
import type { SliceHit } from '../store/store';
import { addTrack, MAX_TRACKS } from '../tracks';
import { onsets } from './analysis';
import { mulberry32 } from './generate';
import { drive } from './vocalfx';
import { finish, read, through } from './word';

/**
 * The chopper: sixteen small sounds out of one recording, each a crop of it put through one treatment, and rhythms that
 * weave them between the hits that are there. Pure maths on samples, tested in Node; the screen is ui/Chopper.svelte.
 */

export const PADS = 16;
/** Only this much of a long recording is chopped: more can't be aimed at with a finger. */
export const MAX_SOURCE = 15;
/** The shortest crop, in seconds. */
export const MIN_CROP = 0.015;
/** The longest crop: past it a sound is a phrase, not a chop. */
export const MAX_CROP = 1.5;

export type ChopFx = 'plain' | 'tick' | 'hiss' | 'drop' | 'rise' | 'back' | 'stutter' | 'metal' | 'crush' | 'echo';
export const CHOP_FX: { id: ChopFx; label: string }[] = [
  { id: 'plain', label: 'As it is' }, { id: 'tick', label: 'Tick' }, { id: 'hiss', label: 'Hiss' }, { id: 'drop', label: 'Falling' }, { id: 'rise', label: 'Rising' },
  { id: 'back', label: 'Backwards' }, { id: 'stutter', label: 'Stutter' }, { id: 'metal', label: 'Metal' }, { id: 'crush', label: 'Crushed' }, { id: 'echo', label: 'Echo' },
];

/** `from` and `to` are parts of the whole recording (0..1), `pitch` is in semitones. */
export interface Chop { from: number; to: number; fx: ChopFx; pitch: number }

/** What the sixteen pads are, a row of four each: ticks, hits, textures, long ones. [treatment, crop in seconds, lowest and highest pitch] */
const RECIPE: [ChopFx, number, number, number][] = [
  ['tick', 0.05, 0, 5], ['hiss', 0.06, 0, 4], ['tick', 0.05, 7, 14], ['hiss', 0.12, 5, 10],
  ['drop', 0.12, -9, -3], ['plain', 0.09, -2, 3], ['drop', 0.12, 1, 7], ['metal', 0.1, 0, 7],
  ['crush', 0.16, -7, 2], ['stutter', 0.05, 0, 7], ['echo', 0.07, 3, 12], ['crush', 0.09, 5, 12],
  ['back', 0.35, -5, 0], ['rise', 0.25, -5, 3], ['plain', 0.35, -7, 4], ['back', 0.22, 5, 12],
];

export function clampChop(c: Chop, seconds: number): Chop {
  const min = Math.min(1, MIN_CROP / Math.max(seconds, 1e-3)), max = Math.max(min, Math.min(1, MAX_CROP / Math.max(seconds, 1e-3)));
  const from = Math.min(1 - min, Math.max(0, c.from));
  return { ...c, from, to: Math.min(1, from + max, Math.max(from + min, c.to)), pitch: Math.min(24, Math.max(-24, Math.round(c.pitch))) };
}

/** Sixteen chops from all over `span` of the recording. A pad with something in `keep` stays as it is. */
export function chopSet(x: Float32Array, sr: number, span: [number, number], seed: number, keep: (Chop | null)[] = []): Chop[] {
  const rng = mulberry32(seed);
  const len = x.length / sr;
  const [a, b] = [span[0] * len, span[1] * len];
  const loud = (at: number, s: number) => {
    let sum = 0, n = 0;
    for (let i = Math.floor(at * sr); i < Math.min(x.length, (at + s) * sr); i += 2) { sum += x[i] * x[i]; n++; }
    return Math.sqrt(sum / Math.max(1, n));
  };
  let top = 0;
  for (let t = a; t < b; t += 0.03) top = Math.max(top, loud(t, 0.03));
  const starts = onsets(x, sr).filter((t) => t >= a && t < b);
  const taken: number[] = [];
  return RECIPE.map(([fx, crop, lo, hi], i) => {
    const kept = keep[i];
    const s = Math.min(crop * (0.75 + 0.5 * rng()), b - a);
    const pitch = Math.round(lo + rng() * (hi - lo));
    // some begin where a sound begins, the rest anywhere it is loud; of several tries, the one furthest from the others
    let best = a, score = -Infinity;
    for (let k = 0; k < 10; k++) {
      const at = Math.min(b - s, Math.max(a, starts.length && rng() < 0.35 ? starts[Math.floor(rng() * starts.length)] - 0.003 : a + rng() * (b - a - s)));
      const near = taken.reduce((m, t) => Math.min(m, Math.abs(t - at)), 0.25);
      const v = Math.min(1, loud(at, s) / Math.max(top * 0.35, 1e-6)) + near * 2;
      if (v > score) { score = v; best = at; }
    }
    if (kept) return kept;
    taken.push(best);
    return clampChop({ from: best / len, to: (best + s) / len, fx, pitch }, len);
  });
}

/** One pad's sound. All of them come out about as loud as each other, whatever part of the recording they are. */
export function renderChop(x: Float32Array, sr: number, c: Chop): Float32Array<ArrayBuffer> {
  const a = Math.floor(c.from * x.length);
  const seg = finish(new Float32Array(x.subarray(a, Math.max(a + 2, Math.floor(c.to * x.length)))), sr, 0.001, 0.004);
  const rate = 2 ** (c.pitch / 12);
  const own = seg.length / sr / rate;
  /** the crop there and back again for as long as it is needed, so that it never jumps */
  const swing = (pos: number) => { const n = seg.length - 1, p = pos % (2 * n); return read(seg, p < n ? p : 2 * n - p); };
  const make = (seconds: number, f: (t: number, i: number) => number) => {
    const out = new Float32Array(Math.max(2, Math.round(seconds * sr)));
    for (let i = 0; i < out.length; i++) out[i] = f(i / sr, i);
    return out;
  };
  /** the crop with its speed changing on the way */
  const bend = (seconds: number, speed: (t: number) => number, level: (t: number) => number) => {
    let pos = 0;
    return make(seconds, (t) => { const v = swing(pos) * level(t); pos += speed(t); return v; });
  };
  const rng = mulberry32(11);
  let y: Float32Array<ArrayBuffer>;
  switch (c.fx) {
    case 'plain': y = make(own, (_, i) => read(seg, i * rate)); break;
    case 'tick': y = through(make(0.06, (t, i) => swing(i * rate) * Math.exp(-t / 0.011)), sr, 'hp', Math.min(6000, 1400 * rate)); break;
    case 'hiss': {
      const ring = Math.min(0.12, Math.max(0.02, own * 0.6));
      y = through(make(ring * 4, (t, i) => swing(i * rate) * (rng() * 2 - 1) * Math.exp(-t / ring)), sr, 'hp', Math.min(9000, 3200 * rate), 0.8, 2);
      break;
    }
    case 'drop': y = bend(0.32, (t) => rate * (0.55 + 1.9 * Math.exp(-t / 0.035)), (t) => Math.exp(-t / 0.085)); break;
    case 'rise': { const s = Math.min(0.6, Math.max(0.2, own)); y = bend(s, (t) => rate * 0.6 * 4 ** (t / s), (t) => 0.15 + 0.85 * (t / s) ** 2); break; }
    case 'back': y = make(own, (_, i) => read(seg, seg.length - 1 - i * rate)); break;
    case 'stutter': {
      const s = Math.min(0.075, Math.max(0.03, own));
      y = make(s * 5, (t) => { const k = Math.min(4, Math.floor(t / s)), u = t - k * s; return swing(u * sr * rate * 2 ** (k / 12)) * Math.min(1, u / 0.002, (s - u) / 0.006) * (1 - k * 0.14); });
      break;
    }
    case 'metal': {
      // overtones that are not in tune with each other: that is what a bell or a pan is
      const f = 430 * rate;
      y = through(make(0.38, (t, i) => swing(i * rate) * (Math.sin(2 * Math.PI * f * t) + 0.8 * Math.sin(2 * Math.PI * f * 2.76 * t) + 0.6 * Math.sin(2 * Math.PI * f * 5.4 * t)) * Math.exp(-t / 0.085)), sr, 'hp', 350);
      break;
    }
    case 'crush': y = make(own, (_, i) => Math.round(read(seg, Math.floor(i / 9) * 9 * rate) * 7) / 7); break;
    case 'echo': {
      const s = Math.min(0.09, own), gap = 0.11;
      y = make(gap * 5, (t) => { const k = Math.min(4, Math.floor(t / gap)), u = t - k * gap; return u < s ? read(seg, u * sr * rate) * Math.min(1, u / 0.001, (s - u) / 0.006) * 0.6 ** k : 0; });
      break;
    }
  }
  finish(y, sr, 0, 0);
  // a chop that starts late sounds late
  if (c.fx !== 'back' && c.fx !== 'rise') {
    const first = Math.max(0, y.findIndex((v) => Math.abs(v) > 0.06) - Math.round(0.001 * sr));
    y = y.slice(first);
  }
  return level(y, sr);
}

/** The strongest 30 ms at the same power; what is all spikes is pressed first, or it could not get there. */
function level(x: Float32Array<ArrayBuffer>, sr: number): Float32Array<ArrayBuffer> {
  const WANT = 0.26, w = Math.round(0.03 * sr);
  const power = (y: Float32Array) => {
    let best = 0;
    for (let a = 0; a < y.length; a += w >> 1) { let s = 0; for (let i = a; i < Math.min(y.length, a + w); i++) s += y[i] * y[i]; best = Math.max(best, s / w); }
    return Math.sqrt(best);
  };
  let y = finish(x, sr, 0.0005, Math.min(0.02, x.length / sr / 4));
  for (let k = 0; k < 3 && power(y) < WANT; k++) y = finish(new Float32Array(drive(y, { amount: 0.22, mix: 1 })), sr, 0, 0.002);
  const g = Math.min(1, WANT / Math.max(power(y), 1e-6));
  for (let i = 0; i < y.length; i++) y[i] *= g;
  return y;
}

/** All pads in one sample, one after another, and the places between them: that is what a sampler track plays. */
export function bankOf(sounds: Float32Array[], sr: number): { x: Float32Array<ArrayBuffer>; cuts: number[] } {
  const gap = Math.round(0.012 * sr);
  const out = new Float32Array(sounds.reduce((n, s) => n + s.length + gap, 0));
  const cuts: number[] = [];
  let at = 0;
  sounds.forEach((s, i) => { if (i) cuts.push(at / out.length); out.set(s, at); at += s.length + gap; });
  return { x: out, cuts };
}

/** How much a step wants a small percussion on it: between the beats most, on kick and snare least. */
const PULL = [0.15, 0.55, 1, 0.95, 0.1, 0.6, 1, 0.9, 0.3, 0.6, 1, 1, 0.1, 0.65, 0.95, 0.85];

/**
 * A rhythm for one chop over a clip of `length` steps: short ones often, long ones seldom, always on steps nobody has in
 * `taken`. Two bars that differ by their ends, repeated.
 */
export function weave(seconds: number, length: number, taken: boolean[], seed: number): SliceHit[] {
  const rng = mulberry32(seed);
  const round = Math.min(32, length);
  // a step is free when it is free in every repeat
  const free = (s: number) => { for (let k = s; k < length; k += round) if (taken[k]) return false; return true; };
  const short = seconds < 0.13, long = seconds > 0.3;
  const pull = Array.from({ length: 16 }, (_, i) => PULL[i] * (0.35 + rng()));
  const pick = (bar: number, n: number, lean: number[]) => {
    const got: number[] = [];
    const order = lean.map((v, i) => [v, bar * 16 + i]).sort((p, q) => q[0] - p[0]);
    for (const [, s] of order) if (got.length < n && s < round && free(s) && got.every((g) => Math.abs(g - s) > (short ? 1 : 3))) got.push(s);
    return got;
  };
  const n = short ? 3 + Math.floor(rng() * 2) : 2;
  let steps: number[];
  if (long) steps = pick(round > 16 && rng() < 0.7 ? 1 : 0, 1, pull);
  else {
    steps = pick(0, n, pull);
    if (round > 16) steps.push(...pick(1, n, pull.map((v, i) => (i >= 10 ? v * (0.5 + rng()) : v))));
  }
  if (!steps.length) { const s = Array.from({ length: round }, (_, i) => i).filter(free); if (s.length) steps = [s[Math.floor(rng() * s.length)]]; }
  steps.sort((p, q) => p - q);
  const roll = short && rng() < 0.45 ? steps.at(-1) : -1;
  const hits = steps.map((step, i): SliceHit => ({ step, vel: Math.round((i % 2 ? 0.62 : 0.85) * (0.9 + 0.2 * rng()) * 100) / 100, ...(step === roll ? { ratchet: 2 } : {}) }));
  const out: SliceHit[] = [];
  for (let k = 0; k < length; k += round) for (const h of hits) if (h.step + k < length) out.push({ ...h, step: h.step + k });
  return out;
}

/** The bank's track of `from` in another project, its rhythm in every scene that is there in both, repeated or cut to the clip's length. */
export function carryBank(from: Project, track: number, to: Project): Project {
  const t = from.tracks[track];
  if (!t || to.tracks.length >= MAX_TRACKS) return to;
  const p = structuredClone(to);
  addTrack(p, 'sampler');
  const at = p.tracks.length - 1;
  p.tracks[at] = structuredClone(t);
  p.patterns.forEach((pt, i) => {
    const was = from.patterns[i];
    if (!was?.has[track]) return;
    const n = Math.min(was.length, was.trackLen[track] ?? was.length);
    pt.steps[at] = pt.steps[at].map((_, s): Step => (s < pt.length ? structuredClone(was.steps[track][s % n]) : emptyStep()));
    pt.has[at] = true;
  });
  return p;
}
