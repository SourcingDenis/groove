/** Hash routes of the site: the feature map (home), one page per feature, and the app itself. */
export type Route = { name: 'home' } | { name: 'how'; section?: HowSection } | { name: 'feature'; id: string } | { name: 'app' };

/** parts of the how-it-works page that can be linked to; each is the id of an element there */
export const HOW_SECTIONS = ['first-beat', 'keys'] as const;
export type HowSection = (typeof HOW_SECTIONS)[number];

export const APP_HASH = '#/app';
export const HOW_HASH = '#/how';
export const howHash = (section: HowSection) => `${HOW_HASH}/${section}`;
export const featureHash = (id: string) => `#/f/${id}`;

/**
 * `#/app` and beat links (`#beat=…`) open the app; `#/how` the how-it-works page (`#/how/keys` a part of it); `#/f/<id>` a feature page; anything else the map.
 * An installed app (standalone) with no hash goes straight to the app: the map is for the web.
 */
export function parseRoute(hash: string, standalone = false, known?: readonly string[]): Route {
  if (hash.startsWith('#beat=')) return { name: 'app' };
  if (hash === '' || hash === '#') return standalone ? { name: 'app' } : { name: 'home' };
  const h = hash.replace(/^#\/?/, '');
  if (h === 'app') return { name: 'app' };
  if (h === 'how' || h.startsWith('how/')) {
    const section = HOW_SECTIONS.find((s) => h === `how/${s}`);
    return section ? { name: 'how', section } : { name: 'how' };
  }
  const m = /^f\/([a-z0-9-]+)$/.exec(h);
  if (m && (!known || known.includes(m[1]))) return { name: 'feature', id: m[1] };
  return { name: 'home' };
}
