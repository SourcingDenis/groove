/**
 * The sound made on the start page: a wave drawn by hand, sent through a wavetable, a folder and FM. It is a patch of the
 * app's own modelled synth, and travels into the app in a link next to the beat. Pure, tested.
 */
import { encodeWave, fitted, isDrawn } from '../engine/drawn';
import type { LeadCfg } from '../presets';

/** What the page does not change: a plain, clear lead, so that what is drawn is what is heard. */
const BASE: LeadCfg = {
  kind: 'lead', osc: 'sawtooth', Q: 1, base: 1500, octaves: 2, sustain: 0.6, release: 0.3, portamento: 0, decay: 0.5,
  model: 1, unison: 3, detune: 9, width: 0.7, drive: 0.15, vibrato: 0,
};
/** what the page's pads change; percent and tenths, as the knobs of the app count them */
export interface FirstSound { drawn: string; table: number; morph: number; fold: number; fm: number; ratio: number }

/** as if a finger had drawn it */
export const FIRST_WAVE = fitted(Array.from({ length: 64 }, (_, i) => {
  const t = (2 * Math.PI * i) / 64;
  return Math.sin(t) + 0.45 * Math.sin(2 * t + 0.7) + 0.3 * Math.sin(5 * t + 0.4);
}));
export const startSound = (): FirstSound => ({ drawn: encodeWave(FIRST_WAVE), table: 1, morph: 0, fold: 0, fm: 0, ratio: 2 });

export const soundPatch = (s: FirstSound): LeadCfg => ({ ...BASE, ...s });

const pct = (v: number) => Math.round(v * 100);
export const encodeSound = (s: FirstSound) => [s.drawn, s.table, pct(s.morph), pct(s.fold), pct(s.fm), Math.round(s.ratio * 10)].join('.');
export function decodeSound(code: string): FirstSound | null {
  const [drawn, ...rest] = code.split('.');
  if (!isDrawn(drawn) || rest.length !== 5 || !rest.every((x) => /^\d{1,3}$/.test(x))) return null;
  const [table, morph, fold, fm, ratio] = rest.map(Number);
  if (table > 5 || Math.max(morph, fold, fm) > 100 || ratio < 5 || ratio > 80) return null;
  return { drawn, table, morph: morph / 100, fold: fold / 100, fm: fm / 100, ratio: ratio / 10 };
}

/** The line it plays over the beat: step, note, steps long. */
export const PHRASE: [step: number, midi: number, len: number][] = [
  [0, 69, 3], [3, 72, 2], [6, 76, 2], [8, 74, 3], [11, 72, 1], [12, 69, 2], [14, 67, 2],
];
export const PHRASE_VEL = 0.85;
