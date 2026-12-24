import { hear } from '../automix';
import { emptyStep, hit, type Key, type Pattern, type Project } from '../model';
import { inScale } from '../notes';
import { Store, type OwnSound } from '../store/store';
import { addTrack, removeTrack, uniqueName } from '../tracks';
import { bankOf, renderChop, weave, type Chop, type ChopFx } from './chopper';
import { mulberry32 } from './generate';
import { formFor, planSong, type SongPlan } from './guide';
import { sing, voiceOf, type Voice } from './sing';
import { starterProject, type Genre } from './starter';
import { drumOf, findWord, finish, piece, through } from './word';

/**
 * One word as the parts of a track. Every part is the recording itself, still to be recognised: said in time, cut into
 * syllables, sung, beatboxed, held as a choir. A part is a bank of sounds and a rhythm for them, so it becomes one
 * sampler track with a slice per sound. Pure, tested in Node; the screen is ui/WordTrack.svelte.
 */

export type Role = 'hook' | 'chops' | 'melody' | 'beat' | 'perc' | 'pad';
export interface RoleInfo {
  id: Role;
  label: string;
  hint: string;
  /** is it heard at the start? All six at once would be a crowd. */
  on: boolean;
  /** how loud its bank of sounds is made, in LUFS; in a beat it is heard some 5 dB softer, beside a kick at about -18 */
  loud: number;
  sendA: number;
  sendB: number;
  duck: number;
  /** the sections of a song it is heard in */
  in: string[];
}
const LOUD = ['Drop', 'Hook'], QUIET = ['Break', 'Bridge'];
export const ROLES: RoleInfo[] = [
  { id: 'hook', label: 'The word', hint: 'said in time, again and again', on: true, loud: -13.5, sendA: 0.12, sendB: 0.18, duck: 0, in: ['Intro', ...LOUD, ...QUIET, 'Outro'] },
  { id: 'chops', label: 'Cut-up', hint: 'its syllables as a rhythm', on: false, loud: -16, sendA: 0.15, sendB: 0.1, duck: 0.2, in: ['Build-up', 'Verse', ...LOUD] },
  { id: 'melody', label: 'Vocal line', hint: 'the word sings a melody', on: true, loud: -15.5, sendA: 0.25, sendB: 0.28, duck: 0.2, in: [...LOUD, ...QUIET] },
  { id: 'beat', label: 'Beatbox', hint: 'kick, snare and hat out of it', on: false, loud: -15, sendA: 0, sendB: 0.05, duck: 0, in: ['Build-up', 'Verse', ...LOUD, 'Outro'] },
  { id: 'perc', label: 'Percussion', hint: 'small ticks and hits between the beats', on: true, loud: -20, sendA: 0.12, sendB: 0.1, duck: 0, in: ['Intro', 'Build-up', 'Verse', ...LOUD, 'Outro'] },
  { id: 'pad', label: 'Choir', hint: 'its vowel, held as chords', on: true, loud: -22, sendA: 0, sendB: 0.45, duck: 0.6, in: ['Intro', 'Build-up', 'Verse', ...LOUD, ...QUIET, 'Outro'] },
];
export const roleInfo = (id: Role) => ROLES.find((r) => r.id === id)!;

/** The loop is this long: a word comes round often enough to be a hook. */
export const BARS = 4;
const STEPS = BARS * 16;
/** A sampler has no more slices. */
const MOST = 16;

/** The word, looked into once: its voice, and where its syllables are (seconds). */
export interface Word { voice: Voice; seconds: number; syllables: [number, number][]; /** the one that is best to sing: most of it is a held vowel */ vowel: [number, number]; /** seconds before the first vowel opens: that is what is heard as the beat */ open: number }

