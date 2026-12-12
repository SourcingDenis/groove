import { DESKTOP_QUERY, LAYOUT_KEY, readPref, useDesktop, type LayoutPref } from './layout';

function storage(): Storage | null {
  try { return localStorage; } catch { return null; }
}

const mq = typeof matchMedia === 'function' ? matchMedia(DESKTOP_QUERY) : null;

/** Reactive layout choice: `layout.desktop` flips when the window or the preference changes. */
export const layout = $state({ pref: readPref(storage()) as LayoutPref, wide: mq?.matches ?? false });
mq?.addEventListener('change', () => (layout.wide = mq.matches));

export const isDesktop = () => useDesktop(layout.pref, layout.wide);

export function setLayoutPref(pref: LayoutPref) {
  layout.pref = pref;
  try { storage()?.setItem(LAYOUT_KEY, pref); } catch { /* ignore */ }
}
