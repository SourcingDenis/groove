import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SITE_URL, replaceSiteUrl, siteUrl } from '../og-plugin';

const html = replaceSiteUrl(readFileSync('index.html', 'utf8'), 'https://example.test/app/');
const meta = (attr: 'property' | 'name', key: string) => html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`))?.[1];

describe('link preview meta', () => {
  it('has the Open Graph set', () => {
    for (const k of ['og:type', 'og:site_name', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:secure_url', 'og:image:type', 'og:image:width', 'og:image:height', 'og:image:alt', 'og:locale', 'og:locale:alternate']) {
      expect(meta('property', k), k).toBeTruthy();
    }
    expect(meta('property', 'og:image')).toBe('https://example.test/app/og-image.png');
    expect(meta('property', 'og:url')).toBe('https://example.test/app/');
  });
  it('has the Twitter card', () => {
    expect(meta('name', 'twitter:card')).toBe('summary_large_image');
    for (const k of ['twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt']) expect(meta('name', k), k).toBeTruthy();
    expect(meta('name', 'twitter:image')).toMatch(/^https:\/\//);
  });
  it('has description, canonical and no leftover placeholders', () => {
    expect(meta('name', 'description')!.length).toBeLessThanOrEqual(200);
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/example\.test\/app\/"/);
    expect(html).not.toContain('%SITE_URL%');
  });
  it('embeds valid JSON-LD', () => {
    const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1];
    const d = JSON.parse(json);
    expect(d['@type']).toBe('WebApplication');
    expect(d.image).toBe('https://example.test/app/og-image.png');
  });
  it('the image is a 1200x630 PNG, as declared, and not too heavy', () => {
    const buf = readFileSync('public/og-image.png');
    expect(buf.subarray(1, 4).toString()).toBe('PNG');
    expect(buf.readUInt32BE(16)).toBe(Number(meta('property', 'og:image:width')));
    expect(buf.readUInt32BE(20)).toBe(Number(meta('property', 'og:image:height')));
    expect(statSync('public/og-image.png').size).toBeLessThan(600 * 1024);
  });
});

describe('og-image.svg', () => {
  const svg = readFileSync('public/og-image.svg', 'utf8');
  it('is a 1200x630 vector with a title and no embedded raster or script', () => {
    expect(svg).toMatch(/<svg [^>]*viewBox="0 0 1200 630"/);
    expect(svg).toContain('<title');
    expect(svg).not.toMatch(/<image|<script|data:image/);
  });
});

describe('siteUrl', () => {
  it('is absolute with one trailing slash, with a default', () => {
    expect(siteUrl('https://a.test/x///')).toBe('https://a.test/x/');
    expect(siteUrl('https://a.test')).toBe('https://a.test/');
    expect(siteUrl('')).toBe(DEFAULT_SITE_URL);
    expect(siteUrl(undefined)).toMatch(/^https:\/\/.+\/$/);
  });
});
