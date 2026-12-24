// The synth sounds of the promo beats. Every bass, lead and bell is built from several kinds of synthesis at once;
// `methods` counts them and `checkComplex` refuses a simple one.
import { encodeWave, fitted } from '../../src/engine/drawn.ts';
import { clampPatch } from '../../src/lab/genome.ts';
import { preset } from './lib.js';

/** A wave drawn from its harmonics: [number, level, phase in cycles]. */
export const drawn = (...parts) => encodeWave(fitted(Array.from({ length: 64 }, (_, i) => parts.reduce((v, [n, a, ph = 0]) => v + a * Math.sin(2 * Math.PI * ((n * i) / 64 + ph)), 0))));
const bass = (o) => ({ ...preset('bass', 'sawx'), ...o });
const lead = (o) => ({ ...preset('lead', 'squarex'), ...o });
const poly = (o) => ({ ...preset('chord', 'padx'), ...o });

export const BASS = {
  // a drawn wave folded by every hit, over a clean sub, with a knock at the front
  undertow: bass({ osc: 'sine', drawn: drawn([1, 1], [2, 0.55, 0.1], [3, 0.3], [5, 0.22, 0.25], [7, 0.12]), unison: 2, detune: 9, width: 0.35, sub: 0.75, fold: 0.42, fm: 0.22, ratio: 2, osc2: 0.3, wave2: 9, semi: 12, layer: 5, lmix: 0.45, base: 240, octaves: 3, Q: 2.4, decay: 0.22, sustain: 0.28, release: 0.08, fdecay: 0.16, drive: 0.4, age: 0.2 }),
  // squelch: a resonant filter over a folded saw and a ringing square
  redline: bass({ osc: 'sawtooth', unison: 1, detune: 5, width: 0, sub: 0.25, fold: 0.28, osc2: 0.35, wave2: 1, semi: 12, ring: 0.22, morph: 0.45, table: 0, scan: 0.3, base: 230, octaves: 3.9, Q: 10.5, decay: 0.24, sustain: 0.12, release: 0.06, fdecay: 0.2, drive: 0.7, age: 0.25 }),
  // the low stab under it: growl, metal and a choir from the cellar
  beast: bass({ osc: 'square', unison: 2, detune: 14, width: 0.5, sub: 0.8, fold: 0.5, fm: 0.3, ratio: 0.5, osc2: 0.5, wave2: 8, semi: 7, layer: 0, lmix: 0.5, base: 340, octaves: 2.6, Q: 3, decay: 0.4, sustain: 0.5, release: 0.15, fdecay: 0.45, drive: 0.65 }),
  // talks: vowels travelling while the note lasts
  talker: bass({ osc: 'square', drawn: drawn([1, 1], [3, 0.5, 0.2], [4, 0.35], [6, 0.2, 0.4], [9, 0.12]), unison: 2, detune: 8, width: 0.3, sub: 0.75, morph: 0.85, table: 1, scan: 0.7, fold: 0.18, osc2: 0.25, wave2: 5, semi: 12, base: 460, octaves: 2.1, Q: 2.2, decay: 0.34, sustain: 0.55, release: 0.1, fdecay: 0.24, lfo: 4.4, lcut: 0.22, drive: 0.35 }),
  // dub: nearly a sine, but it breathes and folds
  well: bass({ osc: 'sine', drawn: drawn([1, 1], [2, 0.35, 0.25], [3, 0.16], [4, 0.08, 0.1]), unison: 1, detune: 5, width: 0, sub: 0.7, fold: 0.24, fm: 0.14, ratio: 1, layer: 4, lmix: 0.2, base: 260, octaves: 1.6, Q: 1.1, decay: 0.5, sustain: 0.7, release: 0.16, fdecay: 0.5, lfo: 0.5, lcut: 0.2, drive: 0.5, age: 0.5 }),
  // a reese that never stands still
  teeth: bass({ osc: 'sawtooth', unison: 5, detune: 22, width: 0.75, sub: 0.8, morph: 0.75, table: 4, scan: 0.85, fold: 0.3, osc2: 0.5, wave2: 4, semi: 0, base: 300, octaves: 1.8, Q: 3.4, decay: 0.45, sustain: 0.8, release: 0.14, fdecay: 0.5, lfo: 4.67, lcut: 0.5, drive: 0.55, age: 0.3 }),
  // house: a rubbery FM bass with a pulse in it
  rubber: bass({ osc: 'square', unison: 2, detune: 7, width: 0.25, sub: 0.7, pwm: 0.6, fm: 0.42, ratio: 1, fold: 0.2, osc2: 0.3, wave2: 7, semi: 12, layer: 5, lmix: 0.3, base: 330, octaves: 2.9, Q: 2, decay: 0.22, sustain: 0.32, release: 0.08, fdecay: 0.17, drive: 0.35, age: 0.35 }),
};
export const LEAD = {
  // the running sequence: a drawn wave through glass, plucked by its filter
  sequence: lead({ osc: 'sawtooth', drawn: drawn([1, 1], [2, 0.7, 0.15], [4, 0.45], [5, 0.3, 0.3], [8, 0.22]), unison: 3, detune: 11, width: 0.8, morph: 0.55, table: 2, scan: 0.5, fold: 0.2, osc2: 0.4, wave2: 0, semi: 7, base: 520, octaves: 3.4, Q: 3.2, attack: 0.003, decay: 0.16, sustain: 0.2, release: 0.16, fdecay: 0.13, portamento: 0, drive: 0.2, chorus: 0.25, age: 0.25, vibrato: 0 }),
  // a singing line: folded pulse with breath over it
  singer: lead({ osc: 'sawtooth', unison: 2, detune: 9, width: 0.6, pwm: 0.75, fold: 0.25, osc2: 0.35, wave2: 5, semi: 12, layer: 1, lmix: 0.45, base: 900, octaves: 2, Q: 1.6, attack: 0.03, decay: 0.4, sustain: 0.7, release: 0.45, portamento: 0.07, vibrato: 16, chorus: 0.45, age: 0.4, drive: 0.2, fdecay: 0.5 }),
  // metal that screams
  siren: lead({ osc: 'sawtooth', unison: 2, detune: 15, width: 0.6, fold: 0.55, fm: 0.35, ratio: 3.5, ring: 0.6, osc2: 0.35, wave2: 8, semi: 13, layer: 6, lmix: 0.4, ftype: 1, base: 1000, octaves: 2, Q: 2.4, attack: 0.004, decay: 0.3, sustain: 0.45, release: 0.25, portamento: 0.05, vibrato: 0, lfo: 6.2, lpitch: 0.18, lshape: 1, drive: 0.55 }),
  // glass flute with a wavetable inside
  flute: lead({ osc: 'triangle', drawn: drawn([1, 1], [2, 0.3, 0.2], [3, 0.24], [5, 0.1]), unison: 2, detune: 6, width: 0.5, morph: 0.5, table: 5, scan: 0.6, fm: 0.16, ratio: 2, layer: 1, lmix: 0.7, base: 1500, octaves: 1.4, Q: 0.9, attack: 0.035, decay: 0.4, sustain: 0.7, release: 0.4, portamento: 0.05, vibrato: 18, chorus: 0.35, age: 0.4, lfo: 5.1, lamp: 0.12 }),
  // the hook of the house beat: fifths, pulse, fold and an ensemble
  sunrise: lead({ osc: 'sawtooth', drawn: drawn([1, 1], [2, 0.6], [3, 0.5, 0.1], [4, 0.3], [6, 0.25, 0.2], [9, 0.15]), unison: 5, detune: 17, width: 0.95, morph: 0.6, table: 0, scan: 0.45, fold: 0.16, osc2: 0.45, wave2: 0, semi: 12, layer: 6, lmix: 0.25, base: 760, octaves: 2.9, Q: 1.8, attack: 0.004, decay: 0.24, sustain: 0.4, release: 0.24, fdecay: 0.24, portamento: 0.01, vibrato: 6, drive: 0.25, chorus: 0.35 }),
  // alien answers for the breaks
  signal: lead({ osc: 'square', unison: 2, detune: 10, width: 0.7, ring: 0.65, osc2: 0.3, wave2: 3, semi: 19, fm: 0.3, ratio: 1.5, morph: 0.6, table: 5, scan: 0.7, base: 1100, octaves: 2.2, Q: 2.2, attack: 0.005, decay: 0.3, sustain: 0.4, release: 0.35, portamento: 0.06, vibrato: 0, lfo: 5.8, lpitch: 0.14, lcut: 0.2, chorus: 0.35, drive: 0.25 }),
};
// a Bell track is struck or plain FM; these are the whole synth playing bells: FM, a ringing second oscillator, a struck sample
export const BELL = {
  frost: poly({ osc: 'triangle', drawn: drawn([1, 1], [4, 0.35], [7, 0.2, 0.2], [11, 0.12]), unison: 2, detune: 5, width: 0.9, fm: 0.5, ratio: 3.5, ring: 0.35, osc2: 0.3, wave2: 6, semi: 19, layer: 6, lmix: 0.6, tine: 0.45, base: 2600, octaves: 1.6, Q: 0.7, attack: 0.003, decay: 0.5, sustain: 0, release: 0.6, fdecay: 0.35, drift: 0, chorus: 0.3, level: -6, drive: 0.05 }),
  iron: poly({ osc: 'square', unison: 2, detune: 9, width: 0.8, fm: 0.62, ratio: 5.3, ring: 0.6, osc2: 0.45, wave2: 8, semi: 6, fold: 0.25, layer: 6, lmix: 0.7, tine: 0.2, base: 1900, octaves: 2, Q: 1.4, attack: 0.003, decay: 0.34, sustain: 0, release: 0.4, fdecay: 0.22, drift: 0, level: -7, drive: 0.3 }),
  kalimba: poly({ osc: 'triangle', unison: 2, detune: 4, width: 0.7, fm: 0.34, ratio: 6, osc2: 0.25, wave2: 7, semi: 12, morph: 0.5, table: 2, scan: 0.3, layer: 5, lmix: 0.55, tine: 0.35, base: 1700, octaves: 1.7, Q: 0.8, attack: 0.003, decay: 0.32, sustain: 0, release: 0.35, fdecay: 0.2, drift: 0, age: 0.5, chorus: 0.2, level: -6, drive: 0.15 }),
  temple: poly({ osc: 'triangle', drawn: drawn([1, 1], [3, 0.4, 0.3], [5, 0.25], [8, 0.2, 0.1], [13, 0.1]), unison: 3, detune: 8, width: 1, fm: 0.42, ratio: 1.4, ring: 0.45, osc2: 0.35, wave2: 6, semi: 16, layer: 2, lmix: 0.4, tine: 0.4, base: 2100, octaves: 1.3, Q: 0.8, attack: 0.003, decay: 0.6, sustain: 0, release: 1.2, fdecay: 0.8, drift: 0.2, lfo: 3.2, lamp: 0.2, level: -7, drive: 0 }),
};
export const PAD = {
  choir: poly({ osc: 'triangle', unison: 3, detune: 11, width: 0.95, morph: 0.6, table: 5, scan: 0.8, layer: 0, lmix: 0.9, base: 1300, octaves: 0.9, Q: 0.7, attack: 0.25, decay: 0.6, sustain: 0.85, release: 1.2, drift: 0.4, chorus: 0.45, lfo: 0.4, lamp: 0.12, level: -9, drive: 0 }),
  bowed: poly({ osc: 'sawtooth', unison: 3, detune: 13, width: 0.9, layer: 2, lmix: 0.9, osc2: 0.35, wave2: 6, semi: 12, base: 900, octaves: 1.1, Q: 0.9, attack: 0.3, decay: 0.6, sustain: 0.85, release: 1.2, drift: 0.5, age: 0.4, level: -10, drive: 0.1 }),
  grains: poly({ osc: 'sawtooth', unison: 3, detune: 14, width: 1, layer: 3, lmix: 1, morph: 0.6, table: 2, scan: 0.8, base: 1000, octaves: 1.2, Q: 0.8, attack: 0.2, decay: 0.6, sustain: 0.75, release: 1.2, drift: 0.4, lfo: 2.6, lamp: 0.3, chorus: 0.35, level: -10, drive: 0 }),
  dub: poly({ osc: 'sawtooth', unison: 4, detune: 17, width: 0.8, osc2: 0.4, wave2: 0, semi: 7, layer: 7, lmix: 0.45, fold: 0.12, base: 420, octaves: 2.6, Q: 2.4, attack: 0.003, decay: 0.2, sustain: 0, release: 0.16, fdecay: 0.15, drift: 0.4, age: 0.4, level: -4, drive: 0.4 }),
  tape: poly({ osc: 'triangle', drawn: drawn([1, 1], [2, 0.4], [3, 0.2, 0.2], [6, 0.12]), unison: 2, detune: 6, width: 0.7, fm: 0.22, ratio: 1, layer: 4, lmix: 0.28, tine: 0.4, base: 950, octaves: 1.7, Q: 0.8, attack: 0.004, decay: 0.55, sustain: 0.3, release: 0.45, fdecay: 0.4, age: 0.75, chorus: 0.35, lfo: 0.7, lpitch: 0.1, level: -6, drive: 0.3 }),
  brass: poly({ osc: 'sawtooth', unison: 3, detune: 11, width: 0.7, pwm: 0.35, osc2: 0.35, wave2: 0, semi: 12, layer: 7, lmix: 0.25, base: 460, octaves: 2.9, Q: 1.3, attack: 0.006, decay: 0.26, sustain: 0.25, release: 0.2, fdecay: 0.2, age: 0.5, chorus: 0.35, level: -6, drive: 0.3 }),
};
/** noise that grows: a breath with nothing under it but its filter */
export const RISE = lead({ osc: 'sawtooth', unison: 7, detune: 35, width: 1, morph: 1, table: 4, scan: 1, fold: 0.6, fm: 0.8, ratio: 7.3, layer: 1, lmix: 1, ftype: 2, base: 900, octaves: 1, Q: 1.2, attack: 0.3, decay: 1, sustain: 0.9, release: 0.3, portamento: 0, vibrato: 0, lfo: 8, lpitch: 0.5, lamp: 0.3, drive: 0.2 });

