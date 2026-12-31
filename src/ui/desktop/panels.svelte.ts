import { clampHeight, PANELS_KEY, readPanels, type Docked, type Panels } from './panels';

const storage = (): Storage | null => { try { return localStorage; } catch { return null; } };

export const panels = $state(readPanels(storage()));

/** `keep` false: a divider that is still being dragged. */
export function setPanel(view: Docked, change: Partial<Panels>, keep = true) {
  Object.assign(panels[view], change);
  panels[view].height = clampHeight(panels[view].height);
  if (keep) try { storage()?.setItem(PANELS_KEY, JSON.stringify(panels)); } catch { /* holds until the page closes */ }
}
