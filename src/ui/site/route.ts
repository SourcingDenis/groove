import { SHARE_PREFIX } from '../../projects';
import { sharedId } from '../../sharedid';

/** Hash routes of the site: the feature map (home), one page per feature, and the app itself. */
export type Route = { name: 'home' } | { name: 'how'; section?: HowSection } | { name: 'feature'; id: string } | { name: 'help'; id?: string } | { name: 'devices' } | { name: 'beats'; slug?: string } | { name: 'make' } | { name: 'compare' } | { name: 'shared'; id: string | null; code?: string } | { name: 'privacy' } | { name: 'app' } | { name: 'show' };

/** parts of the how-it-works page that can be linked to; each is the id of an element there */
export const HOW_SECTIONS = ['first-beat', 'keys'] as const;
export type HowSection = (typeof HOW_SECTIONS)[number];

export const APP_HASH = '#/app';
/** the visuals alone in a window, for a projector or OBS (ui/Show.svelte) */
export const SHOW_HASH = '#/show';
/** the app, on one of its screens: the screen's name follows (help/screens.ts) */
export const GO_HASH = '#/app/go/';
/** the app, with the step-by-step guide to a new beat open: every part of the track from the style to the song */
export const START_HASH = '#/app/new';
/** the app, with the beat from the start page's pads as a new project; its code (lab/firstgrid.ts) follows */
export const BEAT_HASH = '#/app/beat/';
/** the app, with the start page's map: the same beat with its four neighbours around it (lab/firstmap.ts) */
export const WALK_HASH = '#/app/walk/';
/** the same with the sound made there too: `<sound>/<beat>` (lab/firstsound.ts) */
export const SOUND_HASH = '#/app/sound/';
/** the same with a beat of the library: its slug follows */
export const TAKE_HASH = '#/app/b/';
/**
 * The library of beats is made of real pages, so that every beat has a cover of its own in a link preview (beats-plugin.ts).
 * Addresses are relative to the site's root, which those pages name in their <base>. `#/b/<slug>` is the same page at the
 * root: where an offline visit ends up (pwa/sw-template.js).
 */
export const BEATS_HREF = 'b/';
export const beatHref = (slug: string) => `${BEATS_HREF}${slug}/`;
/** Which page of the library the address is; null: none. */
export function beatsPath(path: string): Route | null {
  const m = /\/b\/(?:([a-z0-9-]+)\/)?(?:index\.html)?$/.exec(path);
  return m ? (m[1] ? { name: 'beats', slug: m[1] } : { name: 'beats' }) : null;
}
/** the page that makes a track one press at a time; published as a real page too, `make/` (beats-plugin.ts) */
export const MAKE_HREF = 'make/';
export const MAKE_HASH = '#/make';
/** the app, with the track made on that page as a new project (site/made.ts keeps it) */
export const TRACK_HASH = '#/app/track';
/** the app, with a remix of a shared beat as a new project: its id follows */
export const REMIX_HASH = '#/app/s/';
/** the same for a beat that is all in its link: what stood after `#beat=` follows */
export const LINK_HASH = '#/app/link/';
/** A beat someone shared, `s/?b=<id>`; one real page serves them all (beats-plugin.ts). `#/s/<id>` is the same at the root. */
export const SHARED_HREF = 's/';
export const sharedHref = (id: string) => `${SHARED_HREF}?b=${id}`;
export function sharedPath(path: string, search: string): Route | null {
  return /\/s\/(?:index\.html)?$/.test(path) ? { name: 'shared', id: sharedId(new URLSearchParams(search).get('b')) } : null;
}
/** two melodies, heard blind, for the work on the critic (site/ComparePage.svelte); nothing links to it */
export const COMPARE_HASH = '#/compare';
export const PRIVACY_HASH = '#/privacy';
export function makePath(path: string): Route | null {
  return /\/make\/(?:index\.html)?$/.test(path) ? { name: 'make' } : null;
}
export const HOW_HASH = '#/how';
export const howHash = (section: HowSection) => `${HOW_HASH}/${section}`;
export const featureHash = (id: string) => `#/f/${id}`;
/** the Max for Live devices */
export const DEVICES_HASH = '#/devices';
export const HELP_HASH = '#/help';
export const helpHash = (id?: string | null) => (id ? `${HELP_HASH}/${id}` : HELP_HASH);

/**
 * `#/app`, `#/app/new` (App.svelte opens the guide for it), `#/app/beat/<code>`, `#/app/walk/<code>` and `#/app/sound/<code>` (what was made on the start page) open the app; beat links (`#beat=…`) the page of a shared beat; `#/how` the how-it-works page (`#/how/keys` a part of it); `#/f/<id>` a feature page; `#/help`
 * the knowledge base and `#/help/<id>` an article of it (an unknown one opens its contents); `#/devices` the Max for Live devices; `#/show` the visuals
 * alone; anything else the map.
 * An installed app (standalone) with no hash goes straight to the app: the map is for the web.
 */
export function parseRoute(hash: string, standalone = false, known?: readonly string[], articles?: readonly string[]): Route {
  if (hash.startsWith(SHARE_PREFIX)) return { name: 'shared', id: null, code: hash.slice(SHARE_PREFIX.length) };
  if (hash === '' || hash === '#') return standalone ? { name: 'app' } : { name: 'home' };
  const h = hash.replace(/^#\/?/, '');
  if (h === 'app' || hash === START_HASH || hash === TRACK_HASH || hash.startsWith(BEAT_HASH) || hash.startsWith(WALK_HASH) || hash.startsWith(SOUND_HASH) || hash.startsWith(TAKE_HASH) || hash.startsWith(REMIX_HASH) || hash.startsWith(LINK_HASH) || hash.startsWith(GO_HASH)) return { name: 'app' };
  if (h === 'how' || h.startsWith('how/')) {
    const section = HOW_SECTIONS.find((s) => h === `how/${s}`);
    return section ? { name: 'how', section } : { name: 'how' };
  }
  if (h === 'help' || h.startsWith('help/')) {
    const id = h.slice('help/'.length);
    return id && (!articles || articles.includes(id)) ? { name: 'help', id } : { name: 'help' };
  }
  if (hash === MAKE_HASH) return { name: 'make' };
  if (hash === COMPARE_HASH) return { name: 'compare' };
  if (hash === PRIVACY_HASH) return { name: 'privacy' };
  const b = /^b(?:\/([a-z0-9-]+)?)?$/.exec(h);
  if (b) return b[1] ? { name: 'beats', slug: b[1] } : { name: 'beats' };
  if (h.startsWith('s/')) return { name: 'shared', id: sharedId(h.slice(2)) };
  if (hash === DEVICES_HASH) return { name: 'devices' };
  if (hash === SHOW_HASH) return { name: 'show' };
  const m = /^f\/([a-z0-9-]+)$/.exec(h);
  if (m && (!known || known.includes(m[1]))) return { name: 'feature', id: m[1] };
  return { name: 'home' };
}
