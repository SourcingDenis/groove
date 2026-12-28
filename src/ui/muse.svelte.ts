import { grow, type Branch, type Distance } from '../lab/muse';
import { newSeed, type MoodId } from '../lab/generate';
import type { Key } from '../model';

/** A phrase on the path, with the track it sounds on. */
export type Node = Branch & { id: number; track: number };

/** What the Muse page holds while you are elsewhere in the app. */
export const muse = $state({
  /** the path: the first seed, then every branch grown from; the last one is the phrase on screen */
  trail: [] as Node[],
  kept: [] as Node[],
  branches: [] as Node[],
  distance: 'near' as Distance,
  seed: newSeed(),
  /** hear the phrase over the other parts of the scene */
  together: true,
});

let counter = 0;
export const node = (b: Branch, track: number): Node => ({ ...b, id: ++counter, track });

/** A phrase from another page becomes the first one on the path, with its branches ready. */
export function plantMuse(phrase: Branch, track: number, key: Key, mood: MoodId) {
  const first = node(phrase, track);
  muse.seed = newSeed();
  muse.trail = [first];
  muse.branches = grow(phrase, muse.distance, { key, mood, seed: muse.seed }).map((b) => node(b, track));
}
