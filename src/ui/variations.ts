import { tl } from '../i18n.svelte';
import { newSeed } from '../lab/generate';
import type { Distance } from '../lab/develop';
import type { Store } from '../store/store';
import { tasteOf } from './critic.svelte';
import { notify, notifyUndo } from './toast.svelte';

/** Variations of a clip into the empty scenes below it, with a notice that says where they are. Returns what was done in each. */
export function writeVariations(store: Store, track: number, scene: number, count: number, distance: Distance = 'develop', mode: 'clones' | 'chain' = 'clones'): { scene: number; moves: string[] }[] {
  const made = store.variationsBelow(track, scene, mode, count, newSeed(), distance, tasteOf);
  if (!made.length) { notify(tl('No empty scenes below this clip')); return made; }
  notifyUndo(tl('Variations in scenes {a}–{b}', { a: made[0].scene + 1, b: made[made.length - 1].scene + 1 }), store);
  return made;
}
