export type LayoutPref = 'auto' | 'desktop' | 'mobile';
export const LAYOUT_KEY = 'groove.layout';
export const DESKTOP_QUERY = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';

export function readPref(storage: Pick<Storage, 'getItem'> | null): LayoutPref {
  try {
    const v = storage?.getItem(LAYOUT_KEY);
    if (v === 'desktop' || v === 'mobile' || v === 'auto') return v;
  } catch { /* storage blocked */ }
  return 'auto';
}

/** The desktop shell is used on wide screens with a mouse, unless the person forced a layout. */
export function useDesktop(pref: LayoutPref, matches: boolean): boolean {
  return pref === 'desktop' ? true : pref === 'mobile' ? false : matches;
}
