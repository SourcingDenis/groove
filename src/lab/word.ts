import { applyMix, hear, planMix, type Heard } from '../automix';
import { LENGTHS, type Project, type TrackKind } from '../model';
import { Store, type OwnSound } from '../store/store';
import { kitParts } from '../tracks';
import { hzToMidi, pitchTrack, yin } from './analysis';
import { mulberry32, type GenHit } from './generate';
import { soundStart } from './root';
import { starterProject, type Genre } from './starter';
import { Biquad, drive } from './vocalfx';

/**
 * One word, a whole track: a short recording is cut in two, and every instrument of a project is made out of one of
 * the two halves. Pure maths on samples and a pure project, so it is tested in Node; the screen is ui/WordTrack.svelte.
 */

/** Longer takes are cut to this many seconds: it is one word. */
export const MAX_WORD = 8;
/** A half can't be shorter than this many seconds. */
export const MIN_HALF = 0.04;

/** Where the word is in the take and where it is cut, as parts of the whole (0..1). */
export interface WordCut { from: number; cut: number; to: number }

/** Loudness every 5 ms, over 20 ms. */
function envelope(x: Float32Array, sr: number): { env: Float32Array; hop: number } {
  const hop = Math.max(1, Math.round(sr * 0.005));
  const env = new Float32Array(Math.max(1, Math.ceil(x.length / hop)));
  for (let i = 0; i < env.length; i++) {
    const a = Math.max(0, i * hop - hop), b = Math.min(x.length, i * hop + 3 * hop);
    let s = 0;
    for (let k = a; k < b; k++) s += x[k] * x[k];
    env[i] = Math.sqrt(s / Math.max(1, b - a));
  }
  return { env, hop };
}

/**
 * Finds the word and the place to cut it: where the sound opens up the most (the vowel after its consonants, or the
 * second syllable). The first tenth and the last quarter are left alone, so both halves have something in them.
 */
export function findWord(x: Float32Array, sr: number): WordCut {
  const { env, hop } = envelope(x, sr);
  const top = env.reduce((a, b) => Math.max(a, b), 0);
  if (top < 1e-4) return { from: 0, cut: 0.5, to: 1 };
  // the loudest place, and from there out to where it has been quiet for a while: a click before the word is not the word
  const quiet = top * 0.04;
  const gap = Math.round((0.25 * sr) / hop);
  const peak = env.indexOf(top);
  const reach = (dir: 1 | -1) => {
    let last = peak;
    for (let i = peak; i >= 0 && i < env.length && Math.abs(i - last) <= gap; i += dir) if (env[i] > quiet) last = i;
    return last;
  };
  const a = Math.max(0, reach(-1) - 2), b = Math.min(env.length, reach(1) + 4);
  const n = b - a;
  const w = Math.max(2, Math.round((0.03 * sr) / hop));
  let best = a + Math.round(n * 0.35), score = 0;
  const level = (i: number) => {
    let s = 0;
    for (let k = i; k < i + w; k++) s += env[Math.min(env.length - 1, Math.max(0, k))];
    return s / w + top * 0.03;
  };
  for (let i = a + Math.max(w, Math.round(n * 0.1)); i < a + n * 0.75; i++) {
    const after = level(i), rise = Math.log(after / level(i - w)) * Math.sqrt(after / top);
    if (rise > score) { score = rise; best = i; }
  }
  const at = (i: number) => Math.min(1, Math.max(0, (i * hop) / x.length));
  // to the very start of the sound: silence kept here would make every chop late
  let first = a * hop, high = 0;
  for (let i = first; i < Math.min(x.length, best * hop); i++) high = Math.max(high, Math.abs(x[i]));
  while (first < best * hop && Math.abs(x[first] ?? 0) < high * 0.06) first++;
  return clampCut({ from: Math.max(0, first - 0.003 * sr) / x.length, cut: at(best), to: at(b) }, x.length / sr);
}

/** Moves the three lines apart where they are too close. */
export function clampCut(c: WordCut, seconds: number): WordCut {
  const min = Math.min(0.5, MIN_HALF / Math.max(seconds, 1e-3));
  const from = Math.min(1 - 2 * min, Math.max(0, c.from));
  const to = Math.min(1, Math.max(from + 2 * min, c.to));
  return { from, to, cut: Math.min(to - min, Math.max(from + min, c.cut)) };
}

