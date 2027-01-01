import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEVICE_DEFS, explained } from '../src/devices';
import { ARTICLE_IDS, ARTICLES, type Articles, FEATURE_ARTICLES, groups, metaOf } from '../src/help';
import en from '../src/help/en';
import { optionsOf } from '../src/help/sets';
import { ARTICLE_SCREENS, screenOf, SCREENS } from '../src/help/screens';
import { inline, plain, search, textsOf } from '../src/help/text';
import type { ArticleText, Block } from '../src/help/types';
import uk from '../src/help/uk';
import { UK } from '../src/lang/uk';
import { FEATURE_IDS } from '../src/ui/site/content';

const LANGS: [string, Articles][] = [['en', en], ['uk', uk]];
const each = (all: Articles) => Object.entries(all) as [string, ArticleText][];
const labelsIn = (b: Block) => textsOf(b).flatMap((t) => inline(t)).filter((x) => x.k === 'label').map((x) => x.s).sort();
const linksIn = (b: Block) => textsOf(b).flatMap((t) => inline(t)).flatMap((x) => (x.k === 'link' ? [x.to] : [])).sort();
/** the shape of a block: what both languages must have alike */
const shape = (b: Block): unknown => {
  switch (b.t) {
    case 'steps': case 'list': return [b.t, b.items.length];
    case 'table': case 'fix': return [b.t, b.rows.length];
    case 'set': return [b.t, b.of, Object.keys(b.notes)];
    case 'device': return [b.t, b.kind, Object.keys(b.notes)];
    case 'art': return [b.t, b.id];
    default: return b.t;
  }
};

