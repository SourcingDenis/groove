import { pitchTrack } from './analysis';
import { mulberry32 } from './generate';
import { finish, read, steady, through } from './word';

/**
 * A spoken word made to sing: its pitch is set and its vowels are held for as long as wanted, while the voice stays the
 * same voice (PSOLA: the recording is taken apart into single beats of the vocal cords and put together again closer or
 * wider apart). Playing a recording faster would turn it into a cartoon. Pure maths, tested in Node.
 */

/** One beat of the voice: where it is (samples), how long it lasts, and whether it has a pitch. */
interface Mark { at: number; period: number; voiced: boolean; loud: number }
export interface Voice {
  x: Float32Array;
  sr: number;
  marks: Mark[];
  /** the note it is spoken at, as a MIDI number with cents; null = it has none (a clap, a whisper) */
  midi: number | null;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** Beats of a sound without a pitch, in seconds. */
const LOOSE = 0.006;

export function voiceOf(x: Float32Array, sr: number): Voice {
  // half the rate is enough to read a pitch by, and four times quicker
  const half = new Float32Array(Math.floor(x.length / 2));
  for (let i = 0; i < half.length; i++) half[i] = (x[2 * i] + x[2 * i + 1]) / 2;
  const top = half.reduce((a, b) => Math.max(a, Math.abs(b)), 1e-6);
  const hop = 128, frame = 1024;
  const track = pitchTrack(half, sr / 2, { hop, frame, gate: top * 0.04 }).map((f) => f.midi);
  const known = track.flatMap((m) => (m === null ? [] : [m])).sort((a, b) => a - b);
  // a whisper has a note here and there too, but not for long
  const pitched = known.length >= Math.max(6, track.length * 0.2);
  const mid = known[Math.floor(known.length / 2)] ?? 0;
  // readings an octave off are the same note misread; a pitch seen for a moment only is a consonant
  const clean = track.map((m) => (m === null ? null : m - 12 * Math.round((m - mid) / 12)));
  const near = (i: number) => { let n = 0; for (let k = i - 2; k <= i + 2; k++) if (clean[k] != null) n++; return n >= 3; };
  const noteAt = (s: number): number | null => {
    if (!pitched) return null;
    const i = Math.round((s / 2 - frame / 2) / hop);
    // the first and last readings stand for the edges they are centred away from
    const k = Math.min(clean.length - 1, Math.max(0, i));
    if (!near(k) && !(i < 0 && near(2))) return null;
    const w = [clean[k - 1], clean[k], clean[k + 1]].filter((v): v is number => v != null).sort((a, b) => a - b);
    return w.length ? w[Math.floor(w.length / 2)] : null;
  };
  const loud = (at: number, n: number) => {
    let s = 0;
    const a = Math.max(0, Math.floor(at - n)), b = Math.min(x.length, Math.ceil(at + n));
    for (let i = a; i < b; i++) s += x[i] * x[i];
    return Math.sqrt(s / Math.max(1, b - a));
  };
  const marks: Mark[] = [];
  let at = 0;
  while (at < x.length) {
    const m = noteAt(at);
    const before = marks.at(-1);
    if (m === null) {
      const period = LOOSE * sr;
      marks.push({ at: Math.round(at), period, voiced: false, loud: loud(at, period) });
      at += period;
      continue;
    }
    const period = sr / hz(m);
    let best = Math.round(at);
    if (before?.voiced) {
      // the place that looks most like the beat before: marks that wander make a voice hoarse
      let score = -Infinity;
      const w = Math.round(period * 0.6);
      for (let c = Math.round(at - period * 0.15); c <= at + period * 0.15; c++) {
        let ab = 0, bb = 1e-9;
        for (let k = -w; k < w; k += 3) { const b = x[c + k] ?? 0; ab += (x[before.at + k] ?? 0) * b; bb += b * b; }
        const s = ab / Math.sqrt(bb);
        if (s > score) { score = s; best = c; }
      }
    } else {
      let high = 0;
      for (let i = Math.round(at); i < Math.min(x.length, at + period); i++) if (Math.abs(x[i]) > high) { high = Math.abs(x[i]); best = i; }
    }
    if (before && best <= before.at) best = before.at + Math.round(period * 0.5);
    if (best >= x.length) break;
    marks.push({ at: best, period, voiced: true, loud: loud(best, period) });
    at = best + period;
  }
  return { x, sr, marks, midi: pitched ? mid : null };
}

export interface Singing {
  /** the note; null = as it was spoken */
  midi: number | null;
  /** how long it has to be; absent = as long as it is. Only the vowels are held or cut short. */
  seconds?: number;
  /** 1 = dead on the note, 0 = with all of the glide it was spoken with */
  flat?: number;
  /** a slow tremble once the note is held */
  vibrato?: number;
  /** takes the beats of a held vowel in a loose order, so that seconds of it do not buzz: for pads */
  loose?: number;
}

/** From `from` to `to` (0..1 of the voice), sung. */
export function sing(v: Voice, from: number, to: number, o: Singing): Float32Array<ArrayBuffer> {
  const { x, sr } = v;
  const a = Math.floor(from * x.length), b = Math.max(a + 2, Math.floor(to * x.length));
  const inside = v.marks.filter((m) => m.at >= a && m.at < b);
  const flat = o.flat ?? 0.9;
  if (v.midi === null || !inside.some((m) => m.voiced)) return pluck(x.subarray(a, b), sr, o);

  const top = inside.reduce((n, m) => Math.max(n, m.voiced ? m.loud : 0), 0);
  const held = (m: Mark) => m.voiced && m.loud > top * 0.45;
  const step = inside.map((m, i) => (inside[i + 1]?.at ?? b) - m.at);
  const stretchy = step.reduce((n, s, i) => n + (held(inside[i]) ? s : 0), 0);
  const want = (o.seconds ?? (b - a) / sr) * sr;
  // a word shorter than its consonants alone can't be: those keep their time, up to a point
  const k = stretchy ? Math.min(60, Math.max(0.25, (want - (b - a - stretchy)) / stretchy)) : 1;

  const out = new Float32Array(Math.max(2, Math.round(want)));
  const rng = mulberry32(3);
  let pos = 0, i = 0, spent = 0;
  const lead = inside[0].at - a;
  while (i < inside.length && pos + lead < out.length) {
    let n = i;
    if (o.loose && held(inside[i])) {
      const t = i + Math.round((rng() * 2 - 1) * o.loose);
      if (inside[t] && held(inside[t])) n = t;
    }
    const m = inside[n];
    let apart = step[n];
    if (m.voiced) {
      const own = 69 + 12 * Math.log2(sr / m.period / 440);
      const t = pos / sr;
      const wave = o.vibrato ? o.vibrato * Math.min(1, Math.max(0, t - 0.25) / 0.3) * Math.sin(2 * Math.PI * 5.2 * t) : 0;
      const note = o.midi === null ? own : o.midi + (own - v.midi) * (1 - flat) + wave;
      apart = sr / hz(note);
    }
    // one beat, two of its lengths wide, under a bell; beats laid closer together would add up to more
    const w = Math.round(Math.max(m.period, m.voiced ? 0 : apart));
    const gain = m.voiced ? Math.min(1, apart / m.period) : 1;
    const c = Math.round(pos + lead);
    for (let j = -w; j < w; j++) {
      const q = c + j;
      if (q >= 0 && q < out.length) out[q] += (x[m.at + j] ?? 0) * gain * (0.5 + 0.5 * Math.cos((Math.PI * j) / w));
    }
    pos += apart;
    // how far that brings us in the recording
    spent += apart;
    while (i < inside.length) {
      const need = step[i] * (held(inside[i]) ? k : 1);
      if (spent < need) break;
      spent -= need;
      i++;
    }
  }
  const end = Math.min(out.length, Math.round(pos + lead + 0.01 * sr));
  return finish(out.slice(0, Math.max(2, end)), sr, 0.001, Math.min(0.03, end / sr / 4));
}

const strings = new WeakMap<ArrayBufferLike, Map<string, ReturnType<typeof steady>>>();
/** A sound with no pitch can't be sung: it strikes a string that has one, and is heard itself at the start. */
function pluck(x: Float32Array, sr: number, o: Singing): Float32Array<ArrayBuffer> {
  if (o.midi === null) return finish(new Float32Array(x), sr, 0.001, 0.01);
  const seconds = o.seconds ?? Math.max(0.25, x.length / sr);
  const key = `${x.byteOffset}|${x.length}`;
  let mine = strings.get(x.buffer);
  if (!mine) strings.set(x.buffer, (mine = new Map()));
  let s = mine.get(key);
  // struck by noise a string is all edge: softened, its note can be heard
  if (!s) { s = steady(x, sr, 3); through(s.x, sr, 'lp', 2200); mine.set(key, s); }
  const rate = 2 ** ((o.midi - s.root) / 12);
  const ring = Math.max(0.12, seconds * 0.5);
  const out = new Float32Array(Math.round(seconds * sr));
  for (let i = 0; i < out.length; i++) out[i] = read(s.x, (i * rate) % (s.x.length - 2)) * 0.6 * Math.exp(-i / sr / ring) + (x[i] ?? 0) * 0.8;
  return finish(out, sr, 0.001, Math.min(0.03, seconds / 4));
}
