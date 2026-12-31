import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { GENRE_NAMES, lanes, rootName, stepsOf, type Beat } from './src/beats/beat.ts';
import { BEATS, beatBy } from './src/beats/catalogue.ts';
import { siteUrl } from './og-plugin.ts';

/**
 * A real page for every beat of the library, so that a link to it has its own cover, title and text: crawlers read no
 * hash and run no scripts. Each is index.html with other tags in its head, the beat in words in its body, and a <base>
 * that points at the site's root, so every relative address (and `#/app`) means what it means there.
 * Published as `b/index.html` (the library) and `b/<slug>/index.html`; the covers are `public/b/<slug>.png`.
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Undefined: not an address of the library. Null: its contents. */
export function beatAt(path: string): Beat | null | undefined {
  const m = /^\/?b\/(?:([a-z0-9-]+)\/?)?(?:index\.html)?$/.exec(path.split(/[?#]/)[0]);
  return m ? (m[1] ? beatBy(m[1]) : null) : undefined;
}

/** "Kick: 1, 5, 9, 13": what a person would tap in. */
const inWords = (b: Beat) => lanes(b).filter((l) => !l.hits[0]?.notes.length).map((l) => `<li>${l.label}: ${l.hits.map((h) => h.step + 1).join(', ')}</li>`).join('');

export function beatPage(html: string, b: Beat | null, url = siteUrl()): string {
  const title = b ? `${b.name}: ${GENRE_NAMES[b.genre]} beat, ${b.bpm} BPM` : 'Beats to play and change';
  const about = b
    ? `Hear this ${GENRE_NAMES[b.genre]} beat at ${b.bpm} BPM in ${rootName(b.key)} ${b.key.scale}, see every step of it, and open it in Groove to make it yours. Free, in the browser.`
    : `${BEATS.length} beats in twelve genres, from house to drill. Play one, see every step, open it in Groove and make it yours. Free, in the browser.`;
  const here = `${url}b/${b ? `${b.slug}/` : ''}`;
  const image = b ? `${url}b/${b.slug}.png` : `${url}og-image.png`;
  const set = (out: string, attr: 'name' | 'property', key: string, value: string) =>
    out.replace(new RegExp(`(<meta ${attr}="${key}" content=")[^"]*`), (_, head: string) => head + esc(value));
  let out = html
    .replace(/<meta charset="UTF-8" \/>/, (m) => `${m}\n    <base href="${b ? '../../' : '../'}" />`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)} · Groove</title>`)
    .replace(/(<link rel="canonical" href=")[^"]*/, (_, head: string) => head + here)
    .replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/, '');
  for (const k of ['description', 'twitter:description']) out = set(out, 'name', k, about);
  for (const k of ['og:description']) out = set(out, 'property', k, about);
  out = set(set(out, 'property', 'og:title', title), 'name', 'twitter:title', title);
  out = set(out, 'property', 'og:url', here);
  if (b) {
    for (const k of ['og:image', 'og:image:secure_url']) out = set(out, 'property', k, image);
    out = set(out, 'name', 'twitter:image', image);
    const alt = `Cover of the beat ${b.name}: its pattern as coloured stripes`;
    out = set(set(out, 'property', 'og:image:alt', alt), 'name', 'twitter:image:alt', alt);
  }
  const body = b
    ? `<main><h1>${esc(b.name)}</h1><p>${esc(about)}</p><h2>Steps, of ${stepsOf(b)}</h2><ul>${inWords(b)}</ul><p><a href="b/">All beats</a></p></main>`
    : `<main><h1>${title}</h1><p>${esc(about)}</p><ul>${BEATS.map((x) => `<li><a href="b/${x.slug}/">${esc(x.name)}</a>, ${esc(GENRE_NAMES[x.genre])}, ${x.bpm} BPM</li>`).join('')}</ul></main>`;
  // the site takes the place of these words when its script starts (main.ts)
  return out.replace('<div id="app"></div>', () => `<div id="app">${body}</div>`);
}

/** `/make/`: the page that makes a track, with a title and words of its own. */
export const isMake = (path: string) => /^\/?make\/(?:index\.html)?$/.test(path.split(/[?#]/)[0]);

export function makeTrackPage(html: string, url = siteUrl()): string {
  const title = 'Make a track in your browser: it writes itself';
  const about = 'Press, and a beat appears. Press again for bass, chords, a melody and a whole song, and hear every step. Free, in the browser, no account needed to try.';
  const set = (out: string, attr: 'name' | 'property', key: string, value: string) =>
    out.replace(new RegExp(`(<meta ${attr}="${key}" content=")[^"]*`), (_, head: string) => head + esc(value));
  let out = html
    .replace(/<meta charset="UTF-8" \/>/, (m) => `${m}\n    <base href="../" />`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)} · Groove</title>`)
    .replace(/(<link rel="canonical" href=")[^"]*/, (_, head: string) => `${head}${url}make/`)
    .replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/, '');
  for (const k of ['description', 'twitter:description']) out = set(out, 'name', k, about);
  out = set(out, 'property', 'og:description', about);
  out = set(set(out, 'property', 'og:title', title), 'name', 'twitter:title', title);
  out = set(out, 'property', 'og:url', `${url}make/`);
  return out.replace('<div id="app"></div>', () => `<div id="app"><main><h1>${esc(title)}</h1><p>${esc(about)}</p></main></div>`);
}

