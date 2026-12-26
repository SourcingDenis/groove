import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { beatAt, beatPage, sitemap } from '../beats-plugin';
import { replaceSiteUrl } from '../og-plugin';
import { DRUMS, GENRE_IDS, lanes, parseLine, parseRow, stepsOf, stepTime, TUNES } from '../src/beats/beat';
import { BEATS, beatBy } from '../src/beats/catalogue';
import { coverSvg } from '../src/beats/cover';
import { beatProject } from '../src/beats/project';
import { isTone } from '../src/engine/tones';
import { migrate, MAX_STEPS } from '../src/model';
import { inScale } from '../src/notes';
import { getPreset, PRESETS } from '../src/presets';
import { addTrack, type NewTrack } from '../src/tracks';
import { beatHref, beatsPath, parseRoute, TAKE_HASH } from '../src/ui/site/route';
import { UK } from '../src/lang/uk';

describe('the format of a beat', () => {
  it('reads a row of drums', () => {
    expect(parseRow('X...x...o...-..3')!.map((h) => h && [h.vel, h.ratchet]).filter(Boolean)).toEqual([[1, 1], [0.85, 1], [0.55, 1], [0.3, 1], [0.6, 3]]);
    expect(parseRow('X...')).toBeNull();
    expect(parseRow('X...x...o...-..9')).toBeNull();
  });
  it('reads a line of notes', () => {
    expect(parseLine('0:A1 6:C4+Eb4*3')).toEqual([{ step: 0, vel: 0.85, ratchet: 1, notes: [33], len: 2 }, { step: 6, vel: 0.85, ratchet: 1, notes: [60, 63], len: 3 }]);
    expect(parseLine('0:H1')).toBeNull();
  });
  it('swings the odd steps as the transport does', () => {
    expect(stepTime(2, 120, 0.3)).toBeCloseTo(0.25);
    expect(stepTime(1, 120, 0.3)).toBeCloseTo(0.125 * 1.2);
  });
});

