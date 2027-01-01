import type { ViewId } from '../Nav.svelte';

/**
 * The editor under a screen and the sound beside it, on a computer. Clips, Map, Song and Mix share both; each remembers
 * for itself whether they are open and how high the editor is. Pure, so it is tested.
 */
export type Docked = 'create' | 'map' | 'arrange' | 'mix';
export interface Panels { /** the editor is open */ dock: boolean; /** the sound is open */ sound: boolean; /** the editor's share of the height */ height: number }
export const PANELS_KEY = 'groove.panels';
/** where the height was kept while only Clips had an editor */
const OLD_HEIGHT_KEY = 'groove.dock';

export const isDocked = (v: ViewId): v is Docked => v === 'create' || v === 'map' || v === 'arrange' || v === 'mix';
export const clampHeight = (v: number) => Math.min(0.8, Math.max(0.22, v));

/** Clips open with everything, as ever; Map with the sound of its places; Song and Mix with room for themselves. */
const defaults = (): Record<Docked, Panels> => ({
  create: { dock: true, sound: true, height: 0.55 },
  map: { dock: false, sound: true, height: 0.4 },
  arrange: { dock: false, sound: false, height: 0.5 },
  mix: { dock: false, sound: false, height: 0.45 },
});

export function readPanels(s: Pick<Storage, 'getItem'> | null): Record<Docked, Panels> {
  const out = defaults();
  try {
    const old = parseFloat(s?.getItem(OLD_HEIGHT_KEY) ?? '');
    if (Number.isFinite(old)) out.create.height = clampHeight(old);
    const saved = JSON.parse(s?.getItem(PANELS_KEY) ?? '{}') as Partial<Record<Docked, Partial<Panels>>> | null;
    for (const v of ['create', 'map', 'arrange', 'mix'] as const) {
      const p = saved?.[v];
      if (typeof p?.dock === 'boolean') out[v].dock = p.dock;
      if (typeof p?.sound === 'boolean') out[v].sound = p.sound;
      if (typeof p?.height === 'number' && Number.isFinite(p.height)) out[v].height = clampHeight(p.height);
    }
  } catch { /* storage blocked, or not ours */ }
  return out;
}
