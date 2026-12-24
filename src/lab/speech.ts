import { mulberry32 } from './generate';
import { type Cyrillic, isVowel, type Phone, speak } from './letters';
import { MAX_SLICES } from '../slices';

/**
 * A voice computed from text, with no recording and no network: every sound of speech is a handful of resonances
 * (formants) and some noise, and the voice glides from one to the next. Two ways to sound: a throat (pulses through
 * resonators, after Klatt, 1980) and a chip (a few plain waves started anew with every pulse, as home computers of 1982
 * talked). Which sounds a text is made of: letters.ts. Pure maths, tested in Node.
 */

export const SPEECH_RATE = 22050;
export const MAX_SPEECH = 160;

export type VoiceGroup = 'female' | 'male' | 'robot';
export interface SpeechVoice {
  id: string;
  name: string;
  group: VoiceGroup;
  /** the note it speaks at, MIDI */
  note: number;
  /** how much shorter than a man's the throat is: moves every resonance */
  size: number;
  /** 0..1: air in the voice; 1 is a whisper */
  breath: number;
  source: 'throat' | 'buzz' | 'chip';
  /** voices sounding at once, in semitones from the note */
  chord?: number[];
  /** what the Melody knob starts at */
  inflect: number;
  grit?: number;
}
export const VOICES: SpeechVoice[] = [
  { id: 'chip', name: 'Chip 82', group: 'robot', note: 45, size: 1, breath: 0, source: 'chip', inflect: 0.4, grit: 0.15 },
  { id: 'monolith', name: 'Monolith', group: 'robot', note: 36, size: 0.95, breath: 0.03, source: 'buzz', inflect: 0 },
  { id: 'pocket', name: 'Pocket', group: 'robot', note: 60, size: 1.2, breath: 0, source: 'chip', inflect: 0.7, grit: 0.25 },
  { id: 'trio', name: 'Trio', group: 'robot', note: 48, size: 1.05, breath: 0.03, source: 'buzz', chord: [0, 7, 12], inflect: 0 },
  { id: 'mira', name: 'Mira', group: 'female', note: 56, size: 1.16, breath: 0.08, source: 'throat', inflect: 1 },
  { id: 'vesna', name: 'Vesna', group: 'female', note: 60, size: 1.22, breath: 0.05, source: 'throat', inflect: 1.3 },
  { id: 'hush', name: 'Hush', group: 'female', note: 56, size: 1.14, breath: 1, source: 'throat', inflect: 1 },
  { id: 'oles', name: 'Oles', group: 'male', note: 45, size: 1, breath: 0.05, source: 'throat', inflect: 1 },
  { id: 'nick', name: 'Nick', group: 'male', note: 49, size: 1.05, breath: 0.04, source: 'throat', inflect: 1.2 },
  { id: 'bas', name: 'Bas', group: 'male', note: 38, size: 0.9, breath: 0.07, source: 'throat', inflect: 0.7 },
];
export const voiceById = (id: string): SpeechVoice => VOICES.find((v) => v.id === id) ?? VOICES[0];

export interface SpeechKnobs {
  /** 1 = as people talk */
  speed: number;
  /** semitones from the voice's own note */
  pitch: number;
  /** 1 = as the voice is; the upper resonances */
  throat: number;
  /** 1 = as the voice is; how far the mouth opens */
  mouth: number;
  /** 0..1 */
  grit: number;
  /** 0 = every word on one note */
  inflect: number;
}
export interface SpeechSettings extends SpeechKnobs { voice: string; reverse: boolean }
export const KNOBS: { key: keyof SpeechKnobs; label: string; min: number; max: number; step: number }[] = [
  { key: 'speed', label: 'Speed', min: 0.4, max: 2.2, step: 0.02 },
  { key: 'pitch', label: 'Pitch', min: -12, max: 12, step: 1 },
  { key: 'inflect', label: 'Melody', min: 0, max: 2, step: 0.02 },
  { key: 'throat', label: 'Throat', min: 0.6, max: 1.6, step: 0.02 },
  { key: 'mouth', label: 'Mouth', min: 0.5, max: 2, step: 0.02 },
  { key: 'grit', label: 'Grit', min: 0, max: 1, step: 0.01 },
];
export function knobsOf(voice: string): SpeechKnobs {
  const v = voiceById(voice);
  return { speed: 1, pitch: 0, throat: 1, mouth: 1, grit: v.grit ?? 0, inflect: v.inflect };
}
/** Another voice with other knobs, still able to be understood. */
export function rollVoice(seed: number, not = ''): SpeechSettings {
  const rng = mulberry32(seed);
  const pool = VOICES.filter((v) => v.id !== not);
  const v = pool[Math.floor(rng() * pool.length)];
  const between = (a: number, b: number) => Math.round((a + (b - a) * rng()) * 50) / 50;
  return {
    voice: v.id, reverse: false, speed: between(0.75, 1.35), pitch: Math.round(-5 + 10 * rng()), throat: between(0.82, 1.25), mouth: between(0.75, 1.4),
    grit: rng() < 0.4 ? between(0.1, 0.6) : v.grit ?? 0, inflect: rng() < 0.35 ? 0 : between(0.3, 1.6),
  };
}