/** "groove" → "gr", "oove": what the two halves are called. A word with no consonants before its vowel is split in the middle. */
export function splitWord(word: string): [string, string] {
  const w = [...word.trim()];
  if (w.length < 2) return [w.join('') || '1', '2'];
  const v = w.findIndex((c) => /[aeiouyаеёиіїоуыэюяє]/i.test(c));
  const at = v > 0 ? v : Math.ceil(w.length / 2);
  return [w.slice(0, at).join(''), w.slice(at).join('')];
}

/** The two halves (or the whole word), at full level, with edges that do not click. */
export function piece(x: Float32Array, sr: number, from: number, to: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(x.subarray(Math.floor(from * x.length), Math.max(Math.floor(from * x.length) + 1, Math.floor(to * x.length))));
  return finish(out, sr, 0.001, 0.006);
}

export function finish(x: Float32Array<ArrayBuffer>, sr: number, fadeIn = 0.001, fadeOut = 0.01): Float32Array<ArrayBuffer> {
  const a = Math.min(x.length, Math.round(fadeIn * sr)), b = Math.min(x.length, Math.round(fadeOut * sr));
  for (let i = 0; i < a; i++) x[i] *= i / a;
  for (let i = 0; i < b; i++) x[x.length - 1 - i] *= i / b;
  let top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  if (top > 1e-5) for (let i = 0; i < x.length; i++) x[i] *= 0.89 / top;
  return x;
}

export const read = (x: Float32Array, pos: number): number => {
  const i = Math.floor(pos), f = pos - i;
  return (x[i] ?? 0) * (1 - f) + (x[i + 1] ?? 0) * f;
};

/** The note a sound without one is given: C3, where a voice would be. */
const GIVEN = 48;

/**
 * A half of a word as one long, level note: speech glides, an instrument must not. Its pitch is read, the sound is
 * played faster and slower so that the glide is gone, its loudness is evened out and its middle goes round for `seconds`.
 * A sound with no pitch (a hiss, a click) excites a string tuned to C3 instead.
 */