/** Where syllables begin: at the bottom of every clear dip in loudness between two loud places. */
export function dips(x: Float32Array, sr: number): number[] {
  const hop = Math.round(sr * 0.005), n = Math.floor(x.length / hop);
  const raw = Array.from({ length: n }, (_, i) => { let s = 0; for (let k = i * hop; k < (i + 1) * hop; k++) s += x[k] * x[k]; return s / hop; });
  // over 45 ms: a deep voice has beats of its own twelve milliseconds apart
  const env = raw.map((_, i) => { let s = 0, c = 0; for (let k = Math.max(0, i - 4); k <= Math.min(n - 1, i + 4); k++) { s += raw[k]; c++; } return Math.sqrt(s / c); });
  const top = Math.max(...env, 1e-9);
  const out: number[] = [];
  let high = 0, low = Infinity, at = 0;
  for (let i = 0; i < n; i++) {
    if (env[i] < low) { low = env[i]; at = i; }
    if (env[i] > high && low > high * 0.55) { high = env[i]; low = env[i]; at = i; continue; }
    // up again from a dip: a new syllable, if there was one before it and it is a real one
    if (high > top * 0.15 && low < high * 0.55 && env[i] > Math.max(low * 1.9, top * 0.2)) {
      const t = (at * hop) / sr;
      if (t - (out.at(-1) ?? 0) >= 0.08) out.push(t);
      high = env[i]; low = env[i]; at = i;
    }
  }
  return out;
}

export function wordOf(x: Float32Array, sr: number, from: number, to: number): Word {
  const w = piece(x, sr, from, to);
  const seconds = w.length / sr;
  const voice = voiceOf(w, sr);
  const starts = [0, ...dips(w, sr).filter((t) => t < seconds - 0.07)];
  const c = findWord(w, sr).cut * seconds;
  if (starts.length === 1 && seconds > 0.16) {
    // one breath: it is cut where its vowel opens
    if (c > 0.05 && c < seconds - 0.07) starts.push(c);
  }
  const syllables = starts.map((s, i): [number, number] => [s, starts[i + 1] ?? seconds]).slice(0, 6);
  const sung = ([a, b]: [number, number]) => voice.marks.reduce((n, m) => n + (m.voiced && m.at >= a * sr && m.at < b * sr ? m.loud * m.period : 0), 0);
  const power = ([a, b]: [number, number]) => { let s = 0; for (let i = Math.floor(a * sr); i < b * sr && i < w.length; i++) s += w[i] * w[i]; return s; };
  const by = voice.midi === null ? power : sung;
  const vowel = syllables.reduce((m, s) => (by(s) > by(m) ? s : m));
  return { voice, seconds, syllables, vowel, open: c < 0.2 ? c : 0.02 };
}

export interface Hit { step: number; slice: number; vel: number; ratchet?: number; nudge?: number }
export interface Layer { sounds: Float32Array<ArrayBuffer>[]; hits: Hit[] }
/** What the parts have to fit: `chords` is one chord a bar, as MIDI notes. */
export interface Setting { key: Key; bpm: number; chords: number[][] }

const stepSeconds = (bpm: number) => 60 / bpm / 4;
const clean = (x: Float32Array<ArrayBuffer>, sr: number, hz = 130) => finish(through(x, sr, 'hp', hz), sr, 0.0005, 0.008);

/** The note with this pitch class that is nearest to `to`. */
const nearest = (pc: number, to: number) => pc + 12 * Math.round((to - pc) / 12);
/** Where this voice sings best: around its own note, but not down where a bass is. */
const home = (w: Word) => Math.min(67, Math.max(50, w.voice.midi ?? 57));

/** Sounds by what they are, each made once and never more than a sampler can hold. */
class Bank {
  readonly sounds: Float32Array<ArrayBuffer>[] = [];
  private at = new Map<string, number>();
  get(name: string, make: () => Float32Array<ArrayBuffer>): number {
    const have = this.at.get(name);
    if (have !== undefined) return have;
    if (this.sounds.length >= MOST) return -1;
    this.sounds.push(make());
    this.at.set(name, this.sounds.length - 1);
    return this.sounds.length - 1;
  }
}

