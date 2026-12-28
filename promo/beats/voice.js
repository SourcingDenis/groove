// The voices of the "voice" reels. Two recorded voices say the words (assets/voices), Groove's own vocal effects change them; a clip
// is eight bars of that with the list of what is said where, so that the reel can draw it. Rendered by promo/voice.cjs.
import { chorus, drive, echo, filter, pitchShift, reverb, vocode } from '../../src/lab/vocalfx.ts';

const SR = 44100;
/** stems come this late (see LATE in reels/howto.js); the voices wait for them */
const LATE = 0.02;
const mul = (x, g) => x.map((v) => v * g);
const pad = (x, n) => { const o = new Float32Array(Math.max(n, x.length)); o.set(x); return o; };
const add = (to, x, at, g = 1) => { for (let i = 0; i < x.length; i++) { const k = at + i; if (k >= 0 && k < to.length) to[k] += x[i] * g; } return to; };
const edges = (x, a = 0.002, z = 0.008) => { const o = Float32Array.from(x), n = o.length, p = Math.min(n, a * SR), q = Math.min(n, z * SR); for (let i = 0; i < p; i++) o[i] *= i / p; for (let i = 0; i < q; i++) o[n - 1 - i] *= i / q; return o; };

/** The recordings: the sound at 44.1 kHz and the time of every word. */
const DIR = '/promo/assets/voices', said = await (await fetch(`${DIR}/words.json`)).json(), tapes = {};
await Promise.all(Object.keys(said).map(async (n) => {
  const b = await new OfflineAudioContext(1, 1, SR).decodeAudioData(await (await fetch(`${DIR}/${n}.flac`)).arrayBuffer());
  tapes[n] = { x: b.getChannelData(0), words: said[n] };
}));
const spoken = (name) => tapes[name];
/** Word `k` of a recording, faded out where it has to end. */
const word = (name, k, seconds = 9) => { const { x, words } = tapes[name], a = Math.round(words[k].from * SR); return edges(x.slice(a, Math.min(Math.round(words[k].to * SR), a + Math.round(seconds * SR))), 0.003, 0.03); };
/** Where the vowel comes in: that is what the ear puts on the beat, not the consonant before it. */
function vowel(x) {
  const w = 220; let top = 0; const e = [];
  for (let i = 0; i + w < x.length; i += w) { let s = 0; for (let k = 0; k < w; k++) s += x[i + k] ** 2; e.push(s); top = Math.max(top, s); }
  return Math.min(0.07 * SR, Math.max(0, e.findIndex((v) => v > top * 0.35)) * w);
}
/** events: { s: step, l: steps, x: sound, text, n?: note, v?, tight?: starts exactly there }. Every `period` bars again, eight bars, twice round: the second time is kept. */
function clip({ bpm, period = 1, events, fx, also, level = 0.13 }) {
  const step = (60 / bpm / 4) * SR, eight = Math.round(128 * step), dry = new Float32Array(eight * 2);
  const list = Array.from({ length: 8 / period }, (_, k) => events.map((e) => ({ ...e, s: e.s + k * period * 16 }))).flat();
  const wetOnly = new Float32Array(eight * 2);
  for (const turn of [0, 1]) for (const e of list) {
    const at = Math.round(e.s * step) + turn * eight - (e.tight ? 0 : vowel(e.x));
    add(dry, e.x, at, e.v ?? 1); if (e.throw) add(wetOnly, e.x, at, e.v ?? 1);
  }
  let out = fx ? fx(dry, wetOnly, (60 / bpm) * 1000) : dry;
  if (!Array.isArray(out)) out = [out, out];
  out = out.map((x) => x.slice(eight, eight * 2));
  // one loudness for every clip, measured where something is said
  const w = 2205, es = []; for (let i = 0; i + w < eight; i += w) { let s = 0; for (let k = 0; k < w; k++) s += out[0][i + k] ** 2 + out[1][i + k] ** 2; es.push(s / 2 / w); }
  const top = Math.max(...es), loud = es.filter((v) => v > top * 0.03), g = level / Math.sqrt(loud.reduce((a, b) => a + b, 0) / loud.length), late = Math.round(LATE * SR);
  const pcm = new Int16Array(eight * 2);
  for (let i = 0; i < eight; i++) for (const c of [0, 1]) pcm[((i + late) % eight) * 2 + c] = Math.round(Math.tanh(out[c][i] * g * 1.1) / 1.1 * 32767);
  return { pcm, hits: list.filter((e) => e.text !== undefined).map(({ s, l, text, n = 60, v = 1, hue }) => ({ s, l, text, n: [n], v: Math.min(1, v), d: 0, r: 1, free: true, hue })), also };
}
const quiet = (x) => mul(x, 0.8);
const room = (size, mix) => (x) => reverb(x, SR, { size, damp: 0.5, mix });
/** whole phrases as people say them: every word where it falls */
const phrase = (r, at, bpm, o = {}) => { const st = 60 / bpm / 4; return r.words.map((w, i) => ({ s: at + w.from / st, l: Math.max(0.6, (w.to - w.from) / st - 0.1), text: w.text, x: i ? new Float32Array(1) : r.x, tight: true, ...o })); };