// --- the sounds ---

type F3 = [number, number, number];
interface Sound {
  /** resonances, Hz; `to`: where a gliding vowel ends */
  f: F3; to?: F3;
  ms: number;
  /** loudness of the voice, of breath through the mouth and of hiss at the teeth */
  av: number; ah?: number; af?: number;
  /** where the hiss is, Hz, and how wide */
  hiss?: [number, number];
  /** a stop: this long a hold (with a hum if voiced), then the burst */
  hold?: number; hum?: number;
  /** 0..1: the mouth is shut and only the low part of the voice gets out (through the nose) */
  dull?: number;
}
const v = (f: F3, ms: number, to?: F3): Sound => ({ f, ms, av: 1, ...(to ? { to } : {}) });
const S_: [number, number] = [6800, 3000], SH_: [number, number] = [3300, 1700], F_: [number, number] = [6000, 7000];
export const SOUNDS: Record<string, Sound> = {
  IY: v([290, 2250, 2950], 125), IH: v([400, 1950, 2550], 90), EH: v([550, 1780, 2480], 105), AE: v([690, 1680, 2420], 145), AA: v([730, 1130, 2450], 145),
  AH: v([620, 1200, 2450], 95), AO: v([590, 880, 2450], 145), UH: v([440, 1050, 2250], 90), UW: v([320, 950, 2250], 125), ER: v([480, 1330, 1680], 135), AX: v([500, 1400, 2450], 58),
  EY: v([490, 1900, 2500], 150, [330, 2200, 2750]), AY: v([720, 1220, 2450], 175, [400, 2000, 2600]), OY: v([560, 880, 2400], 185, [380, 1950, 2550]),
  AW: v([720, 1270, 2450], 175, [420, 900, 2300]), OW: v([540, 1050, 2350], 155, [370, 820, 2300]),
  a: v([720, 1250, 2500], 115), e: v([530, 1780, 2500], 105), y: v([380, 1930, 2550], 95), i: v([290, 2250, 2950], 105), o: v([530, 880, 2450], 115), u: v([330, 740, 2300], 105), yy: v([340, 1500, 2400], 95),

  W: { f: [320, 650, 2250], ms: 60, av: 0.6 }, Y: { f: [270, 2250, 2950], ms: 55, av: 0.6 }, R: { f: [340, 1080, 1500], ms: 65, av: 0.7 }, L: { f: [370, 1080, 2700], ms: 62, av: 0.6 },
  // a tongue that taps: see `put` in layOut
  RR: { f: [480, 1400, 2350], ms: 18, av: 0.75 },
  M: { f: [270, 1000, 2200], ms: 76, av: 0.6, dull: 0.85 }, N: { f: [270, 1600, 2600], ms: 78, av: 0.6, dull: 0.85 }, NG: { f: [270, 2050, 2650], ms: 84, av: 0.6, dull: 0.8 },
  V: { f: [300, 1000, 2250], ms: 62, av: 0.42, af: 0.12, dull: 0.2, hiss: F_ }, DH: { f: [300, 1350, 2550], ms: 45, av: 0.42, af: 0.08, hiss: F_ },
  Z: { f: [280, 1600, 2550], ms: 78, av: 0.32, af: 0.42, hiss: S_ }, ZH: { f: [300, 1800, 2400], ms: 78, av: 0.32, af: 0.42, hiss: SH_ },
  GH: { f: [420, 1250, 2450], ms: 78, av: 0.3, ah: 0.5 },
  F: { f: [320, 1000, 2250], ms: 88, av: 0, af: 0.24, hiss: F_ }, TH: { f: [320, 1350, 2550], ms: 85, av: 0, af: 0.18, hiss: [7000, 6000] },
  S: { f: [320, 1600, 2550], ms: 98, av: 0, af: 0.72, hiss: S_ }, SH: { f: [320, 1800, 2400], ms: 100, av: 0, af: 0.8, hiss: SH_ },
  HH: { f: [500, 1400, 2450], ms: 58, av: 0, ah: 0.55 }, KH: { f: [450, 1400, 2300], ms: 85, av: 0, ah: 0.22, af: 0.5, hiss: [1700, 1000] },

  P: { f: [300, 850, 2150], ms: 14, av: 0, af: 0.85, hiss: [1100, 1800], hold: 62 }, B: { f: [280, 850, 2150], ms: 9, av: 0.3, af: 0.35, hiss: [800, 1400], hold: 50, hum: 0.2 },
  T: { f: [320, 1750, 2650], ms: 18, av: 0, af: 0.8, hiss: [4800, 3500], hold: 52 }, D: { f: [280, 1750, 2650], ms: 11, av: 0.3, af: 0.45, hiss: [4200, 3000], hold: 42, hum: 0.2 },
  // т and д are made at the teeth: duller and drier than t and d
  t: { f: [310, 1500, 2550], ms: 10, av: 0, af: 0.5, hiss: [3600, 3500], hold: 62 }, d: { f: [280, 1500, 2550], ms: 8, av: 0.3, af: 0.35, hiss: [3400, 3000], hold: 48, hum: 0.2 },
  K: { f: [320, 1900, 2350], ms: 24, av: 0, af: 0.75, hiss: [2000, 1000], hold: 56 }, G: { f: [280, 1900, 2350], ms: 15, av: 0.3, af: 0.45, hiss: [1900, 1000], hold: 44, hum: 0.2 },
  CH: { f: [320, 1850, 2500], ms: 72, av: 0, af: 0.85, hiss: SH_, hold: 44 }, JH: { f: [290, 1850, 2500], ms: 52, av: 0.3, af: 0.5, hiss: SH_, hold: 38, hum: 0.2 },
  TS: { f: [320, 1650, 2550], ms: 78, av: 0, af: 0.75, hiss: S_, hold: 42 }, DZ: { f: [290, 1650, 2550], ms: 56, av: 0.3, af: 0.42, hiss: S_, hold: 36, hum: 0.2 },
};
/** English stops with a puff of air after them. */
const PUFF = new Set(['P', 'T', 'K']);

