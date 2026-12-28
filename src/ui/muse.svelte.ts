import type { Branch, Distance } from '../lab/muse';
import { newSeed } from '../lab/generate';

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
  /** what grows: the notes, or the world around them */
  tab: 'notes' as 'notes' | 'worlds',
  worldSeed: newSeed(),
  /** hear the phrase over the other parts of the scene */
  together: true,
});

let counter = 0;
export const node = (b: Branch, track: number): Node => ({ ...b, id: ++counter, track });
