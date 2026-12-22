import { describe, expect, it, vi } from 'vitest';
import { closeTopSheet, sheetOpened } from '../src/ui/sheets';

describe('open sheets', () => {
  it('closes the newest first and says when none is left', () => {
    const a = vi.fn();
    const b = vi.fn();
    sheetOpened(a);
    sheetOpened(b);
    expect(closeTopSheet()).toBe(true);
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([0, 1]);
    expect(closeTopSheet()).toBe(true);
    expect(a).toHaveBeenCalledOnce();
    expect(closeTopSheet()).toBe(false);
  });
  it('forgets a sheet that closed itself', () => {
    const a = vi.fn();
    sheetOpened(a)();
    expect(closeTopSheet()).toBe(false);
    expect(a).not.toHaveBeenCalled();
  });
});
