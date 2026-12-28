// Counts how the songs of the Lakh MIDI Dataset (clean_midi) move and writes scripts/data/lakh-counts.json, which
// train-critic.mjs reads. The songs are other people's: only counts leave this script for the repository, never a
// phrase, a riff or a name, and a count too small to be a habit is dropped. A tenth of the songs is kept out of the
// counts and another tenth is lent to the trainer: their phrases go to files beside the download, for the trainer's exam
// and lessons, and nowhere else.
//   node scripts/fetch-datasets.mjs && node --experimental-transform-types --no-warnings scripts/learn-lakh.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from './lib/data.mjs';
import { load, ROOT } from './lib/load.mjs';
import { readMidi } from './lib/midi.mjs';
const { FIRST, lineOf, moveOf, placeOf } = await load('ear.ts');

const dir = join(dataDir(), 'lakh');
const base = join(dir, 'x/clean_midi');
if (!existsSync(base)) { mkdirSync(join(dir, 'x'), { recursive: true }); execFileSync('tar', ['-xzf', join(dir, 'clean_midi.tar.gz'), '-C', join(dir, 'x')]); }

const pc = (n) => ((n % 12) + 12) % 12;
const PROFILE = { major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17] };
/** The key whose profile (Krumhansl) the notes' lengths follow best. */
function keyOf(notes) {
  const h = Array(12).fill(0);
  for (const n of notes) h[pc(n.pitch)] += n.dur;
  const mh = h.reduce((a, b) => a + b, 0) / 12;
  let best = null, score = -Infinity;
  for (const [scale, p] of Object.entries(PROFILE)) {
    const mp = p.reduce((a, b) => a + b, 0) / 12;
    const sp = Math.sqrt(p.reduce((a, x) => a + (x - mp) ** 2, 0));
    for (let root = 0; root < 12; root++) {
      const s = h.reduce((a, x, i) => a + (x - mh) * (p[pc(i - root)] - mp), 0) / sp;
      if (s > score) { score = s; best = { root, scale }; }
    }
  }
  return best;
}
const hash = (text) => { let h = 2166136261; for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h >>> 7; };

const counts = {
  songs: 0, phrases: 0,
  move: Array.from({ length: 10 }, () => Array(9).fill(0)),
  tone: [0, 1].map(() => [0, 1, 2].map(() => Array(12).fill(0))),
  onset: [Array(16).fill(0), Array(16).fill(0)],
  root: Array(12).fill(0),
  drum: { bars: 0, kick: Array(16).fill(0), snare: Array(16).fill(0), hat: Array(16).fill(0) },
};
const exam = [], study = [];
const KIT = { 35: 'kick', 36: 'kick', 37: 'snare', 38: 'snare', 39: 'snare', 40: 'snare', 42: 'hat', 44: 'hat', 46: 'hat' };
const PER_PART = 8;
const seenSongs = new Set(), seen = new Set();

