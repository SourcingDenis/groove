import { answer, type PartOptions, type Role, type SceneContext } from './build';
import { HABITS } from './corpus/habits';
import { fitMono, tonalKey, touch } from './corpus/phrase';
import { FIRST, moveOf, placeOf, type EarTable } from './ear';
import { MOOD_DEFS, mulberry32, type GenHit } from './generate';
import { inScale } from '../notes';
import { RANGE } from './phrase';
import { chordsOf } from './seeds';

/**
 * Takes made up note by note from the habits counted in songs (corpus/habits.ts): where in a bar a note tends to start,
 * which move tends to follow which, and which notes tend to sit over the chord there. An idea of one bar comes back
 * and is answered. No phrase of anybody's is in the table, only how often such small things happen. Pure and seeded.
 */
type Rng = () => number;
const pc = (n: number) => ((n % 12) + 12) % 12;

function weighted<T>(rng: Rng, items: T[], weights: number[]): T {
  let left = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) { left -= weights[i]; if (left <= 0) return items[i]; }
  return items[items.length - 1];
}

/** The sixteenths of one bar that get a note: as many as asked, the likelier ones more often; the one nearly always. */
function rhythm(rng: Rng, lift: number[], count: number): number[] {
  const free = Array.from({ length: 16 }, (_, i) => i);
  const out = rng() < 0.85 ? free.splice(0, 1) : [];
  while (out.length < count && free.length) {
    const s = weighted(rng, free, free.map((i) => 2 ** (lift[i] * 2)));
    out.push(...free.splice(free.indexOf(s), 1));
  }
  return out.sort((a, b) => a - b);
}

export function walkPart(role: Role, o: PartOptions, ctx: SceneContext, table: Pick<EarTable, 'move' | 'tone' | 'onset'> = HABITS): GenHit[] | null {
  if (role !== 'lead' && role !== 'bass' && role !== 'bells') return null;
  const rng = mulberry32(o.seed ^ 0x5be0cd19);
  const bass = role === 'bass';
  const key = tonalKey(o.key);
  const whole = bass ? RANGE.bass : role === 'bells' ? RANGE.bell : RANGE.lead;
  const roof = bass ? 0 : Math.max(0, ...(ctx.chords ?? []).flat());
  const lo = Math.min(Math.max(whole[0], roof - 2), whole[1] - 19);
  // a phrase keeps to about an octave and a half
  const from = lo + Math.floor(rng() * Math.max(1, whole[1] - lo - (bass ? 14 : 18)));
  const notes = Array.from({ length: (bass ? 15 : 19) }, (_, i) => from + i).filter((n) => n <= whole[1] && inScale(n, key));
  const chords = chordsOf(o, ctx);
  const tone = table.tone[bass ? 1 : 0];
  const lift = table.onset[bass ? 1 : 0];
  const count = Math.max(2, Math.round((bass ? 3 : 2.5) + o.density * (role === 'bells' ? 3 : bass ? 5 : 6) + rng() * 2 - 1));

  // one bar of rhythm, a second that answers it; after them the first returns
  const a = rhythm(rng, lift, count), b = rng() < 0.4 ? a : rhythm(rng, lift, count);
  const bars = Array.from({ length: o.bars }, (_, i) => (i % 2 ? b : a));
  const hits: GenHit[] = [];
  const idea: number[][] = [];
  let prev = FIRST;
  let last: number | null = null;
  bars.forEach((steps, bar) => {
    const chord = chords?.[bar % chords.length];
    const under = chord?.root ?? key.root;
    // the first bar comes back two bars on, note for note where the chord allows
    const again = bar >= 2 && bar % 4 === 2 ? idea[0] : null;
    const line = steps.map((s, i) => {
      const place = placeOf(s);
      const fit = (n: number) => 2 ** tone[place][pc(n - under)] * (chord && place < 2 && !chord.pcs.includes(pc(n)) ? 0.25 : 1);
      let n: number;
      if (again && (place === 2 || !chord || chord.pcs.includes(pc(again[i])))) n = again[i];
      else if (last === null) n = weighted(rng, notes, notes.map(fit));
      else {
        const at = last;
        // the move's own chance is shared by the notes it can reach
        const reach = notes.map((x) => moveOf(x - at));
        n = weighted(rng, notes, notes.map((x, k) => (2 ** table.move[prev][reach[k]] / reach.filter((m) => m === reach[k]).length) * fit(x)));
      }
      if (last !== null) prev = moveOf(n - last);
      last = n;
      return n;
    });
    idea[bar] = line;
    steps.forEach((s, i) => {
      const step = bar * 16 + s;
      hits.push({ step, notes: [line[i]], vel: 0, len: Math.min(bass ? 3 : 6, (steps[i + 1] ?? 16) - s) });
    });
  });

  const m = MOOD_DEFS[o.mood];
  const loud = (m.vel[0] + m.vel[1]) / 2 / 0.72;
  const out = fitMono(hits, o.bars * 16).map((h) => ({ ...h, vel: Math.round(Math.min(1, touch(h.step) * loud) * 100) / 100, ...(m.feel && h.step % 4 ? { nudge: m.feel } : {}) }));
  if (out.length < 2) return null;
  return role === 'bells' && ctx.lead ? answer(out, ctx.lead) : out;
}