/** The word in time: in full on the one, with its syllables running up to it. */
function hook(w: Word, s: Setting, rng: () => number): Layer {
  const { voice, seconds, syllables } = w, sr = voice.sr, beat = stepSeconds(s.bpm);
  const bank = new Bank();
  const root = nearest(s.key.root, home(w));
  // to the grid, if that is a small change: a word a little too long for its place drags
  const steps = Math.max(1, Math.round(seconds / beat));
  const fit = (steps * beat) / seconds;
  const long = fit > 0.8 && fit < 1.3 ? steps * beat * 0.98 : seconds;
  const whole = (up = 0) => bank.get(`all${up}`, () => clean(sing(voice, 0, 1, { midi: voice.midi === null ? null : root + up, seconds: long, flat: 0.6 }), sr));
  const first = syllables[0];
  const start = () => bank.get('start', () => clean(sing(voice, 0, Math.min(first[1], first[0] + beat * 1.8) / seconds, { midi: voice.midi === null ? null : root, flat: 0.6 }), sr));
  // it is the vowel that is heard as the beat, so the consonants before it come early
  const nudge = -Math.min(0.45, (w.open * 0.6) / beat);
  const span = Math.ceil((long / beat) / 16) * 16;
  const hits: Hit[] = [];
  const put = (step: number, slice: number, vel: number, ratchet?: number) => {
    if (step >= 0 && step < STEPS && slice >= 0 && !hits.some((h) => h.step === step)) hits.push({ step, slice, vel, ...(ratchet ? { ratchet } : {}), ...(step && !ratchet ? { nudge } : {}) });
  };
  if (span > 16) {
    // a phrase: it is said once or twice and left alone
    const every = Math.min(STEPS, Math.max(32, Math.ceil(span / 32) * 32));
    for (let k = 0; k < STEPS; k += every) put(k, whole(), 0.95);
    return { sounds: bank.sounds, hits };
  }
  const way = Math.floor(rng() * 5);
  const room = steps <= 6;
  for (let b = 0; b < BARS; b += 2) {
    const at = b * 16, turn = b + 2 >= BARS;
    put(at, whole(), 0.95);
    if (way === 0) { put(at + 16, whole(), 0.8); if (turn) [24, 26, 28].forEach((k, i) => put(at + k, start(), 0.65 + i * 0.1)); }
    if (way === 1) { [26, 28, 30].forEach((k, i) => put(at + k, start(), 0.6 + i * 0.12)); if (room) put(at + 12, whole(), 0.75); }
    if (way === 2) { put(at + (room ? 6 : 16), whole(), 0.7); if (turn) put(at + 28, start(), 0.8, 2); }
    if (way === 3) { put(at + 16, whole(turn ? 7 : 0), 0.8); put(at + 30, start(), 0.7); }
    if (way === 4) { put(at + 16, start(), 0.75); put(at + 19, start(), 0.8); put(at + 22, whole(), 0.85); }
  }
  return { sounds: bank.sounds, hits };
}