describe('the library', () => {
  it('has four beats in every genre, each with an address, a name and a pattern of its own', () => {
    for (const g of GENRE_IDS) expect(BEATS.filter((b) => b.genre === g), g).toHaveLength(4);
    for (const of of [(b: (typeof BEATS)[number]) => b.slug, (b: (typeof BEATS)[number]) => b.name, (b: (typeof BEATS)[number]) => JSON.stringify(b.drums)]) expect(new Set(BEATS.map(of)).size).toBe(BEATS.length);
    for (const b of BEATS) expect(b.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
  it.each(BEATS.map((b) => [b.slug, b] as const))('%s is written without mistakes', (_, b) => {
    for (const row of Object.values(b.drums)) expect(parseRow(row), row).not.toBeNull();
    for (const line of [b.bass, b.tune?.line]) if (line) expect(parseLine(line), line).not.toBeNull();
    for (const l of lanes(b)) {
      expect(l.hits.length, l.id).toBeGreaterThan(0);
      expect(Math.max(...l.hits.map((h) => h.step))).toBeLessThan(stepsOf(b));
      expect(new Set(l.hits.map((h) => h.step)).size, l.id).toBe(l.hits.length);
      expect(PRESETS[l.kind].some((p) => p.id === l.preset), l.preset).toBe(true);
    }
    for (const h of lanes(b).find((l) => l.id === 'bass')!.hits) expect(inScale(h.notes[0], b.key), `${h.step}: ${h.notes[0]}`).toBe(true);
  });
  it('uses only sounds the page can play without the engine', () => {
    for (const t of Object.values(TUNES)) expect(isTone(getPreset(t.kind, t.preset).config), t.preset).toBe(true);
    for (const b of BEATS) for (const l of lanes(b)) if (!l.hits[0].notes.length) expect((getPreset(l.kind, l.preset).config as { model?: number }).model, l.preset).toBe(1);
  });
  it('names every instrument in both languages', () => {
    for (const { label } of [...Object.values(DRUMS), ...Object.values(TUNES)]) expect(label in UK || label === 'Bell', label).toBe(true);
  });
});

describe('a beat as a project', () => {
  it.each(BEATS.map((b) => [b.slug, b] as const))('%s keeps every note and the levels of the page', (_, b) => {
    const p = beatProject(b);
    expect(migrate(JSON.parse(JSON.stringify(p)))).not.toBeNull();
    expect([p.bpm, p.swing, p.patterns[0].length]).toEqual([b.bpm, b.swing ?? 0, stepsOf(b)]);
    const all = lanes(b);
    expect(p.patterns[0].has.filter(Boolean)).toHaveLength(all.length);
    for (const l of all) {
      const t = p.tracks.findIndex((x) => x.name === l.track);
      expect([p.tracks[t].kind, p.tracks[t].preset, p.tracks[t].vol], l.id).toEqual([l.kind, l.preset, l.vol]);
      expect(p.patterns[0].steps[t].flatMap((s, i) => (s.on ? [[i, s.vel, s.ratchet, s.notes]] : []))).toEqual([...l.hits].sort((x, y) => x.step - y.step).map((h) => [h.step, h.vel, h.ratchet, h.notes]));
    }
    expect(stepsOf(b)).toBeLessThanOrEqual(MAX_STEPS);
  });
  it('knows every drum the app can add', () => {
    for (const id of Object.keys(DRUMS)) expect(addTrack(beatProject(BEATS[0]), id as NewTrack)).toBe(true);
  });
});

describe('addresses', () => {
  it('finds the page in the path, under any root', () => {
    expect(beatsPath('/b/')).toEqual({ name: 'beats' });
    expect(beatsPath('/groove/b/late-set/')).toEqual({ name: 'beats', slug: 'late-set' });
    for (const p of ['/', '/groove/', '/b', '/bb/']) expect(beatsPath(p), p).toBeNull();
  });
  it('shows the same pages at the root, for an offline visit', () => {
    expect(parseRoute('#/b')).toEqual({ name: 'beats' });
    expect(parseRoute('#/b/late-set')).toEqual({ name: 'beats', slug: 'late-set' });
    expect(parseRoute(TAKE_HASH + 'late-set')).toEqual({ name: 'app' });
  });
});

describe('the pages for links', () => {
  const html = replaceSiteUrl(readFileSync('index.html', 'utf8'), 'https://example.test/');
  const b = beatBy('late-set')!;
  it('knows whose page an address is', () => {
    expect(beatAt('/b/late-set/')).toBe(b);
    expect(beatAt('/b/')).toBeNull();
    expect(beatAt('/b/nope/')).toBeUndefined();
    expect(beatAt('/')).toBeUndefined();
  });
  it('has the beat’s own title, address and cover', () => {
    const page = beatPage(html, b, 'https://example.test/');
    const meta = (k: string) => page.match(new RegExp(`<meta (?:property|name)="${k}" content="([^"]*)"`))?.[1];
    expect(page).toContain('<base href="../../" />');
    expect(page).toContain('<title>Late Set: House beat, 122 BPM · Groove</title>');
    expect(page).toContain('<link rel="canonical" href="https://example.test/b/late-set/"');
    expect(meta('og:url')).toBe('https://example.test/b/late-set/');
    for (const k of ['og:image', 'og:image:secure_url', 'twitter:image']) expect(meta(k)).toBe('https://example.test/b/late-set.png');
    expect(page).toContain('Kick: 1, 5, 9, 13');
    // the base comes before anything it should apply to
    expect(page.indexOf('<base')).toBeLessThan(page.indexOf('href="./'));
  });
  it('lists every beat on the library’s page and in the sitemap', () => {
    const page = beatPage(html, null, 'https://example.test/');
    expect(page).toContain('<base href="../" />');
    for (const x of BEATS) {
      expect(page).toContain(`href="${beatHref(x.slug)}"`);
      expect(sitemap('https://example.test/')).toContain(`<loc>https://example.test/b/${x.slug}/</loc>`);
    }
  });
  it('has a fresh cover for every beat (node scripts/make-covers.mjs)', () => {
    const made = JSON.parse(readFileSync('scripts/covers.json', 'utf8')) as Record<string, string>;
    expect(Object.keys(made).sort()).toEqual(BEATS.map((x) => x.slug).sort());
    for (const x of BEATS) {
      expect(made[x.slug], x.slug).toBe(createHash('sha256').update(coverSvg(x, 'Cover')).digest('hex').slice(0, 16));
      const png = readFileSync(`public/b/${x.slug}.png`);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
      expect(statSync(`public/b/${x.slug}.png`).size).toBeLessThan(200 * 1024);
    }
  });
});
