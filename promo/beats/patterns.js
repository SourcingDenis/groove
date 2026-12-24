// The notes of a beat come from Groove's own generator and critic. Hundreds of takes per part are made to fit the parts
// already there (bass on the kick, chords on the bass, lead on the chords, bells in the gaps of the lead); whole
// ensembles compete, and what wins is what the critic rates high and what is not banal (see `interest`).
import { buildPart, bassRoots } from '../../src/lab/build.ts';
import { likeness, partFeatures, scorePart, TERM_LABELS } from '../../src/lab/critic.ts';
import { chordsFromHits } from '../../src/lab/generate.ts';
import { rankAcid, renderSection } from '../../src/lab/acid.ts';
import { notes } from './lib.js';

const BARS = 8, N = BARS * 16;
const pc = (n) => ((n % 12) + 12) % 12;
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const peak = (x, a, b, c, d) => (x <= a || x >= d ? 0 : x < b ? (x - a) / (b - a) : x <= c ? 1 : (d - x) / (d - c));

/** A finished track plays the same every time: a doubtful note is in or out. */
const settled = (hits) => hits.flatMap((h) => {
  if ((h.prob ?? 1) < 0.5 || (h.every && h.every[0] !== 1)) return [];
  const { prob, every, ...rest } = h;
  return h.step < N ? [{ ...rest, len: Math.min(h.len, N - h.step) }] : [];
});

const bar = (hits, a, bars) => hits.filter((h) => h.step >= a * 16 && h.step < (a + bars) * 16).map((h) => ({ s: h.step - a * 16, n: Math.max(...h.notes), l: h.len }));
const shared = (a, b, f) => { const A = new Set(a.map(f)), B = new Set(b.map(f)); return [...A].filter((x) => B.has(x)).length / Math.max(1, new Set([...A, ...B]).size); };

/**
 * What the critic does not ask: is it worth hearing twice? An answer that keeps the rhythm of the call and changes its
 * notes, a second half that is not the first again, notes off the beat, room to breathe, more than two pitches and
 * lengths, a line that turns. 0..1.
 */
export function interest(role, hits) {
  if (hits.length < 4) return { all: 0, dialogue: 0 };
  // calls and answers of one bar, two bars, four bars: the best of them counts
  const dialogue = Math.max(...[1, 2, 4].map((span) => mean(Array.from({ length: BARS / span / 2 }, (_, k) => {
    const call = bar(hits, k * 2 * span, span), reply = bar(hits, (k * 2 + 1) * span, span);
    if (call.length < 2 || reply.length < 2) return 0;
    const rhythm = shared(call, reply, (x) => x.s), tune = shared(call, reply, (x) => `${x.s}:${x.n}`);
    const lands = call.at(-1).n !== reply.at(-1).n ? 1 : 0.4;
    return peak(rhythm, 0.1, 0.35, 0.9, 1.2) * (1 - tune) * lands;
  }))));
  const top = hits.map((h) => Math.max(...h.notes));
  const jumps = top.slice(1).map((n, i) => n - top[i]);
  const turns = jumps.slice(1).filter((j, i) => j * jumps[i] < 0).length / Math.max(1, jumps.length);
  const off = hits.filter((h) => h.step % 4 !== 0).length / hits.length;
  const pitches = new Set(top.map(pc)).size, lengths = new Set(hits.map((h) => h.len)).size;
  const bars = Array.from({ length: BARS }, (_, b) => bar(hits, b, 1).map((x) => `${x.s}:${x.n}`).join());
  const fresh = new Set(bars).size / BARS;
  const gaps = hits.slice(1).map((h, i) => h.step - hits[i].step - hits[i].len);
  const breath = Math.max(0, ...gaps) >= 2 ? 1 : 0.4;
  const parts = role === 'chords'
    ? [peak(off, 0, 0.3, 0.9, 1.3), peak(fresh, 0.2, 0.5, 1, 1.2), Math.min(1, new Set(hits.map((h) => h.notes.map(pc).sort().join())).size / 4), mean(hits.map((h) => Math.min(1, new Set(h.notes.map(pc)).size / 4))), breath]
    : [dialogue * 2, peak(off, 0.1, 0.4, 0.85, 1.05), Math.min(1, (pitches - 1) / (role === 'bass' ? 3 : 4)), Math.min(1, (lengths - 1) / 2), peak(turns, 0.05, 0.25, 0.75, 1), peak(fresh, 0.2, 0.45, 0.9, 1.4), breath];
  return { all: mean(parts.map((x) => Math.min(1, x))), dialogue };
}