/** Made with the lips: soft, they stay darker than the rest. */
const LIPS = new Set(['P', 'B', 'M', 'V', 'F']);

/** A stretch of the sound with one setting of the throat. */
interface Part { at: number; len: number; f: F3; to: F3; av: number; ah: number; af: number; hiss: [number, number]; vowel: boolean; stress: boolean; mute: boolean; dull: number }

export interface SpokenWord { text: string; /** seconds */ from: number; to: number }
export interface Speech { x: Float32Array<ArrayBuffer>; words: SpokenWord[] }

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function layOut(text: string, cyr: Cyrillic, speed: number) {
  const parts: Part[] = [];
  const words: SpokenWord[] = [];
  /** sentences: from, to, a question */
  const phrases: { from: number; to: number; ask: boolean }[] = [];
  let t = 0, began = 0;
  // consonants can't be hurried or drawn out as much as vowels
  const quick = 1 / speed, tight = quick ** 0.6;
  const put = (len: number, p: Partial<Part> & { f: F3 }) => {
    parts.push({ at: t, len, to: p.f, av: 0, ah: 0, af: 0, hiss: S_, vowel: false, stress: false, mute: false, dull: 0, ...p });
    t += len;
  };
  const spoken = speak(text, cyr);
  spoken.forEach((w, wi) => {
    let from = -1;
    const last = w.rest > 0 || wi === spoken.length - 1;
    w.phones.forEach((p: Phone, i) => {
      const s = SOUNDS[p.id];
      const next = w.phones[i + 1];
      const f: F3 = p.soft ? [Math.min(s.f[0], 300), LIPS.has(p.id) ? 1750 : 2150, 2800] : s.f;
      if (s.hold) {
        // nothing to hold back at the very start, or after a rest
        const first = !parts.length || (i === 0 && spoken[wi - 1]?.rest > 0);
        if (!first) put((s.hold / 1000) * tight, { f, av: s.hum ?? 0, dull: 0.95, mute: !s.hum });
      }
      if (from < 0) from = t;
      if (p.id === 'RR') {
        // open, shut, open; twice where it has to stand on its own
        const taps = i === 0 ? 2 : 1;
        if (PUFF.has(w.phones[i - 1]?.id) || w.phones[i - 1]?.id === 't') put(0.018, { f, ah: 0.4 });
        for (let n = 0; n < taps; n++) { put((s.ms / 1000) * tight * (taps === 1 ? 1.4 : 1), { f, av: s.av }); put(0.022, { f, av: 0.06, dull: 0.5 }); }
        put(0.012, { f, av: s.av });
        return;
      }
      const english = !!next && isVowel(next.id) && next.id === next.id.toUpperCase();
      const hiss = p.id === 'K' || p.id === 'G' ? [next && isVowel(next.id) ? clamp(SOUNDS[next.id].f[1] * 1.1, 1100, 2700) : 1900, 900] as [number, number] : s.hiss ?? S_;
      const vowel = isVowel(p.id);
      // the last syllable before a rest is drawn out
      const tail = last && !w.phones.slice(i + 1).some((q) => isVowel(q.id)) && vowel ? 1.4 : 1;
      const len = (s.ms / 1000) * (vowel ? quick * (p.stress ? 1.2 : 0.85) * tail : s.hold ? 1 : tight * (s.dull && !s.af && i === 0 ? 1.25 : 1));
      put(len, { f, to: s.to ?? f, av: s.av * (vowel && !p.stress ? 0.8 : 1), ah: s.ah ?? 0, af: s.af ?? 0, hiss, vowel, stress: !!p.stress, dull: s.dull ?? 0 });
      if (PUFF.has(p.id) && english && w.phones[i - 1]?.id !== 'S') put(0.032 * tight, { f: SOUNDS[next.id].f, ah: 0.4 });
    });
    words.push({ text: w.text, from, to: t });
    if (last) {
      phrases.push({ from: began, to: t, ask: w.ask });
      if (w.rest && wi < spoken.length - 1) put((w.rest === 2 ? 0.32 : 0.15) * quick, { f: parts.at(-1)!.to, mute: true });
      began = t;
    }
  });
  return { parts, words, phrases, seconds: t };
}