const songs = readdirSync(base, { recursive: true }).filter((f) => /\.mid$/i.test(f)).sort();
for (const file of songs) {
  // "Title.2.mid" is another copy of "Title.mid"
  const name = file.toLowerCase().replace(/(\.\d+)?\.mid$/, '');
  if (seenSongs.has(name)) continue;
  let midi;
  try { midi = readMidi(readFileSync(join(base, file))); } catch { continue; }
  if (midi.sigs.some((s) => s.num !== 4 || s.den !== 4)) continue;
  seenSongs.add(name);
  const testing = hash(name) % 10 === 0;
  // another tenth is counted and also lent to the trainer, to learn the ear's weights on
  const studying = hash(name) % 10 === 1;
  const step = midi.ppq / 4;
  const onGrid = (notes) => notes.filter((n) => Math.abs(n.tick / step - Math.round(n.tick / step)) < 0.2).length >= notes.length * 0.9;
  const all = midi.tracks.flatMap((t) => t.notes);
  const drums = all.filter((n) => n.channel === 9 && KIT[n.pitch]);
  const parts = midi.tracks.map((t) => t.notes.filter((n) => n.channel !== 9)).filter((n) => n.length >= 16);
  if (!parts.length) continue;
  const key = keyOf(parts.flat());

  const picked = parts.flatMap((notes) => {
    if (!onGrid(notes)) return [];
    const at = new Map();
    for (const n of notes) { const s = Math.round(n.tick / step); at.set(s, [...(at.get(s) ?? []), n]); }
    if (at.size < notes.length * 0.9) return [];
    const mid = notes.map((n) => n.pitch).sort((a, b) => a - b)[notes.length >> 1];
    const role = mid < 52 ? 'bass' : mid >= 55 && mid <= 84 ? 'lead' : null;
    return role ? [{ role, at, size: notes.length }] : [];
  });
  const leads = picked.filter((p) => p.role === 'lead').sort((a, b) => b.size - a.size).slice(0, 2);
  const bass = picked.filter((p) => p.role === 'bass').sort((a, b) => b.size - a.size)[0];

  // the root of each bar, from the bass: its changes are the progression
  const roots = new Map();
  if (bass) for (const s of [...bass.at.keys()].sort((a, b) => a - b)) if (!roots.has(Math.floor(s / 16))) roots.set(Math.floor(s / 16), pc(Math.min(...bass.at.get(s).map((n) => n.pitch))));

  if (!testing) {
    for (const [bar, r] of roots) { const next = roots.get(bar + 1); if (next !== undefined && next !== r) counts.root[pc(next - r)]++; }
    if (drums.length >= 32 && onGrid(drums)) {
      const hits = new Set(drums.map((n) => `${KIT[n.pitch]} ${Math.round(n.tick / step)}`));
      counts.drum.bars += new Set(drums.map((n) => Math.floor(Math.round(n.tick / step) / 16))).size;
      for (const h of hits) { const [voice, s] = h.split(' '); counts.drum[voice][Number(s) % 16]++; }
    }
  }

  // two bars of the drums of a song lent to the exam or the lessons, as loud as they were written
  if ((testing || studying) && drums.length >= 32 && onGrid(drums)) {
    let taken = 0;
    for (let from = 0; taken < 4 && from <= Math.max(...drums.map((n) => Math.round(n.tick / step))); from += 32) {
      const beat = { kick: [], snare: [], hat: [] };
      for (const n of drums) {
        const s = Math.round(n.tick / step) - from, row = beat[KIT[n.pitch]];
        if (s >= 0 && s < 32 && !row.some((h) => h.step === s)) row.push({ step: s, notes: [], vel: Math.round(n.vel / 1.27) / 100, len: 1 });
      }
      for (const row of Object.values(beat)) row.sort((a, b) => a.step - b.step);
      const mark = `beat ${Object.values(beat).map((row) => row.map((h) => h.step).join()).join(';')}`;
      if (Object.values(beat).filter((row) => row.length >= 2).length < 2 || seen.has(mark)) continue;
      seen.add(mark);
      taken++;
      (testing ? exam : study).push({ role: 'beat', bars: 2, drums: beat });
    }
  }

  let used = false;
  for (const part of [...leads, ...(bass ? [bass] : [])]) {
    const isBass = part.role === 'bass';
    const end = Math.max(...part.at.keys());
    let taken = 0;
    for (let from = 0; from <= end && taken < PER_PART; from += 32) {
      const hits = [];
      for (let s = from; s < from + 32; s++) { const n = part.at.get(s); if (n) hits.push({ step: s - from, notes: n.map((x) => x.pitch), len: Math.max(1, Math.round(n[0].dur / step)) }); }
      const line = lineOf(hits, isBass);
      if (hits.length < (isBass ? 4 : 6) || hits.length > 28 || new Set(line).size < (isBass ? 2 : 3)) continue;
      // a bar played again, here or in another song, is counted once
      const mark = `${part.role} ${hits.map((h, i) => `${h.step}:${line[i] - line[0]}`).join()}`;
      if (seen.has(mark)) continue;
      seen.add(mark);
      taken++;
      const under = (s) => roots.get(Math.floor((from + s) / 16)) ?? key.root;
      if (testing || studying) {
        (testing ? exam : study).push({
          role: part.role, key, bars: 2, roots: [under(0), under(16)],
          hits: hits.map((h, i) => ({ step: h.step, notes: [line[i]], len: Math.min(h.len, (hits[i + 1]?.step ?? 32) - h.step) })),
        });
        if (testing) continue;
      }
      let prev = FIRST;
      line.slice(1).forEach((n, i) => { const m = moveOf(n - line[i]); counts.move[prev][m]++; prev = m; });
      hits.forEach((h, i) => {
        counts.tone[isBass ? 1 : 0][placeOf(h.step)][pc(line[i] - under(h.step))]++;
        counts.onset[isBass ? 1 : 0][h.step % 16]++;
      });
      counts.phrases++; used = true;
    }
  }
  if (used) counts.songs++;
}

// a count this small says something about one song rather than about songs
const LEAST = 25;
const trim = (x) => (Array.isArray(x) ? x.map(trim) : x >= LEAST ? x : 0);
for (const k of ['move', 'tone', 'onset', 'root']) counts[k] = trim(counts[k]);
console.log('counted:', counts.songs, 'songs,', counts.phrases, 'phrases,', counts.drum.bars, 'drum bars; kept for the exam:', exam.length, 'phrases');
mkdirSync(join(ROOT, 'scripts/data'), { recursive: true });
writeFileSync(join(ROOT, 'scripts/data/lakh-counts.json'), `${JSON.stringify(counts)}\n`);
writeFileSync(join(dir, 'exam.json'), JSON.stringify(exam));
writeFileSync(join(dir, 'study.json'), JSON.stringify(study));
