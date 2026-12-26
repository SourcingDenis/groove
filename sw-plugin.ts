import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Emits `sw.js` with the full list of built files, so the app opens without a network once it
 * has loaded one time. The cache name is a hash of the file names and contents: every build
 * that changes anything gets a new cache and a new worker.
 */
export function serviceWorker(): Plugin {
  return {
    name: 'groove-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const hash = createHash('sha256');
      const files = new Set<string>(['./']);
      for (const [name, chunk] of Object.entries(bundle)) {
        if (name.endsWith('.map')) continue;
        files.add('./' + name);
        hash.update(name);
        hash.update(chunk.type === 'chunk' ? chunk.code : typeof chunk.source === 'string' ? chunk.source : Buffer.from(chunk.source));
      }
      for (const entry of readdirSync('public', { withFileTypes: true })) {
        const { name } = entry;
        if (entry.isDirectory()) continue; // the covers of the beats: for link previews too, the pages draw their own
        if (name.startsWith('og-')) continue; // link-preview image: for crawlers, not needed offline
        files.add('./' + name);
        hash.update(name);
        hash.update(readFileSync(join('public', name)));
      }
      const version = hash.digest('hex').slice(0, 12);
      const template = readFileSync('src/pwa/sw-template.js', 'utf8');
      const source = template
        .replace('__VERSION__', JSON.stringify(version))
        .replace('__FILES__', JSON.stringify([...files].sort()));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}
