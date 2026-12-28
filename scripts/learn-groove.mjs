// Averages how drummers play each sixteenth of the bar (loudness, and how early or late) over the Groove MIDI Dataset,
// and writes src/lab/corpus/groove.ts. Jazz and shuffles are left out: their swing is its own grid.
//   node scripts/fetch-datasets.mjs && node scripts/learn-groove.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataDir } from './lib/data.mjs';
import { readMidi } from './lib/midi.mjs';

const dir = join(dataDir(), 'gmd');
if (!existsSync(join(dir, 'x'))) { mkdirSync(join(dir, 'x')); execFileSync('unzip', ['-q', join(dir, 'gmd.zip'), '-d', join(dir, 'x')]); }
const base = join(dir, 'x/groove');
const [head, ...lines] = readFileSync(join(base, 'info.csv'), 'utf8').trim().split('\n').map((l) => l.split(','));
const rows = lines.map((l) => Object.fromEntries(head.map((k, i) => [k, l[i]])));

// the Roland kit's notes: side stick and rim count as the snare, the pedal as the hat
const VOICE = { 36: 'kick', 38: 'snare', 40: 'snare', 37: 'snare', 42: 'hat', 22: 'hat', 44: 'hat', 46: 'hat', 26: 'hat' };
const seen = Object.fromEntries(['kick', 'snare', 'hat'].map((v) => [v, Array.from({ length: 16 }, () => ({ vel: [], off: [] }))]));
let files = 0;
for (const r of rows) {
  if (r.beat_type !== 'beat' || r.time_signature !== '4-4' || /jazz|shuffle|swing|blues/.test(r.style)) continue;
  const midi = readMidi(readFileSync(join(base, r.midi_filename)));
  const step = midi.ppq / 4;
  files++;
  for (const n of midi.tracks.flatMap((t) => t.notes)) {
    const v = VOICE[n.pitch];
    if (!v) continue;
    const s = Math.round(n.tick / step);
    seen[v][((s % 16) + 16) % 16].vel.push(n.vel / 127);
    seen[v][((s % 16) + 16) % 16].off.push(n.tick / step - s);
  }
}
const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const r3 = (x) => Math.round(x * 1000) / 1000;
// drummers sit a touch ahead of the metronome throughout: what counts is each sixteenth against the rest
const early = median(Object.values(seen).flat().flatMap((x) => x.off));
const table = Object.fromEntries(Object.entries(seen).map(([v, at]) => {
  const all = mean(at.flatMap((x) => x.vel));
  // loudness as a share of the voice's own mean, so a written beat keeps its level
  return [v, { vel: at.map((x) => r3(mean(x.vel) / all)), nudge: at.map((x) => r3(median(x.off) - early)) }];
}));
const hits = Object.values(seen).flat().reduce((a, x) => a + x.vel.length, 0);
console.log('played beats read:', files, 'hits:', hits);
const text = Object.entries(table).map(([v, t]) => `  ${v}: {\n    vel: [${t.vel.join(', ')}],\n    nudge: [${t.nudge.join(', ')}],\n  },`).join('\n');
writeFileSync(join(fileURLToPath(new URL('..', import.meta.url)), 'src/lab/corpus/groove.ts'), `// Made by scripts/learn-groove.mjs from the Groove MIDI Dataset (Google Magenta, CC BY 4.0,
// https://magenta.tensorflow.org/datasets/groove). Do not edit by hand.

/** For each sixteenth of the bar: loudness against the drum's own mean, and how far off the grid (in sixteenths). */
export const PLAYED: Record<'kick' | 'snare' | 'hat', { vel: number[]; nudge: number[] }> = {
${text}
};
`);
