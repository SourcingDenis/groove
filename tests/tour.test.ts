import { describe, expect, it } from 'vitest';
import { UK } from '../src/lang/uk';
import { markTourSeen, shouldAutoStart, TOUR, tourSeen } from '../src/tour';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('tour data', () => {
  it('has unique ids, valid tabs and a Ukrainian text for every string', () => {
    expect(new Set(TOUR.map((s) => s.id)).size).toBe(TOUR.length);
    const tabs = ['session', 'steps', 'sound', 'mixer', 'live', 'more'];
    for (const s of TOUR) {
      expect(tabs).toContain(s.tab);
      expect(UK[s.title], s.title).toBeTruthy();
      expect(UK[s.body], s.body).toBeTruthy();
    }
  });
  it('starts with a card without a target and covers every tab', () => {
    expect(TOUR[0].target).toBeUndefined();
    expect(new Set(TOUR.map((s) => s.tab)).size).toBe(6);
  });
});

describe('first visit', () => {
  it('offers the tour once', () => {
    const storage = mem();
    expect(shouldAutoStart({ storage })).toBe(true);
    markTourSeen(storage);
    expect(tourSeen(storage)).toBe(true);
    expect(shouldAutoStart({ storage })).toBe(false);
  });
  it('stays out of automated browsers and survives broken storage', () => {
    expect(shouldAutoStart({ storage: mem(), webdriver: true })).toBe(false);
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    expect(() => markTourSeen(broken)).not.toThrow();
    expect(shouldAutoStart({ storage: broken })).toBe(true);
    expect(shouldAutoStart({ storage: null })).toBe(true);
  });
});