/** A line through points; smooth between them. */
function glide(points: [number, number][]) {
  let k = 0;
  return (t: number) => {
    while (k < points.length - 2 && t >= points[k + 1][0]) k++;
    const [a, va] = points[k], [b, vb] = points[k + 1] ?? points[k];
    const q = b > a ? clamp((t - a) / (b - a), 0, 1) : 1;
    return va + (vb - va) * (0.5 - 0.5 * Math.cos(Math.PI * q));
  };
}

/** Two poles: one resonance, at full level at 0 Hz. */
class Resonator {
  private a = 1; private b = 0; private c = 0; private y1 = 0; private y2 = 0;
  set(hz: number, width: number) {
    const r = Math.exp((-Math.PI * width) / SPEECH_RATE);
    this.c = -r * r;
    this.b = 2 * r * Math.cos((2 * Math.PI * Math.min(hz, SPEECH_RATE * 0.46)) / SPEECH_RATE);
    this.a = 1 - this.b - this.c;
  }
  run(x: number) {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** The text said by a voice. The first word starts at 0; nothing to say gives an empty sound. */
export function say(text: string, cyr: Cyrillic, set: SpeechSettings): Speech {
  const voice = voiceById(set.voice);
  const { parts, words, phrases, seconds } = layOut(text.slice(0, MAX_SPEECH), cyr, clamp(set.speed, 0.25, 4));
  if (!parts.length) return { x: new Float32Array(0), words: [] };
  const sr = SPEECH_RATE;
  const n = Math.ceil((seconds + 0.06) * sr);
  const rng = mulberry32(11);

  // where the resonances go: steady inside a sound, gliding across its edges
  const lines: [number, number][][] = [[], [], []];
  for (const p of parts) {
    if (p.mute && p.len > 0.1) continue;
    const edge = Math.min(p.vowel ? 0.045 : p.dull ? 0.008 : 0.02, p.len * 0.4);
    for (let k = 0; k < 3; k++) lines[k].push([p.at + edge, p.f[k]], [p.at + p.len - edge, p.to[k]]);
  }
  const formant = lines.map(glide);

  // the melody: a slope down the sentence, a hill on every stressed syllable, and a fall or a question at its end
  const tune: [number, number][] = [];
  for (const ph of phrases) {
    const slope = (t: number) => 1.5 - 3 * ((t - ph.from) / Math.max(0.2, ph.to - ph.from));
    const inside = parts.filter((p) => p.vowel && p.at >= ph.from - 1e-6 && p.at < ph.to);
    tune.push([ph.from, slope(ph.from)]);
    inside.forEach((p, i) => {
      const end = i === inside.length - 1;
      tune.push([p.at + p.len * 0.4, slope(p.at) + (p.stress ? 3 : 0)]);
      if (end) tune.push([p.at + p.len, ph.ask ? 7 : -5]);
    });
  }
  const melody = glide(tune.sort((a, b) => a[0] - b[0]));

  const base = voice.note + set.pitch;
  const chord = voice.chord ?? [0];
  const phase = chord.map(() => 0);
  const chip = voice.source === 'chip';
  const tracts = Array.from({ length: 5 }, () => new Resonator());
  const teeth = [new Resonator(), new Resonator()];
  const voiced = new Float32Array(n), hissed = new Float32Array(n);
  const f = [0, 0, 0];
  const osc = [0, 0, 0];
  const whisper = voice.breath >= 1;
  let av = 0, ah = 0, af = 0, dull = 0, low = 0, low2 = 0, tilt = 0, hz = 100, was = 0, was2 = 0, k = -1;
  const FRAME = 64;
  let next = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    while (k < parts.length - 1 && t >= (parts[k + 1]?.at ?? Infinity)) {
      k++;
      const [mid, wide] = parts[k].hiss;
      const size = 1 + (set.throat - 1) * 0.5;
      if (parts[k].af) for (const r of teeth) r.set(mid * size, wide);
    }
    const p = parts[k];
    const live = !p.mute && t < seconds;
    if (i >= next) {
      next = i + FRAME;
      f[0] = clamp(formant[0](t) * voice.size * set.mouth, 120, 2600);
      f[1] = clamp(formant[1](t) * voice.size * set.throat, 400, 6500);
      f[2] = clamp(formant[2](t) * voice.size * (1 + (set.throat - 1) * 0.6), 900, 8000);
      tracts[0].set(f[0], 70); tracts[1].set(f[1], 95); tracts[2].set(f[2], 150);
      tracts[3].set(3500 * voice.size, 260); tracts[4].set(4500 * voice.size, 350);
      hz = 440 * 2 ** ((base + set.inflect * melody(t) - 69) / 12);
    }
    // loudness follows in a few milliseconds, the burst of a stop at once
    const soon = 1 / (0.004 * sr);
    av += ((live ? (whisper ? 0 : p.av) : 0) - av) * soon;
    ah += ((live ? p.ah + (whisper ? p.av * 0.55 : 0) : 0) - ah) * soon;
    af += ((live ? p.af : 0) - af) * (p.af > af && p.len < 0.03 ? 1 : soon);
    dull += (p.dull - dull) * soon;
    const noise = rng() * 2 - 1;

    let source = 0;
    for (let c = 0; c < chord.length; c++) {
      phase[c] += (hz * (chord[c] ? 2 ** (chord[c] / 12) : 1)) / sr;
      if (phase[c] >= 1) { phase[c] -= 1; if (chip) osc[0] = osc[1] = osc[2] = 0; }
      if (voice.source === 'buzz') source += phase[c] < 0.12 ? 1 - phase[c] / 0.06 : 0;
      else if (!chip) { const q = phase[c] / 0.62; if (q < 1) source += q * (2 - 3 * q); }
    }
    if (chip) {
      // three waves at the resonances, all begun again with every pulse
      for (let c = 0; c < 3; c++) osc[c] += f[c] / sr;
      const fade = 1 - 0.75 * phase[0];
      const s = Math.sin(2 * Math.PI * osc[0]) + (1 - dull) * (0.6 * Math.sin(2 * Math.PI * osc[1]) + (osc[2] % 1 < 0.5 ? 0.16 : -0.16));
      voiced[i] = av * fade * s * 0.5 + ah * noise * 0.35;
    } else {
      tilt += (source / chord.length - tilt) * (voice.source === 'buzz' ? 0.75 : 0.5);
      let y = av * (tilt + voice.breath * noise * (phase[0] < 0.6 ? 1 : 0.4)) + ah * noise * 0.5;
      for (const r of tracts) y = r.run(y);
      low += (y - low) * 0.1; low2 += (low - low2) * 0.1;
      y += (low2 * 1.3 - y) * dull;
      // what the lips do: highs rise with the frequency
      voiced[i] = y - 0.6 * was; was = y;
    }
    // hiss does not depend on the throat: a band of noise, without its lows
    const h = teeth[1].run(teeth[0].run(noise * af));
    hissed[i] = h - was2; was2 = h;
  }

  // the two halves are brought to their levels: vowels at one loudness whatever the voice, hiss as the table says
  const loudness = (x: Float32Array, take: (p: Part) => boolean) => {
    let s = 0, m = 0;
    for (const p of parts) if (take(p)) for (let i = Math.floor(p.at * sr); i < Math.min(n, (p.at + p.len) * sr); i++) { s += x[i] * x[i]; m++; }
    return Math.sqrt(s / Math.max(1, m));
  };
  const vowels = loudness(voiced, (p) => p.vowel);
  const gv = vowels > 1e-6 ? 0.2 / vowels : 1;
  const x = new Float32Array(n);
  for (const p of parts) {
    const a = Math.floor(p.at * sr), b = Math.min(n, Math.floor((p.at + p.len) * sr));
    let gh = 0;
    if (p.af) {
      let s = 0;
      for (let i = a; i < b; i++) s += hissed[i] * hissed[i];
      gh = (0.13 * p.af) / Math.max(1e-6, Math.sqrt(s / Math.max(1, b - a)));
    }
    for (let i = a; i < b; i++) x[i] = voiced[i] * gv + hissed[i] * gh;
  }
  for (let i = Math.floor(seconds * sr); i < n; i++) x[i] = voiced[i] * gv;
  dirty(x, clamp(set.grit, 0, 1));

  let top = 1e-6;
  for (const s of x) top = Math.max(top, Math.abs(s));
  const fade = Math.round(0.004 * sr);
  for (let i = 0; i < n; i++) x[i] *= (0.89 / top) * Math.min(1, (n - 1 - i) / fade);
  if (!set.reverse) return { x, words };
  const long = n / sr;
  return { x: x.reverse(), words: words.map((w) => ({ text: w.text, from: long - w.to, to: long - w.from })).reverse() };
}

/** Grit: pushed into the ceiling, fewer steps of loudness, fewer samples. */
function dirty(x: Float32Array, grit: number) {
  if (grit <= 0) return;
  let top = 1e-6;
  for (const s of x) top = Math.max(top, Math.abs(s));
  const push = 1 + 9 * grit * grit, full = Math.tanh(push);
  const steps = 2 ** (7 - 5 * grit);
  const hold = 1 + 3.5 * grit;
  let held = 0, at = 0;
  for (let i = 0; i < x.length; i++) {
    if (i >= at) { held = Math.round((Math.tanh((x[i] / top) * push) / full) * steps) / steps; at += hold; }
    x[i] = held;
  }
}

// --- onto a track ---

/** Which words share a slice when there are more of them than slices: the shortest neighbours go together. */
export function wordSlices(words: SpokenWord[]): SpokenWord[] {
  const out = words.map((w) => ({ ...w }));
  while (out.length > MAX_SLICES) {
    let best = 0;
    for (let i = 1; i < out.length - 1; i++) if (out[i + 1].to - out[i].from < out[best + 1].to - out[best].from) best = i;
    const [b] = out.splice(best + 1, 1);
    out[best] = { text: `${out[best].text} ${b.text}`, from: out[best].from, to: b.to };
  }
  return out;
}

export interface Placed {
  /** where the sample is cut, 0..1 */
  cuts: number[];
  hits: { step: number; slice: number }[];
  /** the steps of the loop the phrase makes: whole bars, never more than the clip has */
  length: number;
  /** words the clip had no room for */
  left: number;
}
/** The phrase in a clip: every word on the 16th nearest to where it was said. */
export function placeWords(slices: SpokenWord[], seconds: number, bpm: number, clip: number): Placed {
  const step = 60 / bpm / 4;
  const start = slices[0]?.from ?? 0;
  const hits: Placed['hits'] = [];
  slices.forEach((w, slice) => {
    const at = Math.max((hits.at(-1)?.step ?? -1) + 1, Math.round((w.from - start) / step));
    if (at < clip) hits.push({ step: at, slice });
  });
  const end = Math.max((hits.at(-1)?.step ?? 0) + 1, Math.floor((seconds - start) / step));
  let length = 16;
  while (length < end) length *= 2;
  return { cuts: slices.slice(1).map((w) => w.from / seconds), hits, length: Math.min(clip, length), left: slices.length - hits.length };
}
