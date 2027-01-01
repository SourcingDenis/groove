import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { UK } from '../src/lang/uk';
import { cardSpot, markTourSeen, PHONE_TOUR, taskOf, shouldAutoStart, TOUR, tourSeen } from '../src/tour';

/** Every Svelte source under src/ui, as one text: where the `data-tour` targets live. */
function uiSource(dir = 'src/ui'): string {
  return readdirSync(dir).map((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return uiSource(p);
    return n.endsWith('.svelte') ? readFileSync(p, 'utf8') : '';
  }).join('\n');
}

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('tour data', () => {
  it('has unique ids, valid tabs and a Ukrainian text for every string', () => {
    expect(new Set(TOUR.map((s) => s.id)).size).toBe(TOUR.length);
    const tabs = ['ideas', 'create', 'arrange', 'mix', 'perform'];
    for (const s of TOUR) {
      expect(tabs).toContain(s.tab);
      expect(UK[s.title], s.title).toBeTruthy();
      expect(UK[s.body], s.body).toBeTruthy();
    }
  });
  it('starts with a card without a target and goes through clips, song and mix', () => {
    expect(TOUR[0].target).toBeUndefined();
    expect(new Set(TOUR.map((s) => s.tab))).toEqual(new Set(['create', 'arrange', 'mix']));
  });
  it('points only at elements that exist in the markup', () => {
    const src = uiSource();
    for (const s of TOUR) if (s.target) expect(src.includes(`"${s.target}"`), `${s.id}: data-tour ${s.target}`).toBe(true);
  });
});

describe('the tasks of the tour', () => {
  it('a task always has something to wait for, and is written in Ukrainian', () => {
    for (const s of [...TOUR, ...PHONE_TOUR]) {
      expect(!!s.task, s.id).toBe(!!s.until);
      for (const t of [s.task, s.empty?.task]) if (t) expect(UK[t], t).toBeTruthy();
    }
  });
  it('in a project without clips the first thing is to make one', () => {
    for (const list of [TOUR, PHONE_TOUR]) {
      const s = list.find((x) => x.empty)!;
      expect(taskOf(s, true)?.until).toBe('play');
      expect(taskOf(s, false)?.until).toBe('clip');
    }
    expect(taskOf(TOUR[0], true)).toBeNull();
  });
  it('the phone starts on the map and goes through every place', () => {
    expect(PHONE_TOUR[0].place).toBe('map');
    expect(new Set(PHONE_TOUR.map((s) => s.place))).toEqual(new Set(['map', 'clips', 'pads', 'song', 'mix']));
  });
  it('the card stands beside what it is about, inside the window', () => {
    const card = { w: 380, h: 200 };
    expect(cardSpot({ x: 0, y: 100, w: 800, h: 300 }, card, 1440, 900)).toEqual({ x: 812, y: 100 });
    expect(cardSpot({ x: 1000, y: 800, w: 440, h: 90 }, card, 1440, 900)).toEqual({ x: 608, y: 688 });
    expect(cardSpot({ x: 20, y: 40, w: 1400, h: 300 }, card, 1440, 900)).toEqual({ x: 530, y: 352 });
    expect(cardSpot({ x: 0, y: 700, w: 390, h: 100 }, { w: 374, h: 200 }, 390, 844)).toEqual({ x: 12, y: 488 });
    expect(cardSpot({ x: 0, y: 50, w: 390, h: 740 }, { w: 374, h: 200 }, 390, 844)).toBeNull();
  });
});

describe('phone tour data', () => {
  it('has unique ids, a first card without a target and a Ukrainian text for every string', () => {
    expect(new Set(PHONE_TOUR.map((s) => s.id)).size).toBe(PHONE_TOUR.length);
    expect(PHONE_TOUR[0].target).toBeUndefined();
    for (const s of PHONE_TOUR) {
      expect(UK[s.title], s.title).toBeTruthy();
      expect(UK[s.body], s.body).toBeTruthy();
    }
  });
  it('points only at elements that exist in the markup', () => {
    const src = uiSource();
    for (const s of PHONE_TOUR) {
      if (!s.target) continue;
      expect(src.includes(`"${s.target}"`) || src.includes(`'${s.target}'`), `${s.id}: data-tour ${s.target}`).toBe(true);
    }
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
