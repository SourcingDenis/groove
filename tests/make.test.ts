import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeTrackPage, isMake, sitemap } from '../beats-plugin';
import { UK } from '../src/lang/uk';
import { advance, buildChain, emptyChain, LINKS, STYLE_IDS } from '../src/lab/chain';
import { decodeShare, encodeShare } from '../src/projects';
import { ChainPlayer, lapOf, prerender, stepAt } from '../src/ui/site/chainplayer';
import { clearMade, isWaiting, KEEP_MS, loadMade, saveMade, WAIT_MS, waitForSignIn } from '../src/ui/site/made';
import { makePath, parseRoute, TRACK_HASH } from '../src/ui/site/route';

function box() {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
}
const full = () => LINKS.reduce((c, _, i) => advance(c, 7 + i), emptyChain());

describe('the track kept for a sign-in', () => {
  it('lasts a day, and waits for a sign-in only when one was asked for', () => {
    const b = box();
    saveMade({ a: 1 }, 'zABC', 1000, b);
    expect(loadMade(1000 + KEEP_MS - 1, b)?.code).toBe('zABC');
    expect(loadMade(1000 + KEEP_MS, b)).toBeNull();
    expect(isWaiting(2000, b)).toBe(false);
    waitForSignIn(2000, b);
    expect(isWaiting(2000 + WAIT_MS - 1, b)).toBe(true);
    expect(isWaiting(2000 + WAIT_MS, b)).toBe(false);
    clearMade(b);
    expect(loadMade(2000, b)).toBeNull();
  });
});

describe('what the page plays', () => {
  it('plays the finished song along its timeline, and the loop before that', async () => {
    const { project, loop } = buildChain(full());
    expect(lapOf({ project, scene: null })).toBe(24 * 16);
    expect(lapOf({ project, scene: loop })).toBe(128);
    const hits = (scene: number | null, step: number) => project.tracks.filter((_, t) => stepAt({ project, scene }, t, step, 0)).length;
    expect(hits(loop, 0)).toBeGreaterThan(0);
    for (let bar = 0; bar < 24; bar++) {
      let any = 0;
      for (let s = 0; s < 16; s++) any += hits(null, bar * 16 + s);
      expect(any, `bar ${bar}`).toBeGreaterThan(0);
    }
    // what the app gets is what was heard
    const back = await decodeShare(await encodeShare(project));
    expect(back?.arr).toEqual(project.arr);
  });

  it('has every sound of it computed, none silent or out of range', () => {
    const { project, loop } = buildChain(full());
    expect(() => prerender({ project, scene: loop }, 8000)).not.toThrow();
  });
});

describe('where the player begins', () => {
  // just enough of a context for the clock and the graph
  const node = (): any => new Proxy(function () {}, { get: (_, k) => (k === 'connect' ? node : k === Symbol.toPrimitive ? () => 0 : node()), set: () => true, apply: () => node() });
  const ctx = (): any => ({ currentTime: 0, sampleRate: 8000, destination: node(), createDynamicsCompressor: node, createGain: node, createBufferSource: node, createBuffer: node });
  const firstOf = (from?: number) => {
    const { project } = buildChain(full());
    const p = new ChainPlayer(ctx(), () => ({ project, scene: null }));
    const steps: number[] = [];
    (p as any).write = (s: number) => steps.push(s);
    p.play(from);
    p.stop();
    return steps[0];
  };
  it('begins at the section that was asked for, else at the start', () => {
    expect(firstOf()).toBe(0);
    expect(firstOf(4 * 16)).toBe(64);
  });
  it('has a kick in the way in, and none in the break', () => {
    for (const style of STYLE_IDS) {
      const { project } = buildChain(LINKS.reduce((c, _, i) => advance(c, 7 + i), emptyChain(style)));
      const kick = project.tracks.findIndex((t) => t.kind === 'kick');
      const hits = (bar: number) => Array.from({ length: 64 }, (_, s) => stepAt({ project, scene: null }, kick, bar * 16 + s, 0)).filter(Boolean).length;
      expect(hits(0), style).toBeGreaterThan(0);
      expect(hits(12), style).toBe(0);
    }
  });
});

describe('the address of the page', () => {
  const html = '<html><head><meta charset="UTF-8" />\n<title>x</title><link rel="canonical" href="y"><meta name="description" content="d"><meta property="og:title" content="t"><meta property="og:url" content="u"></head><body><div id="app"></div></body></html>';
  it('is a page of its own with its own words', () => {
    const page = makeTrackPage(html, 'https://example.test/');
    expect(page).toContain('<base href="../" />');
    expect(page).toContain('<title>Make a track in your browser: it writes itself · Groove</title>');
    expect(page).toContain('content="https://example.test/make/"');
    expect(sitemap('https://example.test/')).toContain('<loc>https://example.test/make/</loc>');
    for (const p of ['/make/', 'make/index.html']) expect(isMake(p), p).toBe(true);
    expect(isMake('/b/make/')).toBe(false);
  });
  it('is read from the path, and the app takes the track by its own address', () => {
    expect(makePath('/groove/make/')).toEqual({ name: 'make' });
    expect(makePath('/groove/maker/')).toBeNull();
    expect(parseRoute('#/make', false, [], [])).toEqual({ name: 'make' });
    expect(parseRoute('#/compare', false, [], [])).toEqual({ name: 'compare' });
    expect(parseRoute(TRACK_HASH, false, [], [])).toEqual({ name: 'app' });
  });
});

describe('the words of the make page', () => {
  it('the buttons that are named in tables have a Ukrainian entry too', () => {
    const src = readFileSync('src/ui/site/MakePage.svelte', 'utf8');
    const tables = [...src.matchAll(/const (?:NEXT|STEP|TOOL)\b[^\n]*(?:\n    \{[^\n]*)*/g)].map((m) => m[0]).join('\n');
    const words = [...tables.matchAll(/(?:label|beat|bass|chords|lead|develop|song): '([^']+)'/g)].map((m) => m[1]);
    expect(words.length).toBe(19);
    expect(words.filter((w) => !(w in UK))).toEqual([]);
  });
});