const CUTS = [[0, 3, 6, 10, 12], [2, 5, 8, 11, 14], [0, 2, 3, 6, 8, 11, 14], [4, 6, 7, 12, 14], [0, 3, 4, 7, 10, 13], [2, 3, 6, 10, 11, 14]];
/** The syllables as a rhythm: a bar of them, its answer, and the first again with another end. */
function chops(w: Word, s: Setting, rng: () => number): Layer {
  const { voice, seconds, syllables } = w, sr = voice.sr, beat = stepSeconds(s.bpm);
  const bank = new Bank();
  const pick = <T>(a: T[]) => a[Math.floor(rng() * a.length)];
  const root = nearest(s.key.root, home(w));
  const ups = [0, 0, 0, 7, 12, inScale(s.key.root + 3, s.key) ? 3 : 4];
  const bar = () => { const c = pick(CUTS); return c.map((step, i) => ({ step, len: (c[i + 1] ?? 16) - step, syl: Math.floor(rng() * syllables.length), up: pick(ups), vel: i % 2 ? 0.65 : 0.88 })); };
  const a = bar(), b = bar(), end = [...a.filter((h) => h.step < 12), { step: 12, len: 1, syl: 0, up: 0, vel: 0.7 }, { step: 14, len: 1, syl: 0, up: 0, vel: 0.85 }];
  const hits: Hit[] = [];
  [a, b, a, end].forEach((c, n) => c.forEach((h, i) => {
    const [from, to] = syllables[h.syl];
    const len = Math.min(3, h.len);
    const slice = bank.get(`${h.syl}|${h.up}|${len}`, () => {
      const most = len * beat * 0.95;
      const x = sing(voice, from / seconds, Math.min(to, from + most) / seconds, { midi: voice.midi === null ? null : root + h.up, flat: 1 });
      return clean(finish(x.slice(0, Math.max(2, Math.round(most * sr))), sr, 0.001, 0.012), sr);
    });
    if (slice >= 0) hits.push({ step: n * 16 + h.step, slice, vel: h.vel, ...(n === 3 && i === c.length - 1 ? { ratchet: 2 } : {}) });
  }));
  return { sounds: bank.sounds, hits };
}

const LINES = [[0, 6, 12], [0, 3, 6, 12], [4, 8, 14], [0, 8, 11], [6, 10, 12], [0, 4, 7, 10]];
/** The word sings: a motif over the first two bars, and the same one again on the chords of the next two. */
function melody(w: Word, s: Setting, rng: () => number): Layer {
  const { voice, seconds, vowel } = w, sr = voice.sr, beat = stepSeconds(s.bpm);
  const bank = new Bank();
  const pick = <T>(a: T[]) => a[Math.floor(rng() * a.length)];
  const centre = home(w) + 3;
  const scale = Array.from({ length: 25 }, (_, i) => Math.round(centre) - 12 + i).filter((n) => inScale(n, s.key));
  const rhythm = [pick(LINES), pick(LINES)];
  const moves = rhythm.map((r) => r.map(() => pick([-2, -1, -1, 0, 1, 1, 2])));
  const hits: Hit[] = [];
  let note = centre;
  for (let b = 0; b < BARS; b++) {
    const steps = rhythm[b % 2], chord = s.chords[b] ?? [];
    steps.forEach((step, i) => {
      const last = b === BARS - 1 && i === steps.length - 1;
      if (i === 0 || last) {
        // the first note of a bar belongs to its chord, the last of all is home
        const tones = last ? [s.key.root % 12] : chord.map((n) => n % 12);
        const near = tones.map((pc) => nearest(pc, b % 2 ? note : centre)).sort((p, q) => Math.abs(p - note) - Math.abs(q - note));
        note = near[0] ?? scale.reduce((m, n) => (Math.abs(n - note) < Math.abs(m - note) ? n : m));
      } else {
        const at = scale.reduce((m, n, k) => (Math.abs(n - note) < Math.abs(scale[m] - note) ? k : m), 0);
        const to = scale[Math.min(scale.length - 1, Math.max(0, at + moves[b % 2][i]))];
        // too far from home a voice stops being that voice
        note = Math.abs(to - centre) > 8 ? scale[at] : to;
      }
      const len = Math.min(8, (steps[i + 1] ?? 16) - step);
      // the whole word where there is time to say it, else its vowel
      const word = seconds < len * beat * 1.6 && (i === 0 || steps.length < 4);
      const [from, to] = word ? [0, seconds] : vowel;
      const slice = bank.get(`${note}|${len}|${word}`, () => clean(sing(voice, from / seconds, to / seconds, { midi: note, seconds: len * beat * 0.96, flat: 0.96, vibrato: 0.18 }), sr));
      if (slice >= 0) hits.push({ step: b * 16 + step, slice, vel: i ? 0.78 : 0.9 });
    });
  }
  return { sounds: bank.sounds, hits };
}

