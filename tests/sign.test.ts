import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FULL, HUB, micLevel, reel, reels, swing, SWING } from '../src/ui/sign';

describe('the tape', () => {
  it('winds from the left reel to the right one', () => {
    const [left, right] = reels(0);
    expect(left.r + left.w / 2).toBeCloseTo(FULL);
    expect(right.w).toBe(0);
    const [l, r] = reels(1);
    expect(l.w).toBe(0);
    expect(r.r + r.w / 2).toBeCloseTo(FULL);
  });
  it('is neither lost nor made on the way', () => {
    const area = (at: number) => reels(at).reduce((n, { r, w }) => n + 2 * Math.PI * r * w, 0);
    for (const at of [0.1, 0.35, 0.5, 0.8, 1]) expect(area(at)).toBeCloseTo(area(0));
  });
  it('the two reels never touch, and stay whole for a share nobody can count', () => {
    for (let at = 0; at <= 1; at += 0.05) expect(reel(at) + reel(1 - at)).toBeLessThan(33 - 15);
    for (const odd of [undefined, NaN, 0 / 0]) expect(reels(odd)).toEqual(reels(0.5));
    expect(reels(3)).toEqual(reels(1));
    expect(reel(-1)).toBe(HUB);
  });
});

describe('the metronome', () => {
  it('waits on the left and crosses once a click', () => {
    expect([0, 1, 2, 3, 4].map(swing)).toEqual([-SWING, SWING, -SWING, SWING, -SWING]);
  });
});

describe('the microphone', () => {
  it('is empty in a quiet room, full on a loud voice, and hears in decibels', () => {
    expect(micLevel(0)).toBe(0);
    expect(micLevel(0.002)).toBe(0);
    expect(micLevel(1)).toBe(1);
    expect(micLevel(0.2) - micLevel(0.1)).toBeCloseTo(micLevel(0.1) - micLevel(0.05));
  });
});

describe('the signs in the interface', () => {
  const SRC = fileURLToPath(new URL('../src/', import.meta.url));
  const read = (f: string) => readFileSync(join(SRC, f), 'utf8');
  const all = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.svelte')).map((f) => f.replaceAll('\\', '/'));

  it('every sign has its drawing and is used', () => {
    const names = [...read('ui/sign.ts').matchAll(/^ {2}\| '(\w+)'/gm)].map((m) => m[1]);
    expect(names).toHaveLength(7);
    const used = all.filter((f) => f !== 'ui/Sign.svelte').map(read).join('\n');
    for (const n of names) {
      expect(used, n).toMatch(new RegExp(`<Sign[^>]*'?"?${n}`));
      // the last one is the drawing for "else"
      if (n !== 'waves') expect(read('ui/Sign.svelte'), n).toContain(`name === '${n}'`);
    }
  });
  it('whatever moves by itself stands still for who asked for less motion', () => {
    const css = read('ui/Sign.svelte').split('<style>')[1];
    const [moving, still] = css.split('@media (prefers-reduced-motion: reduce)');
    const list = still.match(/:is\(([^)]*)\) \{ animation: none/)![1].split(', ');
    const run = [...moving.matchAll(/^ {2}(?:\.free )?(\.[a-z]+)[^{\n]*\{[^}]*\banimation: /gm)].map((m) => m[1]);
    expect(run.length).toBeGreaterThan(6);
    for (const c of run) expect(list, c).toContain(c);
  });
});