/** Top takes of one part over all `styles`, best first and not alike. */
function top(role, o, ctx, styles, count, keep, perStyle = keep) {
  const all = [];
  for (const [si, style] of styles.entries()) {
    const found = [];
    for (let i = 0; i < count; i++) {
      const seed = (o.seed + si * 104729 + i * 7919) % 1_000_000;
      const hits = settled(buildPart(role, { ...o, bars: BARS, seed, style }, ctx));
      if (hits.length < 4) continue;
      const critic = scorePart({ role, ctx, key: o.key, mood: o.mood, bars: BARS, density: o.density }, partFeatures(role, hits, ctx, o.key, BARS), null);
      const fun = interest(role, hits);
      found.push({ role, style, seed, hits, critic: critic.score, good: critic.good.map((k) => TERM_LABELS[k]), interest: fun.all, dialogue: fun.dialogue, score: 0.62 * critic.score + 0.38 * fun.all });
    }
    found.sort((a, b) => b.score - a.score);
    all.push(...found.slice(0, perStyle * 6));
  }
  all.sort((a, b) => b.score - a.score);
  if (perStyle > 1000) return Object.assign(all, { tried: styles.length * count }); // every take, good and bad
  const out = [], per = {};
  for (const r of all) {
    if (out.length >= keep) break;
    if ((per[r.style] ?? 0) >= perStyle || !out.every((x) => likeness(x.hits, r.hits) < 0.55)) continue;
    per[r.style] = (per[r.style] ?? 0) + 1;
    out.push(r);
  }
  return Object.assign(out, { tried: styles.length * count });
}
const row = (hits) => { const s = Array.from({ length: N }, () => null); hits.forEach((h) => { s[h.step] = { on: true, notes: h.notes }; }); return s; };

/**
 * The best ensemble for a beat. `styles` names the shapes that may compete for each part; `bass` may be given (an acid
 * line). Returns the winning bass, chords, two leads of different shapes, the running figure and the bells.
 */
export function compose({ key, mood, density = 0.6, seed, kick, styles, bass: given, pool }) {
  const o = (d = 0) => ({ key, mood, density: Math.min(0.95, density + d), seed });
  let tried = 0;
  const run = (...a) => { const r = top(...a); tried += r.tried; return r; };
  const teams = [];
  for (const bass of given ? [given] : run('bass', o(), { from: ['beat'], kick }, styles.bass, 260, 5, 3)) {
    const c1 = { from: ['beat', 'bass'], kick, bass: bass.hits, bassRoots: bassRoots(row(bass.hits), BARS) };
    for (const chords of run('chords', o(), c1, styles.chords, 90, 3, 2)) {
      const c2 = { ...c1, from: [...c1.from, 'chords'], chords: chordsFromHits(chords.hits, BARS) };
      const leads = run('lead', o(), c2, styles.lead, 70, 3, 1);
      if (leads.length < 2) continue;
      const lead = leads[0], second = leads.find((l) => l.style !== lead.style) ?? leads[1];
      teams.push({ bass, chords, lead, second, c2, score: bass.score + chords.score + 1.4 * lead.score + 0.7 * second.score + 0.5 * lead.dialogue });
    }
  }
  teams.sort((a, b) => b.score - a.score);
  const best = teams[0];
  const c3 = { ...best.c2, from: [...best.c2.from, 'lead'], lead: best.lead.hits, melody: best.lead.hits };
  const bells = run('bells', o(0.05), c3, styles.bells, 220, 1)[0];
  const runs = run('bells', o(0.35), c3, styles.run, 220, 1)[0];
  const parts = { bass: best.bass, chords: best.chords, lead: best.lead, lead2: best.second, bells, run: runs };
  const report = [`${tried} takes, ${teams.length} ensembles`, ...Object.entries(parts).map(([k, p]) => `${k}: ${p.style}, critic ${(p.critic * 100).toFixed(0)}, interest ${(p.interest * 100).toFixed(0)}, dialogue ${((p.dialogue ?? 0) * 100).toFixed(0)} (${p.good.join(', ')})`)];
  return { ...parts, report, ...(pool ? { pool: top('lead', o(), best.c2, styles.lead, 70, 1e4, 1e4) } : {}) };
}

/** Acid has a critic of its own: the best of 1500 lines, then eight bars of it with its variations. */
export function acidBass({ key, seed, bpm, position = 'peak', density = 0.75, range }) {
  const [best] = rankAcid({ key, seed, bars: 2, loop: 16, density, range, modulate: true }, { bpm, position }, null, 1500, 3);
  const hits = settled(renderSection(best.line, 4, seed).flatMap((h, b) => h.map((x) => ({ ...x, step: x.step + b * best.line.total }))));
  return { style: 'acid line', hits, critic: best.scored.score, good: best.scored.good.map(String), interest: interest('bass', hits).all, dialogue: interest('bass', hits).dialogue, score: best.scored.score };
}

/** A take as a clip. `up` in semitones, `vel` scales, `len` cuts long notes short. */
export const clip = (take, o = {}) => notes(take.hits.map((h) => [h.step, h.notes.map((n) => n + (o.up ?? 0)), Math.min(h.len, o.long ?? 128), Math.max(0.1, Math.min(1, h.vel * (o.vel ?? 1))), {
  ...(h.slide ? { slide: true } : {}), ...(h.accent ? { accent: true } : {}), ...(h.nudge ? { nudge: h.nudge } : {}), ...(h.locks ? { locks: h.locks } : {}), ...(h.ratchet > 1 ? { ratchet: h.ratchet } : {}),
}]), o);
/** Only the start of each bar's chord, held to the next: a bed under the struck chords. */
export function bed(take, o = {}) {
  const at = [];
  for (let b = 0; b < BARS; b++) {
    const h = take.hits.find((x) => x.step >= b * 16 && x.step < b * 16 + 16);
    if (h && (!at.length || h.notes.join() !== at.at(-1)[1].join())) at.push([b * 16, h.notes]);
  }
  if (at.length) at[0][0] = 0;
  return notes(at.map(([s, n], i) => [s, n, (at[i + 1]?.[0] ?? N) - s, o.vel ?? 0.7]), o);
}
