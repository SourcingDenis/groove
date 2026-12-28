export type LayoutPref = 'auto' | 'desktop' | 'mobile';
export const LAYOUT_KEY = 'groove.layout';
export const DESKTOP_QUERY = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';

/** A phone is a narrow screen, or a short touch screen: turned sideways it is wider than 600 px but still only ~400 px tall. */
export const PHONE_MAX_WIDTH = 599;
export const PHONE_MAX_HEIGHT = 500;
export const PHONE_QUERY = `(max-width: ${PHONE_MAX_WIDTH}px), (max-height: ${PHONE_MAX_HEIGHT}px) and (pointer: coarse)`;
/** Room for two panes of the phone's interface: a tablet either way up, not a small window, where one pane reads better. */
export const SPLIT_QUERY = '(min-width: 900px) and (min-height: 600px), (min-width: 600px) and (min-height: 900px)';
/** PHONE_QUERY for code that has numbers instead of a media query (and for the tests that pin the rule down). */
export const isPhoneScreen = (width: number, height: number, coarse: boolean): boolean =>
  width <= PHONE_MAX_WIDTH || (height <= PHONE_MAX_HEIGHT && coarse);

/** The longest short side of a phone's screen; the smallest tablets and unfolded phones start well above it. */
export const PHONE_MAX_SIDE = 500;
/**
 * A phone in the hand, whatever width its browser claims: with "Desktop site" on, the page is about 980 px wide,
 * but the screen is still small and touched. Such a device always gets the phone's interface.
 */
export const isHandheld = (phoneScreen: boolean, screenWidth: number, screenHeight: number, coarse: boolean): boolean =>
  coarse && (phoneScreen || (Math.min(screenWidth, screenHeight) > 0 && Math.min(screenWidth, screenHeight) <= PHONE_MAX_SIDE));

export function readPref(storage: Pick<Storage, 'getItem'> | null): LayoutPref {
  try {
    const v = storage?.getItem(LAYOUT_KEY);
    if (v === 'desktop' || v === 'mobile' || v === 'auto') return v;
  } catch { /* storage blocked */ }
  return 'auto';
}

/** The desktop shell is used on wide screens with a mouse, unless the person forced a layout. Never on a phone. */
export function useDesktop(pref: LayoutPref, matches: boolean, handheld = false): boolean {
  if (handheld) return false;
  return pref === 'desktop' ? true : pref === 'mobile' ? false : matches;
}

export type Density = 'touch' | 'pointer';
/** Touch (44 px targets) on the mobile layout, Pointer (24 px) on the desktop layout. */
export const densityFor = (desktop: boolean): Density => (desktop ? 'pointer' : 'touch');
