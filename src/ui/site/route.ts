/** Hash routes of the site: the feature map (home), one page per feature, and the app itself. */
export type Route = { name: 'home' } | { name: 'how' } | { name: 'feature'; id: string } | { name: 'app' };

export const APP_HASH = '#/app';
export const HOW_HASH = '#/how';
export const featureHash = (id: string) => `#/f/${id}`;

/**
 * `#/app` and beat links (`#beat=…`) open the app; `#/how` the how-it-works page; `#/f/<id>` a feature page; anything else the map.
 * An installed app (standalone) with no hash goes straight to the app: the map is for the web.
 */
export function parseRoute(hash: string, standalone = false, known?: readonly string[]): Route {
  if (hash.startsWith('#beat=')) return { name: 'app' };
  if (hash === '' || hash === '#') return standalone ? { name: 'app' } : { name: 'home' };
  const h = hash.replace(/^#\/?/, '');
  if (h === 'app') return { name: 'app' };
  if (h === 'how') return { name: 'how' };
  const m = /^f\/([a-z0-9-]+)$/.exec(h);
  if (m && (!known || known.includes(m[1]))) return { name: 'feature', id: m[1] };
  return { name: 'home' };
}
