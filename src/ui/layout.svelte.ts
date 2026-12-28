import { DESKTOP_QUERY, LAYOUT_KEY, PHONE_QUERY, SPLIT_QUERY, densityFor, isHandheld, readPref, useDesktop, type LayoutPref } from './layout';

function storage(): Storage | null {
  try { return localStorage; } catch { return null; }
}

const mq = typeof matchMedia === 'function' ? matchMedia(DESKTOP_QUERY) : null;
const phoneMq = typeof matchMedia === 'function' ? matchMedia(PHONE_QUERY) : null;

const coarseMq = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
const splitMq = typeof matchMedia === 'function' ? matchMedia(SPLIT_QUERY) : null;
const now = () => {
  const handheld = typeof screen !== 'undefined' && isHandheld(phoneMq?.matches ?? false, screen.width, screen.height, coarseMq?.matches ?? false);
  return {
    wide: mq?.matches ?? false,
    phone: handheld || (phoneMq?.matches ?? false),
    handheld,
    split: !handheld && (splitMq?.matches ?? false),
    // the browser was asked for the desktop site: the page is far wider than the screen, so everything on it is tiny
    shrunk: handheld && innerWidth > Math.max(screen.width, screen.height) * 1.05,
  };
};

/** Reactive layout choice: `layout.wide`, `layout.phone` and `layout.split` flip when the window changes, `layout.pref` when the person chooses. */
export const layout = $state({ pref: readPref(storage()) as LayoutPref, ...now() });
const update = () => void Object.assign(layout, now());
for (const q of [mq, phoneMq, coarseMq, splitMq]) q?.addEventListener('change', update);
if (typeof window !== 'undefined') window.addEventListener('resize', update); // a phone that folds, "Desktop site" switched

export const isDesktop = () => useDesktop(layout.pref, layout.wide, layout.handheld);

const applyDensity = () => {
  if (typeof document !== 'undefined') document.documentElement.dataset.density = densityFor(isDesktop());
};
applyDensity();
$effect.root(() => { $effect(applyDensity); });

export function setLayoutPref(pref: LayoutPref) {
  layout.pref = pref;
  try { storage()?.setItem(LAYOUT_KEY, pref); } catch { /* ignore */ }
}