/** `/s/`: every shared beat, `/s/?b=<id>`. One page for all of them, as nothing here runs on a server; search engines stay out. */
export const isShared = (path: string) => /^\/?s\/(?:index\.html)?$/.test(path.split(/[?#]/)[0]);

export function sharedPage(html: string, url = siteUrl()): string {
  const title = 'Someone made a beat for you to hear';
  const about = 'Press Play, then make your own version of it. Free, in the browser, no account needed.';
  const set = (out: string, attr: 'name' | 'property', key: string, value: string) =>
    out.replace(new RegExp(`(<meta ${attr}="${key}" content=")[^"]*`), (_, head: string) => head + esc(value));
  let out = html
    .replace(/<meta charset="UTF-8" \/>/, (m) => `${m}\n    <base href="../" />\n    <meta name="robots" content="noindex" />`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)} · Groove</title>`)
    // no canonical address and no og:url: a link preview would drop the beat's id for them
    .replace(/\s*<link rel="canonical"[^>]*>/, '')
    .replace(/\s*<meta property="og:url"[^>]*>/, '')
    .replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/, '');
  for (const k of ['description', 'twitter:description']) out = set(out, 'name', k, about);
  out = set(out, 'property', 'og:description', about);
  out = set(set(out, 'property', 'og:title', title), 'name', 'twitter:title', title);
  return out.replace('<div id="app"></div>', () => `<div id="app"><main><h1>${esc(title)}</h1><p>${esc(about)}</p></main></div>`);
}

export function sitemap(url = siteUrl()): string {
  const all = ['', 'make/', 'b/', ...BEATS.map((b) => `b/${b.slug}/`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.map((p) => `  <url><loc>${url}${p}</loc></url>`).join('\n')}\n</urlset>\n`;
}

export function beatPages(): Plugin {
  return {
    name: 'groove-beats',
    // the dev server answers with index.html everywhere; here it gets the same head as in the build
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (ctx.server && ctx.originalUrl && isMake(ctx.originalUrl)) return makeTrackPage(html);
        if (ctx.server && ctx.originalUrl && isShared(ctx.originalUrl)) return sharedPage(html);
        const b = ctx.server && ctx.originalUrl ? beatAt(ctx.originalUrl) : undefined;
        return b === undefined ? html : beatPage(html, b);
      },
    },
    writeBundle(opts) {
      const dir = opts.dir ?? 'dist';
      const html = readFileSync(join(dir, 'index.html'), 'utf8');
      for (const b of [null, ...BEATS]) {
        const to = join(dir, 'b', b?.slug ?? '');
        mkdirSync(to, { recursive: true });
        writeFileSync(join(to, 'index.html'), beatPage(html, b));
      }
      mkdirSync(join(dir, 'make'), { recursive: true });
      writeFileSync(join(dir, 'make', 'index.html'), makeTrackPage(html));
      mkdirSync(join(dir, 's'), { recursive: true });
      writeFileSync(join(dir, 's', 'index.html'), sharedPage(html));
      writeFileSync(join(dir, 'sitemap.xml'), sitemap());
      writeFileSync(join(dir, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${siteUrl()}sitemap.xml\n`);
    },
  };
}