/** k kick, s snare, h hat, o the word's own first sound */
const BEATS = ['k.h.s.h.k.hks.h.', 'k..hs..k.hk.s.hh', 'k.h.k.hsk.h.s.ho', 'k..k..s.o.k.s..h', 'k.hhs.hkk.o.s.hh', 'k.o.s..k..k.s.o.'];
/** Beatboxing with this word: one mouth, one sound at a time. */
function beat(w: Word, s: Setting, rng: () => number): Layer {
  const { voice, seconds, syllables } = w, sr = voice.sr;
  const [from, to] = syllables[0];
  const front = piece(voice.x, sr, 0, Math.max(0.05, Math.min(to, 0.25)) / seconds);
  const sounds = [drumOf('kick', front, sr), drumOf('snare', front, sr), drumOf('closed', front, sr), clean(sing(voice, from / seconds, Math.min(to, from + stepSeconds(s.bpm) * 1.5) / seconds, { midi: null }), sr)];
  const a = BEATS[Math.floor(rng() * BEATS.length)], b = BEATS[Math.floor(rng() * BEATS.length)];
  const end = `${a.slice(0, 10)}s.ssss`;
  const vel = [0.95, 0.85, 0.5, 0.7];
  const hits = [a, b, a, end].flatMap((row, n) => [...row].flatMap((c, i): Hit[] => {
    const slice = 'ksho'.indexOf(c);
    return slice < 0 ? [] : [{ step: n * 16 + i, slice, vel: row === end && i > 11 ? 0.55 + (i - 11) * 0.08 : vel[slice] * (slice === 2 && i % 4 === 0 ? 0.8 : 1) }];
  }));
  return { sounds, hits };
}

const SMALL: [ChopFx, number, number][] = [['tick', 0.05, 5], ['hiss', 0.07, 3], ['drop', 0.12, 2], ['metal', 0.1, 4], ['plain', 0.07, 5], ['plain', 0.09, -4], ['stutter', 0.05, 2], ['crush', 0.08, 3]];
/** Small sounds out of the starts of the syllables, woven between each other. */
function perc(w: Word, _s: Setting, rng: () => number): Layer {
  const { voice, seconds, syllables } = w;
  const kinds = [...SMALL].map((k) => [rng(), k] as const).sort((a, b) => a[0] - b[0]).slice(0, 4).map(([, k]) => k);
  const sounds: Layer['sounds'] = [];
  const hits: Hit[] = [];
  // the word is said on the one, so the one is left to it
  const taken = Array.from({ length: STEPS }, (_, i) => i % 16 === 0);
  kinds.forEach(([fx, crop, pitch], slice) => {
    const [from] = syllables[slice % syllables.length];
    const c: Chop = { from: from / seconds, to: Math.min(1, (from + crop) / seconds), fx, pitch: pitch + Math.round(rng() * 4 - 2) };
    const x = renderChop(voice.x, voice.sr, c);
    sounds.push(x);
    for (const h of weave(x.length / voice.sr, STEPS, taken, Math.floor(rng() * 1e9))) { taken[h.step] = true; hits.push({ step: h.step, slice, vel: h.vel, ...(h.ratchet ? { ratchet: h.ratchet } : {}) }); }
  });
  return { sounds, hits };
}

