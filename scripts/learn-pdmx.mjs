// Counts how melodies and bass lines move in PDMX and writes scripts/data/pdmx-counts.json, which train-critic.mjs reads.
// Only counts are kept: no tune, and no part of one, goes into the repository or the app. At the time of writing the
// trainer's cross-validation gives them no weight: folk and classical counts did not help tell the library's phrases.
//   node scripts/fetch-datasets.mjs && node --experimental-transform-types --no-warnings scripts/learn-pdmx.mjs
// Uploads there are marked public domain by whoever uploaded them, and some are covers of songs that are not. So
// beyond PDMX's own no_license_conflict set, a score is read only when its composer is "traditional" or one of the
// composers below, all dead for more than 70 years. A score with no composer is left out.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from './lib/data.mjs';
import { load, ROOT } from './lib/load.mjs';
import { readMidi } from './lib/midi.mjs';
const { FIRST, lineOf, moveOf, placeOf } = await load('ear.ts');

const TRADITIONAL = /^\(?(trad|traditional|tradicional|traditionell|traditionnel|traditioneel|anon|anonymous|anonim)\.?\)?( (irish|scottish|english|american|french|german|folk ?song|tune|air))?\??$/;
const OLD = [
  'j\\.? ?s\\.? ?bach', 'johann sebastian bach', '(w\\.? ?a\\.? |wolfgang amadeus )?mozart', '(ludwig van )?beethoven', '(joseph |franz joseph )?haydn', '(g\\.? ?f\\.? )?h(a|ä)e?ndel', 'george frideric handel',
  '(franz )?schubert', '(fr(é|e)d(é|e)ric )?chopin', '(johannes )?brahms', '(franz )?liszt', '(antonio )?vivaldi', '(johann )?pachelbel', '(michael )?praetorius', '(john )?dowland', '(thomas )?morley', '(henry )?purcell',
  "(turlough )?o'?carolan", 'niel gow', 'neil gow', 'nathaniel gow', 'william marshall', '(j\\.? ?)?(james )?scott skinner', 'j\\.? ?s\\.? ?skinner', 'robert petrie', 'robert mackintosh', 'abraham mackintosh', 'alexander walker', 'peter milne', 'james hill',
  'tielman susato', '(claude )?debussy', '(edvard )?grieg', '(georg philipp )?telemann', '(arcangelo )?corelli', '(robert )?schumann', '(felix )?mendelssohn', '(pyotr ilyich )?tchaikovsky', 'orlando (di )?lass(o|us)', 'josquin des prez', 'william byrd', 'thomas tallis', '(claudio )?monteverdi',
].join('|');
const COMPOSER = new RegExp(`^(${OLD})( \\(?\\d{4} ?[-–] ?\\d{4}\\)?)?\\.?$`);
const NOT_HERE = /rock|pop|soundtrack|jazz|rbfunksoul|electronic|hiphop|metal|country|reggae|latin|newage|experimental|comedy|disco/;

/** The rows of a CSV file with quoted fields, as objects, read a piece at a time. */
async function* rows(path) {
  let head = null, row = [], field = '', quoted = false, quoteSeen = false;
  for await (const chunk of createReadStream(path, 'utf8')) {
    for (const ch of chunk) {
      if (quoted) {
        if (quoteSeen) { quoteSeen = false; if (ch === '"') { field += '"'; continue; } quoted = false; }
        else if (ch === '"') { quoteSeen = true; continue; }
        else { field += ch; continue; }
      }
      if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n') {
        row.push(field); field = '';
        if (head) yield Object.fromEntries(head.map((k, i) => [k, row[i]])); else head = row;
        row = [];
      } else if (ch !== '\r') field += ch;
    }
  }
}