export function steady(x: Float32Array, sr: number, seconds: number): { x: Float32Array<ArrayBuffer>; root: number; pitched: boolean } {
  const level = finish(new Float32Array(x), sr, 0, 0);
  const hop = 256;
  const track = pitchTrack(level, sr, { hop, gate: 0.04 });
  const read1 = track.flatMap((f) => (f.midi === null ? [] : [f.midi])).sort((a, b) => a - b);
  let first = -1, last = -1;
  if (read1.length >= 3) {
    // the longest stretch with a pitch; a hole of three readings is still the same stretch
    let from = -1, hole = 0;
    track.forEach((f, i) => {
      if (f.midi !== null) { if (from < 0) from = i; hole = 0; if (i - from > last - first || first < 0) { first = from; last = i; } }
      else if (from >= 0 && ++hole > 3) from = -1;
    });
  }
  let y: Float32Array;
  let pitched = false;
  if (last - first >= 3) {
    pitched = true;
    const run = track.slice(first, last + 1).map((f) => f.midi);
    const known = run.flatMap((m) => (m === null ? [] : [m])).sort((a, b) => a - b);
    const mid = known[Math.floor(known.length / 2)];
    // readings an octave off are the same note misread
    const midi: number[] = [];
    run.forEach((m, i) => { midi.push(m === null ? midi[i - 1] ?? mid : m - 12 * Math.round((m - mid) / 12)); });
    const smooth = midi.map((_, i) => { const w = midi.slice(Math.max(0, i - 1), i + 2).sort((a, b) => a - b); return w[Math.floor(w.length / 2)]; });
    const start = Math.max(0, first * hop), end = Math.min(level.length, last * hop + 2048);
    const out: number[] = [];
    for (let pos = start; pos < end - 1;) {
      out.push(read(level, pos));
      const at = Math.min(smooth.length - 1, Math.max(0, (pos - start - 1024) / hop));
      const m = read(Float32Array.of(smooth[Math.floor(at)], smooth[Math.min(smooth.length - 1, Math.floor(at) + 1)]), at % 1);
      pos += 2 ** ((mid - m) / 12);
    }
    y = Float32Array.from(out);
  } else {
    // a plucked string (Karplus-Strong), set going by the sound itself
    const period = sr / (440 * 2 ** ((GIVEN - 69) / 12));
    y = new Float32Array(Math.round(Math.max(0.5, x.length / sr) * sr));
    const p = Math.floor(period);
    for (let i = 0; i < y.length; i++) {
      const back = i > p + 1 ? y[i - p] * (1 - (period - p)) + y[i - p - 1] * (period - p) : 0;
      const older = i > p + 2 ? y[i - p - 1] : 0;
      y[i] = (level[i] ?? 0) * 0.3 + 0.995 * (0.9 * back + 0.1 * older);
    }
  }
  // the same loudness from start to end
  const { env, hop: eh } = envelope(y, sr);
  const top = env.reduce((a, b) => Math.max(a, b), 0) || 1;
  const wide = env.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - 3); k <= Math.min(env.length - 1, i + 3); k++) { s += env[k]; n++; } return s / n; });
  for (let i = 0; i < y.length; i++) y[i] *= (0.3 * top) / Math.max(0.12 * top, read(wide, Math.min(wide.length - 1, i / eh)));

  // how far to go back so that the wave meets itself: the best match among whole stretches of the middle
  const need = Math.round(seconds * sr);
  const sum = Math.min(1024, Math.floor(y.length / 5));
  const from = Math.floor(y.length * 0.15);
  const longest = Math.floor(y.length * 0.8) - from;
  const shortest = Math.max(Math.floor(longest * 0.6), 1);
  const match = (l: number) => {
    let ab = 0, bb = 1e-9;
    for (let k = 0; k < sum; k += 2) { const b = y[from + l + k]; ab += y[from + k] * b; bb += b * b; }
    return ab / Math.sqrt(bb);
  };
  let len = longest, best = -Infinity;
  const look = (a: number, b: number, by: number) => {
    for (let l = a; l <= b; l += by) { const s = match(l); if (s > best) { best = s; len = l; } }
  };
  look(shortest, longest, 4);
  look(Math.max(shortest, len - 3), Math.min(longest, len + 3), 1);
  const seam = Math.max(1, Math.min(Math.round(0.03 * sr), sum, Math.floor(len / 2)));
  const out = new Float32Array(need);
  for (let i = 0; i < need; i++) {
    if (i < from + len) { out[i] = y[i]; continue; }
    const k = (i - from) % len;
    // the first moments of a round come in while what followed the last one goes out
    out[i] = k < seam ? y[from + len + k] * (1 - k / seam) + y[from + k] * (k / seam) : y[from + k];
  }
  finish(out, sr, 0.002, 0.01);
  return { x: out, root: noteOf(out, sr) ?? GIVEN, pitched };
}

function noteOf(x: Float32Array, sr: number): number | null {
  const got: number[] = [];
  for (let k = 1; k < 8; k++) {
    const s = Math.floor((x.length * k) / 9);
    const hz = s + 4096 <= x.length ? yin(x.subarray(s, s + 4096), sr, 50, 1000) : null;
    if (hz) got.push(hzToMidi(hz));
  }
  got.sort((a, b) => a - b);
  return got.length ? Math.round(got[Math.floor(got.length / 2)] * 100) / 100 : null;
}

/** Six drums and four instruments come out of the same two halves: each is held steady once. */
const kept = new WeakMap<Float32Array, ReturnType<typeof steady>>();
function heldOf(half: Float32Array, sr: number) {
  let h = kept.get(half);
  if (!h) kept.set(half, (h = steady(half, sr, 2.4)));
  return h;
}

export type WordPart = 'kick' | 'snare' | 'clap' | 'closed' | 'open' | 'tom' | 'bass' | 'lead' | 'chord' | 'bell' | 'word';
/** Which half a sound is made of: 0 or 1. The sampler has the word itself. */
export type Half = 0 | 1;
/** In the order they are shown and heard: the drums, then the notes, then the word. */
export const WORD_PARTS: { id: WordPart; label: string; group: 'drums' | 'notes' | 'word'; half: Half }[] = [
  { id: 'kick', label: 'Kick', group: 'drums', half: 0 },
  { id: 'snare', label: 'Snare', group: 'drums', half: 0 },
  { id: 'clap', label: 'Clap', group: 'drums', half: 0 },
  { id: 'closed', label: 'Closed hat', group: 'drums', half: 0 },
  { id: 'open', label: 'Open hat', group: 'drums', half: 0 },
  { id: 'tom', label: 'Tom', group: 'drums', half: 0 },
  { id: 'bass', label: 'Bass', group: 'notes', half: 1 },
  { id: 'lead', label: 'Lead', group: 'notes', half: 1 },
  { id: 'chord', label: 'Chord', group: 'notes', half: 1 },
  { id: 'bell', label: 'Bell', group: 'notes', half: 1 },
  { id: 'word', label: 'Sample', group: 'word', half: 0 },
];