/** Where in a bar the choir comes in: once and held, twice, or in short calls. */
const PADS = [[0], [0], [0, 8], [0, 6, 12], [2, 6, 10, 14]];
/** The vowel held as a chord, bar after bar: three singers, each of them two that are not quite together. */
function pad(w: Word, s: Setting, rng: () => number): Layer {
  const { voice, seconds, vowel } = w, sr = voice.sr, bar = stepSeconds(s.bpm) * 16;
  const bank = new Bank();
  const hits: Hit[] = [];
  const centre = home(w) + [0, 5, -4][Math.floor(rng() * 3)];
  const shape = PADS[Math.floor(rng() * PADS.length)];
  for (let b = 0; b < BARS; b++) {
    const pcs = [...new Set((s.chords[b]?.length ? s.chords[b] : [s.key.root, s.key.root + 7]).map((n) => n % 12))].slice(0, 4);
    const notes = pcs.map((pc) => nearest(pc, centre)).sort((p, q) => p - q);
    const last = shape.at(-1)!;
    const steps = (shape[1] ?? 16) - shape[0];
    const slice = bank.get(notes.join(), () => {
      const long = (bar * steps) / 16 + (steps > 8 ? 0.25 : 0.12);
      const out = new Float32Array(Math.round(long * sr));
      const [a, z] = [vowel[0] + (vowel[1] - vowel[0]) * 0.2, vowel[1] - (vowel[1] - vowel[0]) * 0.15];
      for (const n of notes) for (const d of [-0.07, 0.07]) {
        const x = sing(voice, a / seconds, z / seconds, { midi: n + d, seconds: long, flat: 1, loose: 6, vibrato: 0.08 });
        const late = d > 0 ? Math.round(0.011 * sr) : 0;
        for (let i = 0; i < x.length && i + late < out.length; i++) out[i + late] += x[i];
      }
      return finish(through(through(out, sr, 'hp', 180), sr, 'lp', 3800), sr, steps > 8 ? 0.12 : 0.02, steps > 8 ? 0.25 : 0.1);
    });
    if (slice >= 0) for (const step of shape) hits.push({ step: b * 16 + step, slice, vel: step === last && shape.length > 1 ? 0.7 : 0.85 });
  }
  return { sounds: bank.sounds, hits };
}

const MAKE: Record<Role, (w: Word, s: Setting, rng: () => number) => Layer> = { hook, chops, melody, beat, perc, pad };
/** Which of its sounds play when: two takes with the same one are the same take. */
const signOf = (l: Layer) => l.hits.map((h) => `${h.step}:${h.slice}`).join() + l.sounds.map((s) => s.length).join();
/** Another take that is heard to be another: the dice must not land on the same side. */
export function nextLayer(role: Role, w: Word, s: Setting, was: number, seed: number): { seed: number; layer: Layer } {
  const old = signOf(makeLayer(role, w, s, was));
  let layer = makeLayer(role, w, s, seed);
  for (let k = 0; k < 8 && signOf(layer) === old; k++) layer = makeLayer(role, w, s, (seed += 7919));
  return { seed, layer };
}

export function makeLayer(role: Role, w: Word, s: Setting, seed: number): Layer {
  const l = MAKE[role](w, s, mulberry32(seed));
  return { sounds: l.sounds, hits: l.hits.sort((a, b) => a.step - b.step) };
}

/** A layer ready for a sampler: one sample, its cuts, its fader. */
export interface Baked { x: Float32Array<ArrayBuffer>; cuts: number[]; hits: Hit[]; vol: number }
export function bake(role: Role, l: Layer, sr: number): Baked {
  const { x, cuts } = bankOf(l.sounds, sr);
  // loudness is measured in blocks longer than a tick: a second at least
  const long = x.length < sr ? (() => { const y = new Float32Array(sr); y.set(x); return y; })() : x;
  const { lufs, peak } = hear([long, long], sr);
  const want = roleInfo(role).loud - lufs;
  return { x, cuts, hits: l.hits, vol: Number.isFinite(want) ? Math.round(Math.min(3, -2 - peak, Math.max(-30, want)) * 2) / 2 : -12 };
}

/** One chord a bar: what sounds in it, else what sounded last. */
export function chordsOf(pt: Pattern, track: number, bars = BARS): number[][] {
  let last: number[] = [];
  const row = pt.steps[track] ?? [];
  const out = Array.from({ length: bars }, (_, b) => {
    const on = row.slice(b * 16, b * 16 + 16).find((s) => s.on && s.notes.length);
    if (on) last = on.notes;
    return last;
  });
  const first = out.find((c) => c.length) ?? [];
  return out.map((c) => (c.length ? c : first));
}

