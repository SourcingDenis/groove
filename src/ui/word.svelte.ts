import type { Role, Word } from '../lab/wordtrack';

/** Record, build, chop. */
export type WordStep = 1 | 2 | 3;
export interface WordTake { blob: Blob; x: Float32Array; sampleRate: number; seconds: number }

/**
 * Where the person is on the way from a word to a track (ui/WordTrack.svelte). Kept outside the component: a look at
 * another view must not lose the take.
 */
export const flow = $state({
  open: false,
  step: 1 as WordStep,
  /** what it is called; '' = nobody said */
  word: '',
  /** where the word is in the take, 0..1 */
  from: 0,
  to: 1,
  genre: 'house',
  /** the beat under it */
  seed: 1,
  /** which take of each part is on */
  seeds: {} as Partial<Record<Role, number>>,
});

/** Audio and what was read out of it: big and never changed in place, so not proxied. */
let take = $state.raw<WordTake | null>(null);
let word = $state.raw<Word | null>(null);
/** the project this run made: another style or another crop goes into it instead of making a new one */
let project = $state.raw<string | null>(null);
export const wordData = {
  get take() { return take; }, set take(v) { take = v; },
  get word() { return word; }, set word(v) { word = v; },
  get project() { return project; }, set project(v) { project = v; },
};

/** Which part a sample is, by its id. A project holds that id, so undo and redo come back to the right part. */
export const roleOfSample = new Map<string, Role>();

/** Begins with a new word. */
export function startWord() {
  flow.open = true;
  flow.step = 1;
  flow.word = '';
  flow.seeds = {};
  take = null;
  word = null;
  project = null;
}
