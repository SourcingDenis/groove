import type { State } from '../../model';

/** What the map says to the panels beside it: the clips of the place where the dot stands, null between places; and how many times it was walked. */
export const mapView = $state<{ here: State | null; walks: number }>({ here: null, walks: 0 });

/** How many bars a tap on the map takes to get there; remembered on this device. */
export const GLIDES = [1, 4, 8];
const KEY = 'groove.glide';

function remembered(): number {
  try { const n = Number(localStorage.getItem(KEY)); return GLIDES.includes(n) ? n : 1; } catch { return 1; }
}
export const glide = $state({ bars: remembered() });
export function setGlide(bars: number) {
  glide.bars = bars;
  try { localStorage.setItem(KEY, String(bars)); } catch { /* private mode: for this visit only */ }
}
