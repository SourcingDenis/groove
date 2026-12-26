import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { serviceWorker } from './sw-plugin.ts';
import { linkPreview } from './og-plugin.ts';
import { beatPages } from './beats-plugin.ts';

export default defineConfig({
  // relative URLs: the same build works at the site root, under a path (/groove/ on GitHub Pages) and offline
  base: './',
  plugins: [svelte(), linkPreview(), serviceWorker(), beatPages()],
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
