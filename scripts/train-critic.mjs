// Teaches the critic's ear (src/lab/ear.ts) from the phrase library (src/lab/corpus) and writes src/lab/corpus/table.ts.
// Run it after changing the library or the ear's measures; not part of the build:
//   node --experimental-transform-types --no-warnings scripts/train-critic.mjs
// Every fourth phrase is held out: it teaches nothing, and tests/critic-bench.test.ts tests the critic on those only.
// The numbers printed come from five-fold cross-validation, so no phrase is judged by a table it helped to make.
// The counts of moves, tones and onsets also take in those of PDMX (scripts/data/pdmx-counts.json, learn-pdmx.mjs):
// how much they weigh against the library's own is chosen here by the same cross-validation. The weights of the model
// are still learnt from the library alone.
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// the sources import each other without an extension, as Vite reads them
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(`${s}.ts`, c); throw e; } } });
globalThis.$state = Object.assign((x) => x, { snapshot: (x) => x });
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => import(pathToFileURL(join(root, 'src/lab', p)).href);
const { LINES, BEAT_GROOVES } = await load('corpus/phrase.ts');
const { PROGRESSIONS } = await load('corpus/phrases.ts');
const { spoilBeat, spoilLine } = await load('corpus/spoil.ts');
const { heldOut, contextOf } = await load('corpus/bench.ts');
const { FIRST, lineOf, moveOf, placeOf, rootsUnder } = await load('ear.ts');
const { FEATURES, partFeatures } = await load('critic.ts');
const { mulberry32 } = await load('generate.ts');

const pc = (n) => ((n % 12) + 12) % 12;
const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const COPIES = 12;
const LINE_SPOILS = ['shuffle', 'wander', 'late', 'monotone'];
const BEAT_SPOILS = ['shuffle', 'wander', 'late', 'monotone', 'flat'];
/** The measures a role's ear may use: those that depend on the order of the notes, and a few the critic had. */
const USES = {
  lead: ['chordFit', 'movement', 'leaps', 'motif', 'ending'],
  bells: ['chordFit', 'movement', 'motif'],
  bass: ['movement', 'repeat', 'downbeat'],
  beat: ['backbeat', 'kickSync', 'turn'],
};
const uses = (role) => [...USES[role], ...FEATURES[role].filter((k) => k.startsWith('ear.') && (role === 'beat' || k !== 'ear.touch'))];

const logs = (row, k) => { const sum = row.reduce((a, b) => a + b, 0) + k * row.length; return row.map((x) => r4(Math.log2((x + k) / sum))); };
const PDMX = JSON.parse(readFileSync(join(root, 'scripts/data/pdmx-counts.json'), 'utf8'));
const total = (m) => m.flat(3).reduce((a, b) => a + b, 0);
/** The library's counts with PDMX's added, which all together weigh `w` times as much as the library's. */
const mix = (own, theirs, w) => { const k = (w * total(own)) / Math.max(1, total(theirs)); const add = (a, b) => (Array.isArray(a) ? a.map((x, i) => add(x, b[i])) : a + k * b); return add(own, theirs); };
function count(lines, grooves, w) {
  const move = Array.from({ length: 10 }, () => Array(9).fill(0));
  const tone = [0, 1].map(() => [0, 1, 2].map(() => Array(12).fill(0)));
  const onset = [Array(16).fill(0), Array(16).fill(0)];
  for (const p of lines) {
    const bass = p.role === 'bass';
    const line = lineOf(p.hits, bass);
    let prev = FIRST;
    line.slice(1).forEach((n, i) => { const m = moveOf(n - line[i]); move[prev][m]++; prev = m; });
    const under = rootsUnder(p.hits, bass, contextOf(p), p.key);
    p.hits.forEach((h, i) => { tone[bass ? 1 : 0][placeOf(h.step)][pc(line[i] - under[i])]++; onset[bass ? 1 : 0][h.step % 16]++; });
  }
  const steps = Array(12).fill(0);
  for (const p of PROGRESSIONS) { const r = p.chords.split(' ').map((c) => parseInt(c, 10)); r.forEach((x, i) => { const d = pc(r[(i + 1) % r.length] - x); if (d) steps[d]++; }); }
  const drum = Object.fromEntries(['kick', 'snare', 'hat'].map((v) => {
    const n = Array(16).fill(0.5);
    for (const g of grooves) for (const h of g.drums[v]) n[h.step % 16] += 1 / g.bars;
    return [v, n.map((x) => r4(x / (grooves.length + 1)))];
  }));
  const lift = (row) => logs(row, 0.7).map((x) => r4(x + 4));
  return {
    move: mix(move, PDMX.move, w).map((r) => logs(r, 0.7)),
    tone: tone.map((t, i) => mix(t, PDMX.tone[i], w).map((r) => logs(r, 0.7))),
    onset: onset.map((r, i) => lift(mix(r, PDMX.onset[i], w))),
    root: logs(steps, 1), drum, model: {},
  };
}

const pairsOf = (role, items, table) => items.flatMap((p, pi) => {
  const total = p.bars * 16;
  const feats = (part) => partFeatures(role, part, role === 'beat' ? { from: [] } : contextOf(p), p.key ?? { root: 9, scale: 'minor' }, p.bars, table);
  const real = feats(p.drums ?? p.hits);
  return (role === 'beat' ? BEAT_SPOILS : LINE_SPOILS).flatMap((how) => Array.from({ length: COPIES }, (_, i) => {
    const rng = mulberry32(pi * 7919 + i * 131 + 17);
    const bad = p.drums ? spoilBeat(p.drums, how, rng, total) : spoilLine(p.hits, how, rng, total);
    if (JSON.stringify(bad) === JSON.stringify(p.drums ?? p.hits)) return null;
    return { how, site: !!p.site, real, bad: feats(bad) };
  })).filter(Boolean);
});