export interface Made { x: Float32Array<ArrayBuffer>; root?: number; loop?: boolean }

export const through = (x: Float32Array<ArrayBuffer>, sr: number, kind: 'lp' | 'hp' | 'bp', hz: number, q = 0.7, times = 1) => {
  for (let n = 0; n < times; n++) {
    const f = new Biquad(kind, hz, q, sr);
    for (let i = 0; i < x.length; i++) x[i] = f.process(x[i]);
  }
  return x;
};
const make = (seconds: number, sr: number, f: (t: number, i: number) => number) => {
  const out = new Float32Array(Math.round(seconds * sr));
  for (let i = 0; i < out.length; i++) out[i] = f(i / sr, i);
  return out;
};
const mix = (a: Float32Array<ArrayBuffer>, b: Float32Array, gain: number) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) a[i] += b[i] * gain;
  return a;
};

/**
 * One instrument out of a half of the word. The drums that drop (kick, tom, the body of a snare) are the voice's own
 * wave played down a slope; the ones that hiss are the voice scattered by noise, so they keep its colour; the notes are
 * the voice held steady. `half` is a `piece`.
 */
export function makePart(id: Exclude<WordPart, 'word'>, half: Float32Array, sr: number): Made {
  const rng = mulberry32(7);
  const held = heldOf(half, sr);
  const f0 = 440 * 2 ** ((held.root - 69) / 12);
  /** the voice sliding from `hi` to `lo` Hz */
  const drop = (seconds: number, hi: number, lo: number, slide: number, ring: number) => {
    let pos = sr * 0.12;
    return make(seconds, sr, (t) => {
      const v = read(held.x, pos % (held.x.length - 2));
      pos += (lo + (hi - lo) * Math.exp(-t / slide)) / f0;
      return v * Math.exp(-t / ring);
    });
  };
  /** the voice as noise, from where it is in full */
  const from = Math.round(sr * 0.35);
  const scatter = (seconds: number, loud: (t: number) => number) =>
    make(seconds, sr, (t, i) => held.x[(from + i) % held.x.length] * (rng() * 2 - 1) * loud(t));
  /** the start of the sound itself, so that it can still be told what it was */
  const start = Math.round(soundStart(half, sr) * sr);
  const itself = (seconds: number, ring: number) => make(seconds, sr, (t, i) => (half[start + i] ?? 0) * Math.exp(-t / ring));

  /** noise times a voice is all spikes: pressed together, or a hat would be too quiet at any fader */
  const press = (x: Float32Array<ArrayBuffer>) => new Float32Array(drive(finish(x, sr), { amount: 0.25, mix: 1 }));

  switch (id) {
    case 'kick': {
      const body = finish(through(drop(0.42, 210, 47, 0.028, 0.15), sr, 'lp', 190, 0.7, 2), sr, 0.001, 0.05);
      const click = through(itself(0.03, 0.008), sr, 'hp', 900);
      return { x: finish(new Float32Array(drive(mix(body, click, 0.35), { amount: 0.12, mix: 1 })), sr, 0.0005, 0.05) };
    }
    case 'tom': {
      const body = finish(through(drop(0.45, 210, 98, 0.06, 0.15), sr, 'lp', 700, 0.7, 2), sr, 0.001, 0.05);
      return { x: finish(mix(body, itself(0.12, 0.03), 0.35), sr, 0.0005, 0.05) };
    }
    case 'snare': {
      const hiss = finish(through(scatter(0.3, (t) => Math.exp(-t / 0.07)), sr, 'hp', 1300, 0.7, 2), sr);
      const body = finish(through(drop(0.3, 330, 185, 0.018, 0.06), sr, 'lp', 1200), sr);
      return { x: finish(mix(mix(hiss, body, 0.75), itself(0.2, 0.05), 0.5), sr, 0.0005, 0.03) };
    }
    case 'clap': {
      const bursts = (t: number) => [0, 0.011, 0.023].reduce((a, s) => a + (t >= s && t < s + 0.011 ? Math.exp(-(t - s) / 0.003) : 0), 0) + (t >= 0.033 ? Math.exp(-(t - 0.033) / 0.075) : 0);
      const hiss = finish(through(through(scatter(0.35, bursts), sr, 'hp', 800), sr, 'bp', 1600, 0.9), sr);
      const own = itself(0.35, 0.09);
      return { x: finish(mix(hiss, through(own, sr, 'hp', 700), 0.35), sr, 0.0005, 0.03) };
    }
    case 'closed':
      return { x: finish(press(through(scatter(0.16, (t) => Math.exp(-t / 0.034)), sr, 'hp', 7000, 0.8, 3)), sr, 0.0003, 0.01) };
    case 'open':
      return { x: finish(press(through(scatter(0.45, (t) => Math.exp(-t / 0.13)), sr, 'hp', 6200, 0.8, 3)), sr, 0.0003, 0.05) };
    case 'bass': {
      const x = finish(through(new Float32Array(held.x), sr, 'lp', Math.min(1400, f0 * 6), 0.8, 2), sr);
      return { x: finish(new Float32Array(drive(x, { amount: 0.22, mix: 0.7 })), sr, 0.003), root: held.root, loop: true };
    }
    case 'lead':
      return { x: finish(new Float32Array(drive(held.x, { amount: 0.1, mix: 0.6 })), sr, 0.004), root: held.root, loop: true };
    case 'chord':
      return { x: finish(through(new Float32Array(held.x), sr, 'lp', 3200), sr, 0.03), root: held.root, loop: true };
    case 'bell': {
      // an octave up, with the overtone that makes metal of it
      const ring = make(1.1, sr, (t, i) => {
        const v = read(held.x, (i * 2) % (held.x.length - 2));
        return v * Math.exp(-t / 0.28) * (1 + 0.8 * Math.sin(2 * Math.PI * f0 * 7 * t) * Math.exp(-t / 0.05));
      });
      return { x: finish(through(ring, sr, 'hp', f0 * 1.5), sr, 0.001, 0.05), root: held.root + 12 };
    }
  }
}