/** The kinds of synthesis at work in a patch. */
export function methods(c) {
  const at = (k, v = 0.05) => (c[k] ?? 0) >= v;
  return [
    c.drawn && 'drawn wave', at('morph') && 'wavetable', at('scan') && 'wave scan', at('fold') && 'wavefolder', at('fm') && 'FM', at('ring') && 'ring modulation',
    at('osc2') && 'second oscillator', at('lmix') && 'sample layer', at('pwm') && 'pulse width', (at('lpitch') || at('lcut') || at('lamp')) && 'own movement', c.unison > 1 && 'unison', at('chorus') && 'ensemble', at('tine') && 'tine',
  ].filter(Boolean);
}
export function checkComplex(p) {
  return p.tracks.flatMap((t) => {
    const role = t.name.startsWith('Bell') ? 'bell' : t.kind;
    if (!['bass', 'lead', 'bell'].includes(role) || t.name === 'Riser') return [];
    const m = t.patch ? methods(t.patch) : [];
    if (m.length < 5) throw new Error(`${t.name} is too simple: ${m.join(', ')}`);
    // the app itself must be able to load it as it is
    const safe = clampPatch(t.patch, t.kind);
    for (const k of Object.keys(t.patch)) if (safe?.[k] !== t.patch[k]) throw new Error(`${t.name}: ${k} ${t.patch[k]} is out of range (${safe?.[k]})`);
    return [`${t.name}: ${m.join(' + ')}`];
  });
}
