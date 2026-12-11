import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { i18n, setLang, tl } from '../src/i18n.svelte';
import { UK } from '../src/lang/uk';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(svelte|ts)$/.test(n) ? [p] : [];
  });
}

/** Text that reads the same in both languages. */
const SAME = new Set(['Session', 'Chord', 'Bell']);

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
