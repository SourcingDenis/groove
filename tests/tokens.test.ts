import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { densityFor } from '../src/ui/layout';

const css = readFileSync(new URL('../src/ui/app.css', import.meta.url), 'utf8');

/** Token map of one theme: :root for dark, :root[data-theme='light'] on top of it. */
function tokens(light: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  const blocks = [...css.matchAll(/(:root(?:\[[^\]]+\])?)\s*\{([^}]*)\}/g)];
  for (const [, sel, body] of blocks) {
    if (sel.includes('density')) continue;
    if (sel.includes('light') && !light) continue;
    for (const m of body.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)) out[m[1]] = m[2];
  }
  return out;
}

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

for (const theme of ['dark', 'light']) {
  describe(`${theme} theme meets WCAG 2.2 AA`, () => {
    const t = tokens(theme === 'light');
    const surfaces = ['surface-0', 'surface-1', 'surface-2', 'surface-3'];
    const text = (fg: string, bg: string, min = 4.5) => expect(ratio(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(min);

    it('text roles read on every surface', () => {
      for (const s of surfaces) { text('text-1', s); text('text-2', s); }
    });
    it('state and action fills carry readable text', () => {
      for (const [bg, fg] of [['accent', 'on-accent'], ['selected', 'on-selected'], ['on', 'on-text'], ['mute', 'on-mute'], ['solo', 'on-solo'], ['record', 'on-record']]) text(fg, bg);
    });
    it('state and action fills stand out from the surfaces they sit on (3:1)', () => {
      for (const c of ['accent', 'selected', 'on', 'mute', 'solo', 'record', 'meter-ok', 'meter-warn', 'meter-clip', 'border'])
        for (const s of ['surface-0', 'surface-1', 'surface-2']) text(c, s, 3);
    });
    it('danger reads as text', () => {
      for (const s of ['surface-0', 'surface-1', 'surface-2']) text('danger', s);
    });
    it('track colours hold 3:1 on surfaces 0-2 and carry readable text', () => {
      for (let i = 0; i < 8; i++) {
        for (const s of ['surface-0', 'surface-1', 'surface-2']) text(`track-${i}`, s, 3);
        text('on-track', `track-${i}`);
      }
    });
    it('track, mute, solo and record hues are all distinct', () => {
      const names = [...Array.from({ length: 8 }, (_, i) => `track-${i}`), 'mute', 'solo', 'record', 'accent', 'selected'];
      expect(new Set(names.map((n) => t[n].toLowerCase())).size).toBe(names.length);
    });
  });
}

describe('phone legibility', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  /** the declarations of the rule whose selector is exactly `sel` */
  const rule = (src: string, sel: string) => {
    const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return src.match(new RegExp(`^\\s*${esc}\\s*\\{([^}]*)\\}`, 'm'))?.[1] ?? '';
  };
  it('teaching text uses --text-2 (AA on every surface), never the disabled grey', () => {
    const clip = read('../src/ui/simple/SimpleClip.svelte');
    const gen = read('../src/ui/simple/SimpleGen.svelte');
    for (const [src, sel] of [[clip, '.hint'], [gen, '.cap'], [gen, '.step']] as const) {
      const body = rule(src, sel);
      expect(body, sel).toContain('color: var(--text-2)');
      expect(body, sel).not.toContain('--text-3');
    }
  });
  it('lets people pinch-zoom the page', () => {
    const html = read('../index.html');
    expect(html).toMatch(/name="viewport"/);
    expect(html).not.toMatch(/user-scalable\s*=\s*(no|0)/i);
  });
});

describe('design system structure', () => {
  it('defines the type scale, 4 px grid and both densities', () => {
    for (const n of ['caption', 'label', 'body', 'title', 'value', 'display']) expect(css).toContain(`--fs-${n}:`);
    for (const m of css.matchAll(/--s-\d+:\s*(\d+)px/g)) expect(Number(m[1]) % 4).toBe(0);
    expect(css).toMatch(/--ctl: 44px/);
    expect(css).toMatch(/data-density='pointer'\]\s*\{\s*--ctl: 24px/);
    expect(css).toContain('tabular-nums');
  });
  it('picks density from the layout', () => {
    expect(densityFor(false)).toBe('touch');
    expect(densityFor(true)).toBe('pointer');
  });
});
