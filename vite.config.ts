import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { serviceWorker } from './sw-plugin.ts';
import { linkPreview } from './og-plugin.ts';
import { beatPages } from './beats-plugin.ts';

export default defineConfig({
  // relative URLs: the same build works at the site root, under a path (/groove/ on GitHub Pages) and offline
  base: './',
  plugins: [svelte(), linkPreview(), serviceWorker(), beatPages()],
  // whole songs are written in some tests: a slow machine needs more than the usual 5 s
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30_000 },
});