/** The interface's own sources: where a label an article names has to be. */
function sources(dir: string): string {
  return readdirSync(dir).map((f) => {
    const at = join(dir, f);
    if (statSync(at).isDirectory()) return f === 'help' || f === 'lang' ? '' : sources(at);
    return /\.(ts|svelte)$/.test(f) && f !== 'content.ts' ? readFileSync(at, 'utf8') : '';
  }).join('\n');
}
const UI = sources(join(__dirname, '../src')).replace(/\\'/g, "'");
/** not words written on the screen: the menu button of a phone, and what the picture over a column is called in directions */
const SYMBOLS = ['⋯', 'Instrument icon'];

describe('the knowledge base', () => {
  it('has every article in both languages, in the same order and of the same shape', () => {
    for (const [, all] of LANGS) expect(Object.keys(all).sort()).toEqual([...ARTICLE_IDS].sort());
    for (const id of ARTICLE_IDS as (keyof Articles)[]) {
      expect(uk[id].blocks.map(shape), id).toEqual(en[id].blocks.map(shape));
      expect(uk[id].blocks.map(labelsIn), `${id}: the controls named`).toEqual(en[id].blocks.map(labelsIn));
      expect(uk[id].blocks.map(linksIn), `${id}: the links`).toEqual(en[id].blocks.map(linksIn));
    }
  });

  it('has no empty texts and no marks left open', () => {
    for (const [lang, all] of LANGS) for (const [id, a] of each(all)) {
      for (const s of [a.title, a.summary, a.keywords, ...a.blocks.flatMap(textsOf)]) {
        expect(s.trim(), `${lang} ${id}`).not.toBe('');
        expect(plain(s, (x) => x), `${lang} ${id}`).not.toMatch(/\[\[|\]\]|\*\*|\]\(/);
      }
      expect(a.blocks.length, id).toBeGreaterThan(3);
    }
  });

  it('is written in Ukrainian where it says so', () => {
    for (const [id, a] of each(uk)) {
      const text = [a.title, a.summary, ...a.blocks.flatMap(textsOf)].join(' ');
      expect(text, id).not.toMatch(/[ыэъёЫЭЪЁ]/);
      expect(text, id).not.toMatch(/[а-яіїєґ]['ʼ][а-яіїєґ]/i); // the apostrophe is ’
    }
  });

  it('names controls as the interface does: each is translated and stands in the sources', () => {
    const labels = new Set([
      ...each(en).flatMap(([, a]) => a.blocks.flatMap(labelsIn)),
      ...ARTICLES.flatMap((a) => [...a.where, ...a.phone]),
    ]);
    const missing = [...labels].filter((l) => l !== '⋯' && !(l in UK));
    expect(missing, 'not in src/lang/uk.ts').toEqual([]);
    const gone = [...labels].filter((l) => !SYMBOLS.includes(l) && !UI.includes(`'${l}'`) && !UI.includes(`"${l}"`));
    expect(gone, 'not in the interface any more').toEqual([]);
  });

  it('explains every effect and setting, mood, shape, wave and vocal effect, and none that does not exist', () => {
    for (const [lang, all] of LANGS) {
      const blocks = each(all).flatMap(([, a]) => a.blocks);
      const devices = blocks.filter((b) => b.t === 'device');
      expect(devices.map((d) => d.kind).sort(), lang).toEqual(DEVICE_DEFS.map((d) => d.kind).sort());
      for (const d of devices) expect(Object.keys(d.notes), d.kind).toEqual(explained(DEVICE_DEFS.find((x) => x.kind === d.kind)!).map((q) => q.key));
      const sets = blocks.filter((b) => b.t === 'set');
      expect(sets.map((s) => s.of).sort(), lang).toEqual(['bass', 'chords', 'drums', 'melody', 'moods', 'vocal', 'waves']);
      for (const s of sets) expect(Object.keys(s.notes).sort(), s.of).toEqual(optionsOf(s.of).map((o) => o.id).sort());
    }
  });

  it('leads from every article to screens of the app, each with a name the interface has', () => {
    expect(Object.keys(ARTICLE_SCREENS).sort()).toEqual([...ARTICLE_IDS].sort());
    for (const list of Object.values(ARTICLE_SCREENS)) expect(list.length).toBeGreaterThan(0);
    for (const [id, name] of Object.entries(SCREENS)) {
      expect(screenOf(name), id).toBe(id);
      expect(name in UK, name).toBe(true);
    }
  });

  it('links only to articles that exist', () => {
    for (const [, a] of each(en)) for (const to of a.blocks.flatMap(linksIn)) expect(ARTICLE_IDS).toContain(to);
    for (const a of ARTICLES) for (const to of a.next) { expect(ARTICLE_IDS).toContain(to); expect(to).not.toBe(a.id); }
    const props = [...UI.matchAll(/(?:article="|openHelp\(')([a-z0-9-]+)/g)].map((m) => m[1]);
    for (const id of props) expect(ARTICLE_IDS).toContain(id);
    expect(props.length).toBeGreaterThan(15);
  });

  it('gives every feature page of the site its articles, and every group at least one', () => {
    expect(Object.keys(FEATURE_ARTICLES).sort()).toEqual([...FEATURE_IDS].sort());
    for (const g of groups()) expect(ARTICLES.some((a) => a.group === g.id), g.id).toBe(true);
    expect(metaOf('nope')).toBeUndefined();
  });
});

describe('search', () => {
  const inUk = (q: string) => search(uk, q, (s) => UK[s] ?? s).map((h) => h.id);
  const inEn = (q: string) => search(en, q, (s) => s).map((h) => h.id);
  it('puts the article about a thing first', () => {
    expect(inEn('LFO')[0]).toBe('lfo');
    expect(inEn('piano roll')[0]).toBe('piano-roll');
    expect(inUk('LFO')[0]).toBe('lfo');
    expect(inUk('сайдчейн')[0]).toBe('mixer');
    expect(inUk('піаноролл')[0]).toBe('piano-roll');
  });
  it('knows English and Russian words in the Ukrainian base', () => {
    expect(inUk('piano roll')[0]).toBe('piano-roll');
    expect(inUk('sidechain')[0]).toBe('mixer');
    expect(inUk('эффекты')).toContain('effects');
    expect(inUk('сэмплер')[0]).toBe('sampler');
  });
  it('wants every word, ignores case and the kind of apostrophe', () => {
    expect(inEn('reverb zzz')).toEqual([]);
    expect(inEn('  ')).toEqual([]);
    expect(inUk("П'ЯТЬ НАСТРОЇВ")[0]).toBe('moods');
  });
  it('finds settings of effects by the names on the screen and shows where', () => {
    expect(inEn('dark repeats')).toContain('effects');
    const hit = search(en, 'tresillo', (s) => s)[0];
    expect(hit.id).toBe('polymeter');
    expect(hit.snippet).toContain('tresillo');
    expect(hit.snippet.length).toBeLessThan(200);
  });
});
