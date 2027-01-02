/**
 * The signs: small moving drawings that say what Groove is busy with (Sign.svelte draws them).
 * One sign, one process, everywhere: a tape is always "sound is being written to a file".
 */
export type SignName =
  /** sound is written to a file; `at` = how much of it is done, 0-1 */
  | 'tape'
  /** the count-in; `at` = how many clicks were heard */
  | 'metronome'
  /** the microphone records; `at` = how loud it hears you, 0-1 */
  | 'mic'
  /** the mix is listened to and set */
  | 'faders'
  /** another program or a server is looked for, or something is sent to it */
  | 'radio'
  /** a beat is being opened */
  | 'record'
  /** a sound is being made */
  | 'waves';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** the hub of a reel, and a reel with the whole tape on it */
export const HUB = 3.5;
export const FULL = 8;
/** A reel that holds this part of the tape: the tape keeps its area, so the radius grows fast at first and slowly later. */
export const reel = (part: number): number => Math.sqrt(HUB ** 2 + clamp01(part) * (FULL ** 2 - HUB ** 2));
/** The two reels as rings round their hubs: what is left to write, and what is written. Nobody knows how much: half and half. */
export function reels(at?: number): { r: number; w: number }[] {
  const done = at === undefined || !Number.isFinite(at) ? 0.5 : clamp01(at);
  return [1 - done, done].map((part) => { const r = reel(part); return { r: (r + HUB) / 2, w: r - HUB }; });
}

/** How far the arm leans to a side, degrees. */
export const SWING = 24;
/** Where the arm is going after `clicks` clicks: it waits on the left, and every click sends it across, to arrive with the next one. */
export const swing = (clicks: number): number => (clicks > 0 && clicks % 2 === 1 ? SWING : -SWING);

/** What a peak of the microphone fills the sign to: from -48 dB (a quiet room) to -6 dB, in decibels as an ear has it. */
export const micLevel = (peak: number): number => (peak > 0 ? clamp01((20 * Math.log10(peak) + 48) / 42) : 0);
