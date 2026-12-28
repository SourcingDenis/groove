import { tl } from '../i18n.svelte';
import type { Store } from '../store/store';
import { notify, showToast } from './toast.svelte';

/**
 * A timeboxed sketch ("write first, edit later"): while it runs nothing can be deleted, so the only way is forward.
 * When it ends, it is time to listen back and edit. It is started in the project menu and counts in the top bar.
 */
export const SKETCH_CHOICES = [10, 20, 45];

export const sketch = $state({ until: null as number | null, now: 0 });
let tick: ReturnType<typeof setInterval> | undefined;

export function sketchClock(): string {
  const left = sketch.until === null ? 0 : Math.max(0, sketch.until - sketch.now);
  return `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`;
}

export function startSketch(store: Store, min: number) {
  clearInterval(tick);
  sketch.now = Date.now();
  sketch.until = sketch.now + min * 60000;
  store.sketchUntil = sketch.until;
  tick = setInterval(() => {
    sketch.now = Date.now();
    if (sketch.until !== null && sketch.now >= sketch.until) endSketch(store, true);
  }, 1000);
  showToast({ message: tl('Sketch for {n} min: keep going forward, nothing gets deleted.', { n: min }), undo: () => endSketch(store, false) }, 4000);
}

/** `done`: the time ran out, rather than someone ending it. */
export function endSketch(store: Store, done: boolean) {
  clearInterval(tick);
  sketch.until = null;
  store.sketchUntil = null;
  if (done) notify(tl('Time is up. Now listen back and edit.'), 8000);
}
