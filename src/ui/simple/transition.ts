import { tick } from 'svelte';

type WithTransitions = Document & { startViewTransition?: (update: () => Promise<void>) => unknown };

/**
 * Screen changes cross-fade where the browser can do it. Not for people who ask for less motion, and not after a swipe that
 * has moved the screen already (`skip`). The screens stay usable while it runs.
 */
export function transition(run: () => void, skip = false) {
  const d = document as WithTransitions;
  if (skip || !d.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { run(); return; }
  d.startViewTransition(async () => { run(); await tick(); });
}
