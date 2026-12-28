/**
 * The pages Groove Link serves (`src/pad/`): built into one HTML file, `bridge/page/index.html`, which the program carries
 * inside itself. No server beside it, no other files: fonts and the rest go in as data.
 */
import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Puts the script and the style into the HTML that asked for them. */
function oneFile(): Plugin {
  return {
    name: 'one-file',
    enforce: 'post',
    generateBundle(_, bundle) {
      const page = Object.values(bundle).find((f) => f.fileName.endsWith('.html'));
      if (!page || page.type !== 'asset') return;
      let html = String(page.source);
      const put = (tag: RegExp, content: string, file: string) => {
        if (!tag.test(html)) this.error(`${file} is not named by the page`);
        // a function, so that $ in the code means $
        html = html.replace(tag, () => content);
      };
      for (const [name, file] of Object.entries(bundle)) {
        if (file === page) continue;
        const named = name.replace(/[.]/g, '\\.');
        if (file.type === 'chunk') {
          put(new RegExp(`<script[^>]*src="\\./${named}"[^>]*></script>`), `<script type="module">${file.code.replace(/<\/(script)/gi, '<\\/$1')}</script>`, name);
        } else if (name.endsWith('.css')) {
          put(new RegExp(`<link[^>]*href="\\./${named}"[^>]*>`), `<style>${String(file.source).replace(/<\/(style)/gi, '<\\/$1')}</style>`, name);
        } else {
          this.error(`${name} did not go into the page`);
        }
        delete bundle[name];
      }
      page.source = html;
    },
  };
}

export default defineConfig({
  root: at('./src/pad'),
  base: './',
  plugins: [svelte({ configFile: at('./svelte.config.js') }), oneFile()],
  build: {
    outDir: at('./bridge/page'),
    emptyOutDir: true,
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    modulePreload: false,
    target: 'safari16',
  },
});
