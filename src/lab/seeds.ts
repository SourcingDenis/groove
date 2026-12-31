import { answer, sceneHarmony, type PartOptions, type Role, type SceneContext } from './build';
import { BEAT_GROOVES, carryPhrase, fitMono, LINES, sameFamily, tonalKey, type Phrase } from './corpus/phrase';
import { PROGRESSIONS } from './corpus/phrases';
import { chordsFromHits, generateChords, harmonyOverBass, MOOD_DEFS, mulberry32, QUALITIES, type BarChord, type DrumHits, type GenHit } from './generate';
import { RANGE } from './phrase';
import { played } from './played';
import { applyTechnique, FILL_IDS, fillFor, techniquesFor, type TechContext, type Voice } from './techniques';

/**
 * Takes that start from the phrase library: a phrase of the mood, carried into the project's key and onto the chords of
 * the scene, laid out over the bars, and taken further with a technique or two. The critic hears them beside the
 * generator's own takes. Pure and seeded.
 */
const pc = (n: number) => ((n % 12) + 12) % 12;
const r2 = (x: number) => Math.round(Math.min(1, Math.max(0.1, x)) * 100) / 100;
type Rng = () => number;
const pick = <T>(rng: Rng, xs: T[]): T => xs[Math.floor(rng() * xs.length) % xs.length];

/** The phrases of a mood come up most, any other now and then. */
function ofMood<T extends { moods: string }>(all: T[], mood: string, rng: Rng): T {
  const own = all.filter((p) => p.moods.includes(mood[0]));
  return pick(rng, own.length >= 3 && rng() < 0.8 ? own : all);
}

/** The chord of each bar where the scene has one to follow: its own chords, or those found under a melody or over a bass. */
export function chordsOf(o: PartOptions, ctx: SceneContext): { root: number; pcs: number[] }[] | null {
  if (ctx.chords?.some((c) => c.length)) {
    let last = ctx.chords.find((c) => c.length)!;
    return Array.from({ length: o.bars }, (_, b) => { const c = ctx.chords![b % ctx.chords!.length]; if (c.length) last = c; return { root: pc(Math.min(...last)), pcs: [...new Set(last.map(pc))] }; });
  }
  return sceneHarmony({ ...o, key: o.key }, ctx) ?? null;
}

/** Fewer notes when the part is asked to be sparse: the weak ones go first, the one that opens a bar stays. */
function thinned(hits: GenHit[], density: number, rng: Rng): GenHit[] {
  if (density >= 0.5) return hits;
  const drop = (0.5 - density) * 1.4;
  return hits.filter((h, i) => i === 0 || h.step % 16 === 0 || rng() >= drop * (h.step % 4 === 0 ? 0.5 : 1));
}

function lineTake(role: 'lead' | 'bass' | 'bells', o: PartOptions, ctx: SceneContext, rng: Rng): GenHit[] | null {
  const whole = role === 'bass' ? RANGE.bass : role === 'bells' ? RANGE.bell : RANGE.lead;
  // over chords the line sits on top of them, as far as the instrument goes
  const roof = role === 'bass' ? 0 : Math.max(0, ...(ctx.chords ?? []).flat());
  const range: [number, number] = [Math.min(Math.max(whole[0], roof - 2), whole[1] - 19), whole[1]];
  const pool = LINES.filter((p) => p.role === (role === 'bass' ? 'bass' : 'lead') && p.bars === 2 && (role === 'bass' || p.hits.every((h) => h.notes.length === 1)));
  const family = pool.filter((p) => sameFamily(p.key, o.key));
  const from = family.length >= 6 ? family : pool;
  const chords = chordsOf(o, ctx);
  const total = o.bars * 16;
  const a = ofMood(from, o.mood, rng);
  const lay = (p: Phrase, bar: number) => carryPhrase(p, o.key, chords ? chords.slice(bar).concat(chords.slice(0, bar)) : null, range).map((h) => ({ ...h, step: h.step + bar * 16 }));
  // eight bars leave home in the third pair and come back
  const b = o.bars >= 8 ? ofMood(from.filter((p) => p !== a), o.mood, rng) : a;
  const units = Array.from({ length: Math.ceil(o.bars / 2) }, (_, i) => lay(i % 4 === 2 ? b : a, i * 2));
  let hits = fitMono(thinned(units.flat(), role === 'bells' ? o.density * 0.75 : o.density, rng), total);
  const c: TechContext = { key: tonalKey(o.key), total, rng, chords: chords?.map((x) => x.pcs) ?? null };
  const voice: Voice = role === 'bass' ? 'bass' : 'line';
  const times = o.bars > 2 ? 1 + Math.floor(rng() * 2) : rng() < 0.6 ? 1 : 0;
  for (let i = 0; i < times; i++) hits = applyTechnique(pick(rng, techniquesFor(voice, i > 0 || o.bars <= 2)), voice, hits, c) ?? hits;
  // back inside the instrument, and as loud and as late as the mood plays
  const [lo, hi] = range;
  const m = MOOD_DEFS[o.mood];
  const loud = (m.vel[0] + m.vel[1]) / 2 / 0.72;
  const out = hits.map((h) => {
    const notes = h.notes.map((n) => { let x = n; while (x > hi) x -= 12; while (x < lo) x += 12; return x; });
    return { ...h, notes: [...new Set(notes)], vel: r2(h.vel * loud), ...(m.feel && h.step % 4 ? { nudge: m.feel } : {}) };
  });
  return role === 'bells' && ctx.lead ? answer(out, ctx.lead) : out;
}