// ---------------------------------------------------------------- we are the machine
const CHORDS = [[57, 3, 'A min'], [53, 2, 'F maj'], [48, 2, 'C maj'], [55, 2, 'G maj']];
/** the root of each chord in the range of the voice: assets/voices/machine-<note>.flac */
const HELD = [45, 41, 48, 43];
const TRIAD = { 2: [0, 4, 7], 3: [0, 3, 7] };
/** how much of the voice itself is heard next to the vocoder */
const OWN = 0.75;
function hook() {
  const bpm = 124, st = 60 / bpm / 4;
  // where the words go, and how long there is for them
  const words = [['we', 0, 4], ['are', 4, 4], ['the', 8, 2], ['machine', 10, 6]];
  const plain = spoken('machine-plain'), flat = spoken('machine-note');
  const placed = (name) => words.map(([t, s, l], k) => ({ s, l: l - 0.3, text: t, x: word(name, k, l * st + 0.02) }));
  // consonants are quiet, so the highs of the voice are lifted before the bands listen; the voice itself, held on the root of the chord, keeps the words clear
  const bright = (x) => x.map((v, i) => v - 0.8 * (x[i - 1] ?? 0)), size = (a) => a.reduce((m, v) => m + v * v, 0) ** 0.5;
  const sing = (x, b) => { const n = x.length + 900, sung = vocode(pad(bright(x), n), SR, { note: CHORDS[b][0], chord: CHORDS[b][1], bands: 32, hiss: 0.12, mix: 1 }), soft = { kind: 0, cutoff: 7500, q: 0.6, wobble: 0, rate: 1 }, wet = filter(filter(sung, SR, soft), SR, soft), g = size(x) / size(wet); return edges(pad(x, n).map((v, i) => v * OWN + wet[i] * g)); };
  const sung = (bars) => Array.from({ length: bars }, (_, b) => placed(`machine-${HELD[b]}`).map((e) => ({ ...e, s: e.s + b * 16, x: sing(e.x, b) }))).flat();
  const chords = (bars) => ({ Chord: Array.from({ length: 8 }, (_, b) => { const c = CHORDS[b % bars]; return { s: b * 16, l: 15.6, n: TRIAD[c[1]].map((i) => c[0] + i), v: 1, d: 0, r: 1, free: true, text: c[2] }; }) });
  const wide = (x, _, beat) => { const e = echo(x, SR, { time: beat * 0.75, feedback: 0.35, mix: 0.22 }); return reverb(chorus(e, SR, { rate: 0.6, depth: 0.4, mix: 0.35 }), SR, { size: 0.55, damp: 0.5, mix: 0.16 }); };
  return {
    plain: () => clip({ bpm, events: phrase(plain, 1, bpm) }), flat: () => clip({ bpm, events: phrase(flat, 1, bpm) }), grid: () => clip({ bpm, events: placed('machine-45') }),
    chord: () => clip({ bpm, events: sung(1), fx: wide, also: chords(1), level: 0.15 }), moving: () => clip({ bpm, period: 4, events: sung(4), fx: wide, also: chords(4), level: 0.15 }),
  };
}
// ---------------------------------------------------------------- nobody goes home
function line() {
  const bpm = 126, long = spoken('party'), three = spoken('nobody-plain'), not = spoken('tonight-plain'), st = 60 / bpm / 4;
  // said in one breath: the phrase is moved as a whole, its words stay where the voice put them
  const nobody = (s) => phrase(three, s + 2, bpm);
  const no = (k, s) => { const x = word('tonight-plain', k); return { s, l: Math.min(5, x.length / SR / st), text: not.words[k].text, x, tight: true }; };
  const small = (x, _, beat) => reverb(echo(drive(x, { amount: 0.2, mix: 0.4 }), SR, { time: beat / 2, feedback: 0.25, mix: 0.12 }), SR, { size: 0.35, damp: 0.6, mix: 0.12 });
  return {
    long: () => clip({ bpm, period: 2, events: phrase(long, 0, bpm) }), three: () => clip({ bpm, events: phrase(three, 0, bpm) }), grid: () => clip({ bpm, events: nobody(0), fx: small }),
    turn: () => clip({ bpm, period: 4, events: [...nobody(0), ...nobody(16), ...nobody(32), no(0, 50), no(1, 54)], fx: small }),
  };
}
// ---------------------------------------------------------------- turn it up
export const PIECES = ['TURN', 'IT', 'UP'];
export function source() { const r = spoken('turn-loud'); return { ...r, cuts: [0, r.words[1].from, r.words[2].from, r.x.length / SR] }; }
/** the slice of TURN that is repeated, in seconds */
export const SLICE = [0.075, 0.175];
function chop() {
  const bpm = 128, st = 60 / bpm / 4, src = source(), cut = src.cuts.map((c) => Math.round(c * SR));
  const get = (k, l, semi = 0) => { const p = pitchShift(src.x.slice(cut[k], cut[k + 1]), semi); return edges(p.slice(0, Math.min(p.length, Math.round(l * st * SR)))); };
  const h = (k, s, l, semi = 0, v = 1) => ({ s, l, text: PIECES[k], hue: k, n: 60 + semi, v, x: get(k, l, semi), tight: true });
  const slice = edges(src.x.slice(...SLICE.map((c) => Math.round(c * SR))), 0.004, 0.012);
  const roll = (semi = 0) => [0, 1, 2, 3].map((i) => ({ ...h(0, 12 + i, 0.8, semi, 0.7 + i * 0.1), text: 'TU', x: pitchShift(slice, semi) }));
  const groove = (p = [0, 0, 0, 0, 0]) => [h(2, 2, 2.5, p[0]), h(2, 5, 0.95, p[1]), h(0, 6, 3, p[2]), h(2, 10, 2, p[3])];
  const fx = (x, _, beat) => reverb(echo(x, SR, { time: beat * 0.75, feedback: 0.3, mix: 0.16 }), SR, { size: 0.4, damp: 0.5, mix: 0.12 });
  return {
    plain: () => clip({ bpm, events: phrase(src, 0, bpm).map((e, k) => ({ ...e, text: PIECES[k], hue: k })) }),
    cut: () => clip({ bpm, events: [h(0, 0, 3.6), h(1, 5, 2), h(2, 10, 3.6)] }),
    groove: () => clip({ bpm, events: groove() }), roll: () => clip({ bpm, events: [...groove(), ...roll()] }),
    pitch: () => clip({ bpm, events: [...groove([0, 5, -5, 7]), ...roll(0)] }),
    after: () => clip({ bpm, period: 2, events: [...groove([0, 5, -5, 7]), ...roll(0), ...[...groove([0, 5, -5, 3]), ...roll(5)].map((e) => ({ ...e, s: e.s + 16 }))], fx }),
  };
}
// ---------------------------------------------------------------- down in the basement
function dark() {
  const bpm = 130, st = 60 / bpm / 4, LOW = -4;
  // pitched like a tape: lower is also longer. The whisper is another recording; its last word is moved to where the voice says it
  const make = (name, semi) => {
    const r = spoken(name), k = 2 ** (-semi / 12), x = semi ? pitchShift(r.x, semi) : r.x, c = Math.round(r.words[3].from * k * SR);
    return r.words.map((w, i) => ({ s: 2 + (w.from * k) / st, l: ((w.to - w.from) * k) / st - 0.1, text: w.text, tight: true, throw: i === 3, x: i === 0 ? edges(x.slice(0, c)) : i === 3 ? edges(x.slice(c)) : new Float32Array(1) }));
  };
  const normal = make('basement-plain', 0), low = make('basement-plain', LOW), whisper = make('basement-whisper', -3).map((e, i) => ({ ...e, s: low[i].s, text: undefined, v: 0.5 }));
  const grit = (x) => filter(drive(x, { amount: 0.4, mix: 0.5 }), SR, { kind: 1, cutoff: 130, q: 0.7, wobble: 0, rate: 1 });
  const tail = (x, last, beat) => {
    const e = echo(grit(last), SR, { time: beat * 0.75, feedback: 0.6, mix: 0.75 }), d = grit(last), y = grit(x);
    const thrown = filter(e.map((v, i) => v - d[i]), SR, { kind: 0, cutoff: 2600, q: 0.7, wobble: 0, rate: 1 });
    return reverb(y.map((v, i) => v + thrown[i]), SR, { size: 0.75, damp: 0.6, mix: 0.18 });
  };
  const o = { bpm, period: 2 };
  return { plain: () => clip({ ...o, events: normal }), low: () => clip({ ...o, events: low }), whisper: () => clip({ ...o, events: [...low, ...whisper] }), grit: () => clip({ ...o, events: [...low, ...whisper], fx: grit }), echo: () => clip({ ...o, events: [...low, ...whisper], fx: tail }) };
}
// ---------------------------------------------------------------- louder
function one() {
  const bpm = 130, st = 60 / bpm / 4, S = (n) => Math.round(n * st * SR);
  const w = edges(spoken('louder-plain').x), big = pad(w, S(20));
  const wash = reverb(big, SR, { size: 0.9, damp: 0.35, mix: 1 })[0], back = edges(Float32Array.from(wash.slice(0, S(18))).reverse(), 0.3, 0.004);
  // from just before the vowel, or the shortest ones would be only breath
  const bit = (l, semi = 0) => { const x = pitchShift(w, semi), a = Math.round((0.115 * SR) / 2 ** (semi / 12)); return edges(x.slice(a, a + S(l)), 0.003, 0.006); };
  const at = (text, s, l, x, v = 1, n = 60) => ({ text, s, l, x, v, n, tight: true });
  const swell = (s) => at('REDUOL', s + 14, 18, back, 1.5);
  const stutter = (s) => [...[0, 2, 4, 6].map((k) => at('LOU', s + k, 1.6, bit(1.6))), ...[8, 9, 10, 11].map((k) => at('L', s + k, 0.85, bit(0.85))), ...Array.from({ length: 8 }, (_, k) => at(k % 2 ? '' : 'L', s + 12 + k / 2, 0.45, bit(0.45), 0.9))];
  // eighths, sixteenths, thirty-seconds: an octave up on the way
  const riser = (s) => { const out = []; for (let k = 0; k < 32; k += k < 16 ? 2 : k < 24 ? 1 : 0.5) { const l = k < 16 ? 1.7 : k < 24 ? 0.85 : 0.45, semi = Math.round((k / 32) * 14); out.push(at('', s + k, l, bit(l, semi), 0.45 + 0.6 * (k / 32), 60 + semi)); } return out; };
  const fall = (() => { const o = new Float32Array(S(14)); let p = 0; for (let i = 0; i < o.length; i++) { const k = Math.floor(p); o[i] = k + 1 < w.length ? w[k] + (w[k + 1] - w[k]) * (p - k) : 0; p += 2 ** (-2.4 * Math.min(1, i / S(12))); } return edges(o, 0.002, 0.1); })();
  const boom = (() => { const x = pad(pitchShift(w, -10), S(30)), d = drive(x, { amount: 0.6, mix: 0.8 }); for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] += Math.sin(2 * Math.PI * (40 * t + 5 * (1 - Math.exp(-t * 18)))) * Math.exp(-t * 3) * 0.5; } return edges(reverb(d, SR, { size: 0.92, damp: 0.4, mix: 0.45 })[0], 0.001, 0.2); })();
  const small = room(0.4, 0.14), o = { bpm, period: 2, fx: small };
  return {
    plain: () => clip({ ...o, period: 1, events: [at('LOUDER', 4, 5, w)] }), swell: () => clip({ ...o, events: [at('LOUDER', 0, 5, w), swell(0)] }), stutter: () => clip({ ...o, period: 1, events: stutter(0) }),
    riser: () => clip({ ...o, events: riser(0) }), fall: () => clip({ ...o, period: 1, events: [at('LOUDER', 0, 14, fall)] }), boom: () => clip({ ...o, events: [at('LOUDER', 0, 26, boom)] }),
    all: () => clip({ ...o, period: 4, events: [...riser(0).map((e) => ({ ...e, v: e.v * 2.3 })), { ...swell(0), v: 1 }, at('LOUDER', 32, 14, boom, 1.2), at('LOUDER', 48, 8, fall.slice(0, S(8)), 2.3), ...stutter(48).filter((e) => e.s >= 56).map((e) => ({ ...e, v: e.v * 2.6 }))] }),
  };
}
const SETS = { 'voc-hook': hook, 'voc-line': line, 'voc-chop': chop, 'voc-dark': dark, 'voc-word': one };
const made = new Map();
/** the clips of a reel, made when they are asked for */
export const voices = (beat) => { if (!made.has(beat)) made.set(beat, SETS[beat]?.() ?? {}); return made.get(beat); };
