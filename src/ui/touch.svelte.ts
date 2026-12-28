import { FLAT_VEL, velocityAt } from '../live/pads';

/** Whether a pad plays louder the higher it is touched. Kept on the device. */
export const TOUCH_KEY = 'groove.touch';
function storage(): Storage | null {
  try { return localStorage; } catch { return null; }
}
const saved = (): boolean => { try { return storage()?.getItem(TOUCH_KEY) !== 'off'; } catch { return true; } };

export const touch = $state({ on: saved() });

export function setTouch(on: boolean) {
  touch.on = on;
  try { storage()?.setItem(TOUCH_KEY, on ? 'on' : 'off'); } catch { /* it holds until the page closes */ }
}

/** How hard this press on `el` is. `up`: the upper edge is the loud one (pads); on a keyboard it is the lower, nearer to the player. */
export function pressure(e: PointerEvent, el: Element, up = true): number {
  if (!touch.on || e.pointerType === 'mouse') return FLAT_VEL;
  const r = el.getBoundingClientRect();
  const h = r.height ? (r.bottom - e.clientY) / r.height : 1;
  return velocityAt(up ? h : 1 - h);
}
