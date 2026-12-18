import { DESKTOP_QUERY, LAYOUT_KEY, PHONE_QUERY, densityFor, readPref, useDesktop, type LayoutPref } from './layout';

function storage(): Storage | null {
  try { return localStorage; } catch { return null; }
}

const mq = typeof matchMedia === 'function' ? matchMedia(DESKTOP_QUERY) : null;
const phoneMq = typeof matchMedia === 'function' ? matchMedia(PHONE_QUERY) : null;

/** Reactive layout choice: `layout.wide` and `layout.phone` flip when the window changes, `layout.pref` when the person chooses. */
export const layout = $state({ pref: readPref(storage()) as LayoutPref, wide: mq?.matches ?? false, phone: phoneMq?.matches ?? false });
mq?.addEventListener('change', () => (layout.wide = mq.matches));
phoneMq?.addEventListener('change', () => (layout.phone = phoneMq.matches));

export const isDesktop = () => useDesktop(layout.pref, layout.wide);

const applyDensity = () => {
  if (typeof document !== 'undefined') document.documentElement.dataset.density = densityFor(isDesktop());
};
applyDensity();
$effect.root(() => { $effect(applyDensity); });

export function setLayoutPref(pref: LayoutPref) {
  layout.pref = pref;
  try { storage()?.setItem(LAYOUT_KEY, pref); } catch { /* ignore */ }
}
