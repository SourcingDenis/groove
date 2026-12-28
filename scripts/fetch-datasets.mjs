// Downloads the open datasets the learn-*.mjs scripts read. They stay outside the repository and never ship.
//   node scripts/fetch-datasets.mjs [folder]     (default: GROOVE_DATA, or groove-datasets in the temporary folder)
// Groove MIDI Dataset (Google Magenta), CC BY 4.0: https://magenta.tensorflow.org/datasets/groove
// Lakh MIDI Dataset, clean_midi (Colin Raffel), CC BY 4.0: https://colinraffel.com/projects/lmd/
// The licence covers the collection, not the songs in it: only counts are taken from them (learn-lakh.mjs).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from './lib/data.mjs';

const FILES = [
  { dir: 'gmd', name: 'gmd.zip', url: 'https://storage.googleapis.com/magentadata/datasets/groove/groove-v1.0.0-midionly.zip', sha256: '651cbc524ffb891be1a3e46d89dc82a1cecb09a57c748c7b45b844c4841dcc1e' },
  { dir: 'lakh', name: 'clean_midi.tar.gz', url: 'http://hog.ee.columbia.edu/craffel/lmd/clean_midi.tar.gz', sha256: 'de1bb64cbc0cf35545a05b5c3e786aa6890cfa144edffc4b827ff41bf8c33dc5' },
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
