import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CLIP_COLORS } from '../src/model';
import { densityFor } from '../src/ui/layout';
import { NOW, TEXT, TRACK_COLORS } from '../src/visual/palette';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const css = readFileSync(join(SRC, 'ui/app.css'), 'utf8');
/** every file that can hold a style, by its path under src/ */
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(svelte|css|ts)$/.test(f)).map((f) => f.replaceAll('\\', '/'));
const read = (f: string) => readFileSync(join(SRC, f), 'utf8');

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

/** linear light, 0..1 */
const linear = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
const ratio = (a: string, b: string) => {
  const [x, y] = [a, b].map((h) => { const [r, g, u] = linear(h); return 0.2126 * r + 0.7152 * g + 0.0722 * u; });
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const times = (m: number[][], v: number[]) => m.map((row) => row.reduce((s, k, i) => s + k * v[i], 0));
/** OKLab, the space in which equal steps look equal; ×100 */
const oklab = (rgb: number[]) => {
  const lms = times([[0.41222, 0.53633, 0.05145], [0.2119, 0.6807, 0.1074], [0.0883, 0.28172, 0.62998]], rgb).map(Math.cbrt);
  return times([[21.0454, 79.3618, -0.4072], [197.7998, -242.8592, 45.0594], [2.5904, 78.2772, -80.8676]], lms);
};
/** what an eye without green (or red) cones makes of it: Machado et al. 2009, full severity */
const EYES: Record<string, number[][]> = {
  any: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  'green-blind': [[0.3673, 0.8606, -0.228], [0.2801, 0.6725, 0.0474], [-0.0118, 0.0429, 0.9689]],
  'red-blind': [[0.1523, 1.0526, -0.2049], [0.1145, 0.7863, 0.0992], [-0.0039, -0.0481, 1.052]],
};
const apart = (a: string, b: string, eye = 'any') => {
  const [x, y] = [a, b].map((h) => oklab(times(EYES[eye], linear(h)).map((v) => Math.min(1, Math.max(0, v)))));
  return Math.hypot(...x.map((v, i) => v - y[i]));
};

const TRACKS = Array.from({ length: CLIP_COLORS }, (_, i) => `track-${i}`);

for (const theme of ['dark', 'light']) {
  describe(`${theme} theme`, () => {
    const t = tokens(theme === 'light');
    const surfaces = ['surface-0', 'surface-1', 'surface-2', 'surface-3'];
    const text = (fg: string, bg: string, min = 4.5) => expect(ratio(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(min);

    it('text roles read on every surface, and in a field', () => {
      for (const s of [...surfaces, 'well']) { text('text-1', s); text('text-2', s); }
    });
    it('a lit key, amber and red carry readable text', () => {
      for (const [bg, fg] of [['on', 'on-text'], ['now', 'on-now'], ['record', 'on-record']]) text(fg, bg);
    });
    it('a lit key, amber, red and the edge of a field stand out from the surfaces they sit on (3:1)', () => {
      for (const c of ['on', 'now', 'record', 'border'])
        for (const s of ['surface-0', 'surface-1', 'surface-2']) text(c, s, 3);
    });
    it('danger reads as text', () => {
      for (const s of ['surface-0', 'surface-1', 'surface-2']) text('danger', s);
    });
    it('track colours hold 3:1 on surfaces 0-2 and carry readable text', () => {
      for (const c of TRACKS) {
        for (const s of ['surface-0', 'surface-1', 'surface-2']) text(c, s, 3);
        text('on-track', c);
      }
    });
    it('no two tracks look alike, nor a track and a signal, for any eye', () => {
      TRACKS.forEach((a, i) => {
        for (const b of TRACKS.slice(i + 1)) {
          expect(apart(t[a], t[b]), `${a} and ${b}`).toBeGreaterThan(10);
          for (const eye of ['green-blind', 'red-blind']) expect(apart(t[a], t[b], eye), `${a} and ${b}, ${eye}`).toBeGreaterThan(3.5);
        }
        for (const s of ['now', 'record']) expect(apart(t[a], t[s]), `${a} and ${s}`).toBeGreaterThan(9);
      });
    });
  });
}

describe('one home for the look', () => {
  /** drawings: their letters are part of the picture and scale with it */
  const DRAWN = /^ui\/(site\/(diagrams\/|story\/(StoryWindow|Chip)\.svelte|Glyph\.svelte|PhoneScreens\.svelte)|help\/HelpArt\.svelte)/;

  it('the seven state colours of the old look are gone: on, now and record are all there is', () => {
    for (const f of files) expect(read(f), f).not.toMatch(/--(accent|on-accent|selected|on-selected|mute|on-mute|solo|on-solo|meter-[a-z]+)\b/);
  });
  it('letters take their size from the scale', () => {
    const size = /(?:font-size:\s*|font:\s*(?:\d{3}\s+)?)(\d[\d.]*px)(?!\s*!important)/g;
    for (const f of files.filter((f) => f.startsWith('ui/') && !f.endsWith('.ts') && !DRAWN.test(f))) expect([...read(f).matchAll(size)].map((m) => m[0]), f).toEqual([]);
  });
  it('nothing is smaller than 12 px', () => {
    for (const m of css.matchAll(/--fs-[a-z]+:\s*(\d+)px/g)) expect(Number(m[1]), m[0]).toBeGreaterThanOrEqual(12);
  });
  it('drawings that stay dark in the light theme use the dark theme’s colours', () => {
    const t = tokens(false);
    expect(TRACK_COLORS).toEqual(TRACKS.map((c) => t[c]));
    expect([NOW, TEXT]).toEqual([t.now, t['text-1']]);
  });
  it('both fonts come with the app, with Ukrainian in them', () => {
    const fonts = read('ui/fonts.css');
    for (const f of ['onest', 'martian-mono']) for (const set of ['latin', 'cyrillic']) expect(fonts).toMatch(new RegExp(`fontsource-variable/${f}/files/${f}-${set}-wght-normal\\.woff2`));
    expect(css).toMatch(/--font:\s*'Onest'/);
    expect(css).toMatch(/--mono:\s*'Martian Mono'/);
  });
});

describe('phone legibility', () => {
  /** the declarations of the rule whose selector is exactly `sel` */
  const rule = (src: string, sel: string) => {
    const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return src.match(new RegExp(`^\\s*${esc}\\s*\\{([^}]*)\\}`, 'm'))?.[1] ?? '';
  };
  it('teaching text uses --text-2 (AA on every surface), never the disabled grey', () => {
    const gen = read('ui/simple/SimpleGen.svelte');
    for (const [src, sel] of [[css, '.hint'], [gen, '.cap'], [gen, '.step']] as const) {
      const body = rule(src, sel);
      expect(body, sel).toContain('color: var(--text-2)');
      expect(body, sel).not.toContain('--text-3');
    }
    for (const f of files.filter((f) => f.endsWith('.svelte'))) expect(rule(read(f), '.hint'), f).not.toContain('--text-3');
  });
  it('lets people pinch-zoom the page', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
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