/** A pairwise logistic model: the phrase should score above its copy. */
function fit(role, pairs) {
  const keys = uses(role);
  const d = pairs.map((p) => keys.map((k) => p.real[k] - p.bad[k]));
  const sd = keys.map((_, i) => Math.sqrt(mean(d.map((x) => x[i] ** 2))) || 1);
  const w = keys.map(() => 0);
  for (let it = 0; it < 400; it++) {
    const g = keys.map(() => 0);
    for (const x of d) { const z = x.reduce((a, v, i) => a + (v / sd[i]) * w[i], 0); const e = 1 / (1 + Math.exp(z)); x.forEach((v, i) => { g[i] += (e * v) / sd[i]; }); }
    w.forEach((_, i) => { w[i] += 0.8 * (g[i] / d.length - 0.01 * w[i]); });
  }
  const model = Object.fromEntries(keys.map((k, i) => [k, r4(w[i] / sd[i])]));
  const z = (f) => keys.reduce((a, k) => a + model[k] * f[k], 0);
  const reals = [...new Set(pairs.map((p) => p.real))].map(z), bads = pairs.map((p) => z(p.bad));
  const spread = (a) => Math.sqrt(mean(a.map((x) => (x - mean(a)) ** 2)));
  return { w: model, mid: r4((mean(reals) + mean(bads)) / 2), width: r4(Math.max(0.2, (spread(reals) + spread(bads)) / 2)) };
}
const wins = (model, pairs, only) => { const z = (f) => Object.entries(model.w).reduce((a, [k, x]) => a + x * f[k], 0); const p = pairs.filter(only); return `${Math.round((100 * p.filter((x) => z(x.real) > z(x.bad) + 1e-9).length) / Math.max(1, p.length))}%`; };

const itemsOf = (role) => (role === 'beat' ? BEAT_GROOVES : LINES.filter((p) => p.role === (role === 'bass' ? 'bass' : 'lead')));
const WEIGHTS = [0, 0.5, 1, 2, 4, 8];
/** Cross-validation of one role's ear with PDMX weighing `w`: the share of pairs won for each way of spoiling. */
function validate(role, w) {
  const items = itemsOf(role);
  const judged = [];
  for (let k = 0; k < 5; k++) {
    const inFold = new Set(items.filter((_, i) => i % 5 === k).map((p) => p.id));
    const table = count(LINES.filter((p) => !inFold.has(p.id)), BEAT_GROOVES.filter((p) => !inFold.has(p.id)), w);
    const model = fit(role, pairsOf(role, items.filter((p) => !inFold.has(p.id)), table));
    judged.push([model, pairsOf(role, items.filter((p) => inFold.has(p.id)), table)]);
  }
  const share = (only) => { let n = 0, t = 0; for (const [m, ps] of judged) { const q = ps.filter(only); t += q.length; n += (parseFloat(wins(m, q, () => true)) / 100) * q.length; } return Math.round((100 * n) / Math.max(1, t)); };
  const spoils = role === 'beat' ? BEAT_SPOILS : LINE_SPOILS;
  return { by: Object.fromEntries(spoils.map((h) => [h, share((p) => p.how === h)])), site: share((p) => p.site && p.how === 'shuffle') };
}
const shown = (role, w, v) => console.log(role.padEnd(6), `pdmx ×${w}`.padEnd(10), Object.entries(v.by).map(([h, x]) => `${h} ${x}%`).join(', '), `| site only, shuffle: ${v.site}%`);
// one weight for every role: the one with the best average over the lines
const tried = WEIGHTS.map((w) => {
  const by = ['lead', 'bells', 'bass'].map((role) => { const v = validate(role, w); shown(role, w, v); return mean(Object.values(v.by)); });
  return { w, score: mean(by) };
});
const WEIGHT = process.env.PDMX_WEIGHT !== undefined ? Number(process.env.PDMX_WEIGHT) : tried.reduce((a, b) => (b.score > a.score + 0.25 ? b : a)).w;
console.log('average by weight:', tried.map((t) => `×${t.w} ${t.score.toFixed(1)}`).join(', '), '→ using', WEIGHT);
shown('beat', 0, validate('beat', 0));

const taught = (a) => a.filter((p) => !heldOut(p.id));
const table = count(taught(LINES), taught(BEAT_GROOVES), WEIGHT);
for (const role of ['beat', 'bass', 'lead', 'bells']) table.model[role] = fit(role, pairsOf(role, taught(itemsOf(role)), table));
const text = JSON.stringify(table, null, 1).replace(/\n\s+(-?[\d.]+,?)/g, ' $1').replace(/(\d)\n\s+\]/g, '$1 ]');
writeFileSync(join(root, 'src/lab/corpus/table.ts'), `import type { EarTable } from '../ear';\n\n/** Made by scripts/train-critic.mjs from the phrase library and PDMX's counts. Do not edit by hand. */\nexport const TABLE: EarTable = ${text};\n`);
console.log('written src/lab/corpus/table.ts');
for (const r of Object.keys(table.model)) console.log(r, JSON.stringify(table.model[r]));
