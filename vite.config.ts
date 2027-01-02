import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { serviceWorker } from './sw-plugin.ts';
import { linkPreview } from './og-plugin.ts';
import { beatPages } from './beats-plugin.ts';

export default defineConfig({
  // relative URLs: the same build works at the site root, under a path (/groove/ on GitHub Pages) and offline
  base: './',
  plugins: [svelte(), linkPreview(), serviceWorker(), beatPages()],
  // many tests go through every style or the whole shelf: 3 to 5 s on a CI runner, over the default 5 s on a slow one
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 20_000 },
});
