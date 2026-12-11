import type { Plugin } from 'vite';

/** Where the site is published. Crawlers need absolute URLs; override with the SITE_URL env var (custom domain, preview deploy). */
export const DEFAULT_SITE_URL = 'https://sourcingdenis.github.io/groove/';

/** Always an absolute https URL with exactly one trailing slash. */
export function siteUrl(raw: string | undefined = process.env.SITE_URL): string {
  const v = (raw ?? '').trim() || DEFAULT_SITE_URL;
  return v.replace(/\/+$/, '') + '/';
}

/** Replaces %SITE_URL% in index.html at build time. In dev it is left as the default so the tags stay valid. */
export function replaceSiteUrl(html: string, url = siteUrl()): string {
  return html.replaceAll('%SITE_URL%', url);
}

export function linkPreview(): Plugin {
  return {
    name: 'groove-link-preview',
    transformIndexHtml: { order: 'pre', handler: (html) => replaceSiteUrl(html) },
  };
}
