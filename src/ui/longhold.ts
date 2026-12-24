/**
 * A button that does one thing on a tap and another for as long as it is held. `start` runs once the press has lasted
 * HOLD_MS and `end` when it lifts, whatever way that happens; the click that would follow a hold is swallowed.
 */
export const HOLD_MS = 350;

export function longhold(node: HTMLElement, on: { start: () => void; end: () => void }) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let held = false;
  let swallow = false;
  const down = (e: PointerEvent) => {
    if (e.button || !e.isPrimary) return;
    swallow = false;
    clearTimeout(timer);
    timer = setTimeout(() => { held = swallow = true; on.start(); }, HOLD_MS);
  };
  const up = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!held) return;
    held = false;
    on.end();
  };
  const click = (e: MouseEvent) => {
    // detail 0: the keyboard pressed it, no finger was there
    if (!swallow || e.detail === 0) return;
    swallow = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  // a long press opens the browser's own menu on a phone
  const menu = (e: Event) => { if (held || timer) e.preventDefault(); };
  node.addEventListener('pointerdown', down);
  node.addEventListener('click', click, true);
  node.addEventListener('contextmenu', menu);
  // on the window: the finger may lift anywhere, and the page may be left in the middle of a hold
  const ends = ['pointerup', 'pointercancel', 'blur'] as const;
  for (const n of ends) window.addEventListener(n, up);
  return {
    update(next: typeof on) { on = next; },
    destroy() {
      up();
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('click', click, true);
      node.removeEventListener('contextmenu', menu);
      for (const n of ends) window.removeEventListener(n, up);
    },
  };
}