/** The instruments that play under the word. */
export type Backing = 'drums' | 'bass' | 'chords';
export const BACKING: { id: Backing; label: string; on: boolean }[] = [
  { id: 'drums', label: 'Drums', on: true }, { id: 'bass', label: 'Bass', on: true }, { id: 'chords', label: 'Chords', on: false },
];
export function backingTracks(p: Pick<Project, 'tracks'>, b: Backing): number[] {
  return p.tracks.flatMap((t, i) => ((b === 'drums' ? ['kick', 'snare', 'hat'] : b === 'bass' ? ['bass'] : ['chord']).includes(t.kind) ? [i] : []));
}

/** A style's drums, bass and chords, with nothing on top: that place is the word's. */
export function backingProject(genre: Genre, seed: number): Project {
  const p = structuredClone(starterProject(genre, seed, BARS));
  for (const kind of ['lead', 'bell', 'sampler'] as const) for (;;) { const i = p.tracks.findIndex((t) => t.kind === kind); if (i < 0 || !removeTrack(p, i)) break; }
  return p;
}
/** What the word has to fit in this project as it is now. */
export const settingOf = (p: Project): Setting => ({ key: p.key, bpm: p.bpm, chords: chordsOf(p.patterns[0], p.tracks.findIndex((t) => t.kind === 'chord')) });

/** Sections with hats in them: where a percussion made in the chopper goes. */
const HATS = ['Intro', 'Build-up', 'Verse', ...LOUD, 'Outro'];
/** The loop as a song: only what is switched on, each part of the word in its own sections. */
export function wordSong(p: Project, genre: string, seed: number, roles: ReadonlyMap<number, Role>, chopper = -1): SongPlan | null {
  const heard = structuredClone(p);
  for (const pt of heard.patterns) p.tracks.forEach((t, i) => { if (t.muted) pt.steps[i] = pt.steps[i].map(emptyStep); });
  const own = new Map<number, string[]>([...roles].map(([t, r]) => [t, roleInfo(r).in]));
  if (chopper >= 0) own.set(chopper, HATS);
  return planSong(heard, 0, formFor(genre), seed, -1, own);
}

/** Puts a layer on its track in a draft project: `track` < 0 makes one. Returns where it is, or -1 when there is no room. */
export function putLayer(p: Project, track: number, role: Role, name: string, sound: OwnSound, b: Baked, scene = 0): number {
  const info = roleInfo(role);
  let at = track;
  if (at < 0) {
    if (!addTrack(p, 'sampler')) return -1;
    at = p.tracks.length - 1;
    Object.assign(p.tracks[at], { name: uniqueName(p, name), sendA: info.sendA, sendB: info.sendB, duck: info.duck, muted: !info.on });
  }
  Object.assign(p.tracks[at], { sample: sound.id, sampleName: sound.name, slices: b.cuts.length + 1, cuts: [...b.cuts], vol: b.vol });
  if (!b.cuts.length) delete p.tracks[at].cuts;
  // a song has copies of the loop in other scenes: their hits are numbers of these sounds too
  p.patterns.forEach((pt, n) => {
    if (n !== scene && !pt.has[at]) return;
    const long = Math.min(STEPS, pt.length);
    pt.trackLen[at] = long;
    pt.steps[at] = pt.steps[at].map(emptyStep);
    for (const h of b.hits) if (h.step < long) pt.steps[at][h.step] = { ...hit([h.slice], h.vel), ratchet: h.ratchet ?? 1, nudge: h.nudge ?? 0 };
    pt.has[at] = true;
  });
  return at;
}

export type Layers = Record<Role, { sound: OwnSound; baked: Baked }>;
/** The whole loop: the style underneath, the word on top. */
export function wordProject(base: Project, layers: Layers, name: (r: RoleInfo) => string): Project {
  const store = new Store(structuredClone(base));
  store.mixdown((p) => {
    for (const r of ROLES) putLayer(p, -1, r.id, name(r), layers[r.id].sound, layers[r.id].baked);
    for (const b of BACKING) if (!b.on) for (const t of backingTracks(p, b.id)) p.tracks[t].muted = true;
  });
  return store.get();
}
