import { MediaQuery } from 'svelte/reactivity';
import { startGrid } from '../../lab/firstgrid';
import { startSound } from '../../lab/firstsound';

/** What the visitor has made on the start page: the beat of the first screen plays under the sound of the second. */
export const mine = $state({ grid: startGrid(), sound: startSound() });

/** sixteen pads across a phone are too small for a finger: half a bar goes round there */
const narrow = new MediaQuery('(max-width: 640px)');
export const myBeat = () => mine.grid.map((row) => row.slice(0, narrow.current ? 8 : 16));

let ctx: AudioContext | null = null;
/** One for the whole page, so a press on the first screen lets the second one sound as well. Call it from a press. */
export function audio(): AudioContext {
  ctx ??= new AudioContext({ latencyHint: 'interactive' });
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  return ctx;
}
export const audible = () => ctx?.state === 'running';
export function closeAudio() {
  void ctx?.close();
  ctx = null;
}
