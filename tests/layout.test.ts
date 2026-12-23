import { describe, expect, it } from 'vitest';
import { isHandheld, isPhoneScreen, LAYOUT_KEY, PHONE_MAX_HEIGHT, PHONE_MAX_WIDTH, PHONE_QUERY, readPref, useDesktop } from '../src/ui/layout';

describe('layout choice', () => {
  it('follows the screen on auto', () => {
    expect(useDesktop('auto', true)).toBe(true);
    expect(useDesktop('auto', false)).toBe(false);
  });
  it('can be forced either way', () => {
    expect(useDesktop('desktop', false)).toBe(true);
    expect(useDesktop('mobile', true)).toBe(false);
  });
  it('is never the desktop one on a phone, whatever was chosen', () => {
    for (const pref of ['auto', 'desktop', 'mobile'] as const) expect(useDesktop(pref, true, true)).toBe(false);
  });
  it('reads the stored preference and survives bad storage', () => {
    expect(readPref({ getItem: (k) => (k === LAYOUT_KEY ? 'mobile' : null) })).toBe('mobile');
    expect(readPref({ getItem: () => 'weird' })).toBe('auto');
    expect(readPref({ getItem: () => { throw new Error('blocked'); } })).toBe('auto');
    expect(readPref(null)).toBe('auto');
  });
});

describe('a phone in the hand', () => {
  it('is known by its screen when the browser shows the desktop site', () => {
    expect(isHandheld(false, 412, 915, true)).toBe(true);
    expect(isHandheld(false, 932, 430, true)).toBe(true);
  });
  it('is not a tablet, an unfolded phone, or a computer with a narrow window', () => {
    expect(isHandheld(false, 768, 1024, true)).toBe(false);
    expect(isHandheld(false, 673, 841, true)).toBe(false);
    expect(isHandheld(true, 1440, 900, false)).toBe(false);
    expect(isHandheld(false, 0, 0, true)).toBe(false);
  });
});

describe('what counts as a phone', () => {
  it('is any narrow screen, in portrait or not', () => {
    expect(isPhoneScreen(390, 844, true)).toBe(true);
    expect(isPhoneScreen(360, 640, true)).toBe(true);
    expect(isPhoneScreen(PHONE_MAX_WIDTH, 900, false)).toBe(true);
  });
  it('is a short touch screen: a phone turned sideways', () => {
    expect(isPhoneScreen(844, 390, true)).toBe(true);
    expect(isPhoneScreen(932, 430, true)).toBe(true);
    expect(isPhoneScreen(667, 375, true)).toBe(true);
    expect(isPhoneScreen(900, PHONE_MAX_HEIGHT, true)).toBe(true);
  });
  it('is not a tablet, in either orientation, nor a small desktop window', () => {
    expect(isPhoneScreen(768, 1024, true)).toBe(false);
    expect(isPhoneScreen(1024, 768, true)).toBe(false);
    expect(isPhoneScreen(PHONE_MAX_WIDTH + 1, 960, true)).toBe(false);
    expect(isPhoneScreen(1100, 420, false)).toBe(false);
  });
  it('is the same rule as the media query', () => {
    expect(PHONE_QUERY).toContain(`(max-width: ${PHONE_MAX_WIDTH}px)`);
    expect(PHONE_QUERY).toContain(`(max-height: ${PHONE_MAX_HEIGHT}px) and (pointer: coarse)`);
  });
});
