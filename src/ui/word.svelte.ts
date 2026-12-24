import type { Heard } from '../automix';
import type { Half, WordCut, WordPart, WordSounds } from '../lab/word';

export type WordStep = 1 | 2 | 3 | 4 | 5;
export interface WordTake { blob: Blob; x: Float32Array; sampleRate: number; seconds: number }

/**
 * Where the person is on the way from a word to a track (ui/WordTrack.svelte). Kept outside the component: a look at
 * another view must not lose the take.
 */
export const flow = $state({
  open: false,
  step: 1 as WordStep,
  word: 'groove',
  /** where the word is in the take, and its cut */
  cut: { from: 0, cut: 0.5, to: 1 } as WordCut,
  /** the parts that are not made of their usual half */
  half: {} as Partial<Record<WordPart, Half>>,
  genre: 'house',
  seed: 1,
});

/** Audio and what was made of it: big and never changed in place, so not proxied. */
let take = $state.raw<WordTake | null>(null);
let made = $state.raw<{ sounds: WordSounds; shapes: Partial<Record<WordPart, number[]>>; heard: Partial<Record<WordPart, Heard>>; /** what they were made of */ sig: string } | null>(null);
/** the project this run made: another style or another cut goes into it instead of making a new one */
let project = $state.raw<string | null>(null);
export const wordData = {
  get take() { return take; }, set take(v) { take = v; },
  get made() { return made; }, set made(v) { made = v; },
  get project() { return project; }, set project(v) { project = v; },
};

/** Begins with a new word. */
export function startWord() {
  flow.open = true;
  flow.step = 1;
  flow.word = 'groove';
  flow.half = {};
  take = null;
  made = null;
  project = null;
}