const chordOn = (root: number, q: number[]): BarChord => ({ root: pc(root), q, pcs: [...new Set(q.map((i) => pc(root + i)))] });
const barsOf = (p: (typeof PROGRESSIONS)[number], tonic: number): BarChord[] => p.chords.split(' ').map((t) => {
  const [r, q] = t.split(':');
  return chordOn(tonic + Number(r), QUALITIES[q as keyof typeof QUALITIES]);
});

/**
 * A progression of the library over a bass that is there already (`roots`, one a bar, null where it is silent): one that
 * moves as the bass does, from any of its bars on; else the library's chords on those roots, the same one every time a
 * root comes back. A root the library has no chord on keeps the generator's. A bass that stays on one note is a pedal:
 * any progression may move above it, and the critic says how well. Null when nothing of the library fits.
 */
export function progressionOver(key: PartOptions['key'], mood: string, roots: (number | null)[], seed: number, rng: Rng): BarChord[] | null {
  const all = PROGRESSIONS.filter((p) => p.major === (key.scale === 'major')).map((p) => ({ moods: p.moods, bars: barsOf(p, key.root) }));
  if (new Set(roots.filter((r) => r !== null).map((r) => pc(r!))).size <= 1) {
    const { bars } = ofMood(all, mood, rng);
    return roots.map((_, b) => bars[b % bars.length]);
  }
  const turned = all.flatMap((p) => p.bars.map((_, by) => ({ moods: p.moods, bars: roots.map((_, b) => p.bars[(b + by) % p.bars.length]) })));
  const fits = turned.filter((p) => roots.every((r, b) => r === null || p.bars[b].root === pc(r)));
  if (fits.length && rng() < 0.7) return ofMood(fits, mood, rng).bars;
  const own = harmonyOverBass(key, mood, roots, seed);
  const chosen = new Map<number, BarChord>();
  const out = roots.map((_, b) => {
    const root = own[b].root;
    const had = chosen.get(root);
    if (had) return had;
    const on = all.flatMap((p) => p.bars.filter((c) => c.root === root).map((c) => ({ moods: p.moods, chord: c })));
    if (!on.length) return own[b];
    const { chord } = ofMood(on, mood, rng);
    chosen.set(root, chord);
    return chord;
  });
  return chosen.size ? out : null;
}

/** A progression of the library played by the generator's own hand: its shapes and its voice leading. */
function chordTake(o: PartOptions, ctx: SceneContext, rng: Rng): GenHit[] | null {
  // chords found under a melody come first
  if (ctx.melody) return null;
  const key = tonalKey(o.key);
  const over = ctx.bassRoots;
  // with no bass there is no root to follow: any progression of the mood
  const harmony = progressionOver(key, o.mood, Array.from({ length: o.bars }, (_, b) => (over?.length ? over[b % over.length] : null)), o.seed, rng);
  if (!harmony) return null;
  const hits = generateChords({ ...o, range: RANGE.chord, harmony });
  if (rng() < 0.5) return hits;
  const c: TechContext = { key, total: o.bars * 16, rng, chords: chordsFromHits(hits, o.bars).map((x) => x.map(pc)) };
  return applyTechnique(pick(rng, techniquesFor('chords', true)), 'chords', hits, c) ?? hits;
}

function beatTake(o: PartOptions, rng: Rng): DrumHits {
  const g = ofMood(BEAT_GROOVES, o.mood, rng);
  const total = o.bars * 16, own = g.bars * 16;
  const out = {} as DrumHits;
  const fill = pick(rng, FILL_IDS);
  const extra = pick(rng, ['kick', 'snare', 'hat'] as const);
  for (const v of ['kick', 'snare', 'hat'] as const) {
    let hits = Array.from({ length: Math.ceil(total / own) }, (_, i) => g.drums[v].map((h) => ({ ...h, step: h.step + i * own }))).flat().filter((h) => h.step < total);
    // soft hits are what a sparse beat does without
    if (o.density < 0.45) hits = hits.filter((h) => h.vel >= 0.5 || rng() < o.density);
    hits = played(v, hits);
    const c: TechContext = { key: o.key, total, rng };
    if (v === extra && rng() < 0.6) hits = applyTechnique(pick(rng, techniquesFor(v, true)), v, hits, c) ?? hits;
    if (o.bars >= 4 || (o.bars === 2 && rng() < 0.3)) hits = fillFor(v, hits, c, fill) ?? hits;
    out[v] = hits;
  }
  return out;
}

export function seededPart(role: Role, o: PartOptions, ctx: SceneContext): GenHit[] | DrumHits | null {
  const rng = mulberry32(o.seed ^ 0x3c6ef372);
  if (role === 'beat') return beatTake(o, rng);
  if (role === 'chords') return chordTake(o, ctx, rng);
  return lineTake(role, o, ctx, rng);
}
