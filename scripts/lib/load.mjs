// Loads the app's own TypeScript in a script: the sources import each other without an extension, as Vite reads them.
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(`${s}.ts`, c); throw e; } } });
globalThis.$state = Object.assign((x) => x, { snapshot: (x) => x });
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const load = (p) => import(pathToFileURL(join(ROOT, 'src/lab', p)).href);
