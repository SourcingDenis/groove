// The app's own dev server without the service worker: the promo pages import the engine and the panels from src.
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
export default defineConfig({ root: new URL('..', import.meta.url).pathname, plugins: [svelte()], server: { port: 5199, strictPort: true, hmr: false } });