const dir = join(dataDir(), 'pdmx');
const wanted = [];
for await (const r of rows(join(dir, 'PDMX.csv'))) {
  if (r['subset:no_license_conflict'] !== 'True' || r['subset:all_valid'] !== 'True' || !r.mid || NOT_HERE.test(r.genres)) continue;
  const who = r.composer_name.trim().toLowerCase();
  if (TRADITIONAL.test(who) || COMPOSER.test(who)) wanted.push(r.mid.replace(/^\.\//, ''));
}
console.log('scores whose rights are clear:', wanted.length);

const out = join(dir, 'picked');
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
writeFileSync(join(dir, 'picked.txt'), `${wanted.join('\n')}\n`);
execFileSync('tar', ['-xzf', join(dir, 'mid.tar.gz'), '-C', out, '-T', join(dir, 'picked.txt')], { stdio: 'inherit' });

const pc = (n) => ((n % 12) + 12) % 12;
const PROFILE = { major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17] };
/** The key whose profile (Krumhansl) the notes' lengths follow best. */
function tonic(notes) {
  const h = Array(12).fill(0);
  for (const n of notes) h[pc(n.pitch)] += n.dur;
  const mh = h.reduce((a, b) => a + b, 0) / 12;
  let best = 0, score = -Infinity;
  for (const p of Object.values(PROFILE)) {
    const mp = p.reduce((a, b) => a + b, 0) / 12;
    const sp = Math.sqrt(p.reduce((a, x) => a + (x - mp) ** 2, 0));
    for (let r = 0; r < 12; r++) {
      const s = h.reduce((a, x, i) => a + (x - mh) * (p[pc(i - r)] - mp), 0) / sp;
      if (s > score) { score = s; best = r; }
    }
  }
  return best;
}

const counts = {
  scores: 0, phrases: 0, lead: 0, bass: 0,
  move: Array.from({ length: 10 }, () => Array(9).fill(0)),
  tone: [0, 1].map(() => [0, 1, 2].map(() => Array(12).fill(0))),
  onset: [Array(16).fill(0), Array(16).fill(0)],
};
const seen = new Set();
const PER_PART = 4;

for (const file of wanted) {
  const path = join(out, file);
  if (!existsSync(path)) continue;
  let midi;
  try { midi = readMidi(readFileSync(path)); } catch { continue; }
  if (midi.sigs.some((s) => s.num !== 4 || s.den !== 4)) continue;
  const step = midi.ppq / 4;
  const parts = midi.tracks.map((t) => t.notes.filter((n) => n.channel !== 9)).filter((n) => n.length >= 8);
  if (!parts.length) continue;
  const root = tonic(parts.flat());
  const picked = parts.flatMap((notes) => {
    // on the grid of sixteenths, and one note at a time: triplets and chords are another matter
    if (notes.filter((n) => Math.abs(n.tick / step - Math.round(n.tick / step)) < 0.1).length < notes.length * 0.95) return [];
    const at = new Map();
    for (const n of notes) { const s = Math.round(n.tick / step); at.set(s, [...(at.get(s) ?? []), n]); }
    if (at.size < notes.length * 0.9) return [];
    const mid = notes.map((n) => n.pitch).sort((a, b) => a - b)[notes.length >> 1];
    const role = mid < 52 ? 'bass' : mid >= 55 && mid <= 84 ? 'lead' : null;
    return role ? [{ role, at }] : [];
  });
  const lead = picked.find((p) => p.role === 'lead'), bass = picked.find((p) => p.role === 'bass');
  let used = false;
  for (const part of [lead, bass]) {
    if (!part) continue;
    const isBass = part.role === 'bass';
    let taken = 0;
    const end = Math.max(...part.at.keys());
    for (let from = 0; from <= end && taken < PER_PART; from += 32) {
      const hits = [];
      for (let s = from; s < from + 32; s++) { const n = part.at.get(s); if (n) hits.push({ step: s - from, notes: n.map((x) => x.pitch) }); }
      const line = lineOf(hits, isBass);
      if (hits.length < (isBass ? 4 : 6) || hits.length > 32 || new Set(line).size < (isBass ? 2 : 4)) continue;
      const mark = hits.map((h, i) => `${h.step}:${line[i] - line[0]}`).join();
      if (seen.has(mark)) continue;
      seen.add(mark);
      let prev = FIRST;
      line.slice(1).forEach((n, i) => { const m = moveOf(n - line[i]); counts.move[prev][m]++; prev = m; });
      hits.forEach((h, i) => {
        // the root under a note: the bass's lowest note so far in its bar, else the tonic
        const bar = Math.floor((from + h.step) / 16) * 16;
        let under = null;
        if (bass) for (let s = bar; s < bar + 16 && under === null; s++) { const n = bass.at.get(s); if (n) under = Math.min(...n.map((x) => x.pitch)); }
        counts.tone[isBass ? 1 : 0][placeOf(h.step)][pc(line[i] - (under ?? root))]++;
        counts.onset[isBass ? 1 : 0][h.step % 16]++;
      });
      taken++; used = true;
      counts.phrases++; counts[part.role]++;
    }
  }
  if (used) counts.scores++;
}
console.log('read:', counts.scores, 'scores,', counts.phrases, 'phrases (lead', counts.lead, ', bass', counts.bass, ')');
writeFileSync(join(ROOT, 'scripts/data/pdmx-counts.json'), `${JSON.stringify(counts)}\n`);
rmSync(out, { recursive: true, force: true });
