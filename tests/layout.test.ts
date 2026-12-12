import { describe, expect, it } from 'vitest';
import { LAYOUT_KEY, readPref, useDesktop } from '../src/ui/layout';

describe('layout choice', () => {
  it('follows the screen on auto', () => {
    expect(useDesktop('auto', true)).toBe(true);
    expect(useDesktop('auto', false)).toBe(false);
  });
  it('can be forced either way', () => {
    expect(useDesktop('desktop', false)).toBe(true);
    expect(useDesktop('mobile', true)).toBe(false);
  });
  it('reads the stored preference and survives bad storage', () => {
    expect(readPref({ getItem: (k) => (k === LAYOUT_KEY ? 'mobile' : null) })).toBe('mobile');
    expect(readPref({ getItem: () => 'weird' })).toBe('auto');
    expect(readPref({ getItem: () => { throw new Error('blocked'); } })).toBe('auto');
    expect(readPref(null)).toBe('auto');
  });
});
