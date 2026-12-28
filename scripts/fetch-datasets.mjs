// Downloads the open datasets the learn-*.mjs scripts read. They stay outside the repository and never ship.
//   node scripts/fetch-datasets.mjs [folder]     (default: GROOVE_DATA, or groove-datasets in the temporary folder)
// Groove MIDI Dataset (Google Magenta), CC BY 4.0: https://magenta.tensorflow.org/datasets/groove
// PDMX (Long, Novack et al.), CC BY 4.0: https://zenodo.org/records/15571083
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from './lib/data.mjs';

const FILES = [
  { dir: 'gmd', name: 'gmd.zip', url: 'https://storage.googleapis.com/magentadata/datasets/groove/groove-v1.0.0-midionly.zip', sha256: '651cbc524ffb891be1a3e46d89dc82a1cecb09a57c748c7b45b844c4841dcc1e' },
  { dir: 'pdmx', name: 'PDMX.csv', url: 'https://zenodo.org/records/15571083/files/PDMX.csv?download=1', md5: '30392ccf38bb63ce70e7afae70f9c88c' },
  { dir: 'pdmx', name: 'mid.tar.gz', url: 'https://zenodo.org/records/15571083/files/mid.tar.gz?download=1', md5: 'd920a21b2fcd99a56d9c381b39debbb2' },
];

const hashOf = (path, algorithm) => new Promise((done, fail) => {
  const h = createHash(algorithm);
  createReadStream(path).on('data', (d) => h.update(d)).on('end', () => done(h.digest('hex'))).on('error', fail);
});

const root = process.argv[2] ?? dataDir();
for (const f of FILES) {
  const dir = join(root, f.dir), path = join(dir, f.name);
  mkdirSync(dir, { recursive: true });
  if (!existsSync(path)) execFileSync('curl', ['-fsSL', '-o', path, f.url], { stdio: 'inherit' });
  const [algorithm, want] = f.md5 ? ['md5', f.md5] : ['sha256', f.sha256];
  const got = await hashOf(path, algorithm);
  if (got !== want) throw new Error(`${path}: ${algorithm} is ${got}, expected ${want}`);
  console.log('ok', path);
}
