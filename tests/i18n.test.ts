import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { detectLang, i18n, setLang, tl } from '../src/i18n.svelte';
import { UK } from '../src/lang/uk';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(svelte|ts)$/.test(n) ? [p] : [];
  });
}

/** Text that reads the same in both languages. */
const SAME = new Set(['Session', 'Chord', 'Bell']);

describe('detectLang', () => {
  it('gives Ukrainian to Ukrainian and Russian speakers and English to the rest', () => {
    expect(detectLang(['uk-UA'])).toBe('uk');
    expect(detectLang(['ru-RU'])).toBe('uk');
    expect(detectLang(['ru'])).toBe('uk');
    expect(detectLang(['UK_ua'])).toBe('uk');
    expect(detectLang(['en-US'])).toBe('en');
    expect(detectLang(['de-DE'])).toBe('en');
  });
  it('takes the first preferred language we can serve', () => {
    expect(detectLang(['de-DE', 'uk'])).toBe('uk');
    expect(detectLang(['en-GB', 'uk'])).toBe('en');
    expect(detectLang(['ru-RU', 'en-US'])).toBe('uk');
  });
  it('falls back to English when there is nothing to go on', () => {
    expect(detectLang([])).toBe('en');
    expect(detectLang(undefined)).toBe('en');
    expect(detectLang(null)).toBe('en');
  });
});

describe('remembering the language', () => {
  it('stores a language the person chose but not one guessed from the device', () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
    try {
      setLang('uk', false);
      expect(i18n.lang).toBe('uk');
      expect(saved.has('groove.lang')).toBe(false);
      setLang('uk');
      expect(saved.get('groove.lang')).toBe('uk');
    } finally {
      vi.unstubAllGlobals();
      setLang('en', false);
    }
  });
});

describe('i18n', () => {
  it('translates and fills placeholders', () => {
    setLang('en');
    expect(tl('Play')).toBe('Play');
    expect(tl('Octave {n}', { n: 3 })).toBe('Octave 3');
    setLang('uk');
    expect(tl('Play')).toBe('Грати');
    expect(tl('Octave {n}', { n: 3 })).toBe('Октава 3');
    expect(tl('not in the table')).toBe('not in the table');
    setLang('en');
    expect(i18n.lang).toBe('en');
  });

  it('leaves a name alone even when it is also the name of an object member', () => {
    setLang('uk');
    try {
      for (const name of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) expect(tl(name), name).toBe(name);
    } finally {
      setLang('en', false);
    }
  });

  it('every literal passed to tl() has a Ukrainian entry', () => {
    const missing = new Set<string>();
    for (const f of files('src')) {
      if (f.endsWith('uk.ts')) continue;
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\btl\('((?:[^'\\]|\\.)*)'/g)) {
        const key = m[1].replace(/\\'/g, "'");
        if (!(key in UK) && !SAME.has(key)) missing.add(key);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it('no table entry is left without its placeholders', () => {
    for (const [en, uk] of Object.entries(UK)) {
      const a = (en.match(/\{\w+\}/g) ?? []).sort();
      const b = (uk.match(/\{\w+\}/g) ?? []).sort();
      expect(b, en).toEqual(a);
    }
  });
});