/**
 * The note each instrument is weighed at, and how much louder (dB) it is in a beat than one full hit of it: a chord is
 * three notes, hats and ghost notes are played softly and seldom. Checked against rendered beats.
 */
const WEIGHED: Record<WordPart, [note: number, more: number]> = {
  kick: [0, 0], snare: [0, -3], clap: [0, -3], closed: [0, -7], open: [0, -7], tom: [0, -5],
  bass: [36, 0], lead: [70, -3], chord: [60, 4.5], bell: [76, -3], word: [0, 0],
};

/**
 * How loud a part will be at a fader of 0 dB, for the automatic mix: every voice is recorded differently. Worked out from
 * the sound itself, as the engine plays it, so nothing has to be rendered while a person waits for the beat.
 */
export function weigh(id: WordPart, m: Made, sr: number): Heard {
  const [note, more] = WEIGHED[id];
  const rate = m.root === undefined ? 1 : 2 ** ((note - m.root) / 12);
  const top = m.x.reduce((a, b) => Math.max(a, Math.abs(b)), 1e-6);
  // the engine brings a sample's peak to 0.7; the sampler plays its slices as they are
  const gain = (id === 'word' ? 1 : 0.7 / top) * 10 ** (more / 20);
  // a whole second, whatever the length: loudness is measured in blocks longer than a hat
  const x = make(1, sr, (_, i) => read(m.x, i * rate) * gain);
  return hear([x, x], sr);
}

/** Which track plays which part. */
export function wordTracks(p: Pick<Project, 'tracks'>): Partial<Record<WordPart, number>> {
  const kind = (k: TrackKind) => { const i = p.tracks.findIndex((t) => t.kind === k); return i < 0 ? undefined : i; };
  return { ...kitParts(p.tracks), bass: kind('bass'), lead: kind('lead'), chord: kind('chord'), bell: kind('bell'), word: kind('sampler') };
}

/** The word chopped over two bars, and rushed at the end of the fourth: [step, half, repeats]. */
const CHOPS: [number, Half, number][][] = [
  [[0, 0, 1], [2, 1, 1], [16, 0, 1], [19, 0, 1], [22, 1, 1]],
  [[0, 0, 1], [3, 0, 1], [6, 1, 1], [24, 0, 1], [26, 1, 1]],
  [[4, 0, 1], [6, 1, 1], [12, 0, 1], [14, 1, 1], [20, 0, 1], [22, 1, 1]],
];

function chops(bars: number, seed: number): GenHit[] {
  const c = CHOPS[Math.abs(seed) % CHOPS.length];
  const out: GenHit[] = [];
  for (let b = 0; b < bars; b += 2) {
    const turn = b % 4 === 2;
    for (const [step, half, ratchet] of c) if (step < (bars - b) * 16 && !(turn && step >= 24)) out.push({ step: b * 16 + step, notes: [half], vel: 0.9, len: 1, ratchet });
    if (turn) out.push({ step: b * 16 + 24, notes: [0], vel: 0.7, len: 1 }, { step: b * 16 + 26, notes: [0], vel: 0.8, len: 1 }, { step: b * 16 + 28, notes: [0], vel: 0.85, len: 1, ratchet: 2 }, { step: b * 16 + 30, notes: [1], vel: 0.95, len: 1 });
  }
  return out;
}

/** What the bell plays: the notes of the chords one by one, an octave up, in every second bar. */
function bells(chords: GenHit[], bars: number): GenHit[] {
  const out: GenHit[] = [];
  for (let b = 1; b < bars; b += 2) {
    const notes = chords.filter((h) => h.step < (b + 1) * 16).at(-1)?.notes ?? [];
    if (notes.length) [2, 5, 8, 11].forEach((s, i) => out.push({ step: b * 16 + s, notes: [notes[(i * 2) % notes.length] + 12], vel: 0.75 - i * 0.08, len: 2 }));
  }
  return out;
}

/** The levels for these sounds, over the style's own. */
export function mixWord(store: Store, heard: Partial<Record<WordPart, Heard>>) {
  const at = wordTracks(store.get());
  const none: Heard = { lufs: -Infinity, peak: -Infinity, low: -Infinity, lowShare: -Infinity };
  const all = store.get().tracks.map((_, t) => heard[WORD_PARTS.find((p) => at[p.id] === t)?.id ?? 'word'] ?? none);
  const changes = planMix(store.get(), all);
  if (changes.length) store.mixdown((d) => applyMix(d, changes));
}

export type WordSounds = Partial<Record<WordPart, OwnSound>>;

/** Puts the sounds on their tracks; the word goes to the sampler in its two halves (`cut`: where, 0..1 of the word). */
export function putSounds(store: Store, sounds: WordSounds, cut: number) {
  const at = wordTracks(store.get());
  for (const { id } of WORD_PARTS) {
    const s = sounds[id], t = at[id];
    if (!s || t === undefined) continue;
    store.useSample(t, s);
    if (id === 'word') store.addCut(t, cut, 0);
  }
}

/** A project in a style whose every sound is made of the word, with a beat in its first scene. */
export function wordProject(genre: Genre, sounds: WordSounds, cut: number, seed: number, heard: Partial<Record<WordPart, Heard>> = {}): Project {
  const base = starterProject(genre, seed);
  const store = new Store(base);
  const at = wordTracks(base);
  const bars = Math.max(1, Math.round(base.patterns[0].length / 16));
  const chord = at.chord === undefined ? [] : base.patterns[0].steps[at.chord].flatMap((s, step): GenHit[] => (s.on ? [{ step, notes: s.notes, vel: s.vel, len: s.len ?? 1 }] : []));
  // the sounds first: a new cut renumbers the steps that are there
  putSounds(store, sounds, cut);
  if (LENGTHS.includes(bars * 16)) {
    store.setPhrase(0, bars, [
      ...(at.bell !== undefined ? [{ track: at.bell, hits: bells(chord, bars) }] : []),
      ...(at.word !== undefined ? [{ track: at.word, hits: chops(bars, seed) }] : []),
    ].filter((w) => w.hits.length));
  }
  mixWord(store, heard);
  return store.get();
}
