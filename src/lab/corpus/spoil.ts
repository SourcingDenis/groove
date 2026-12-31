import type { DrumHits, GenHit } from '../generate';

/**
 * Copies of a phrase with one thing broken: what the critic is taught against and tested on. Every copy keeps the
 * phrase's length and nearly all of its numbers (how many notes, how high, how loud), so only an ear for order tells them apart.
 */
export type Spoil = 'shuffle' | 'wander' | 'late' | 'monotone' | 'flat';
/** One small thing wrong in a line that is right: a note a semitone off, the last note so, two neighbours changed round. */
export type Slip = 'sour' | 'end' | 'swap';
export const SPOILS: Spoil[] = ['shuffle', 'wander', 'late', 'monotone', 'flat'];

type Rng = () => number;
function shuffled<T>(xs: T[], rng: Rng): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const tidy = (hits: GenHit[], total: number) => {
  const out = [...hits].sort((a, b) => a.step - b.step).filter((h, i, a) => i === 0 || h.step !== a[i - 1].step);
  return out.map((h, i) => ({ ...h, len: Math.max(1, Math.min(h.len, (out[i + 1]?.step ?? total) - h.step)) }));
};

export function spoilLine(hits: GenHit[], how: Spoil | Slip, rng: Rng, total: number): GenHit[] {
  const notes = hits.map((h) => h.notes);
  switch (how) {
    case 'sour':
    case 'end': {
      const at = how === 'end' ? hits.length - 1 : 1 + Math.floor(rng() * (hits.length - 1));
      const by = rng() < 0.5 ? 1 : -1;
      return hits.map((h, i) => (i === at ? { ...h, notes: h.notes.map((n) => n + by) } : h));
    }
    case 'swap': {
      const at = Math.floor(rng() * (hits.length - 1));
      return hits.map((h, i) => (i === at ? { ...h, notes: notes[at + 1] } : i === at + 1 ? { ...h, notes: notes[at] } : h));
    }
    // the same notes on the same steps, in another order
    case 'shuffle': { const n = shuffled(notes, rng); return hits.map((h, i) => ({ ...h, notes: n[i] })); }
    // any of the phrase's notes at any time
    case 'wander': return hits.map((h) => ({ ...h, notes: notes[Math.floor(rng() * notes.length) % notes.length] }));
    // the line slides off its beats by an odd number of sixteenths
    case 'late': { const by = rng() < 0.5 ? 1 : 3; return tidy(hits.map((h) => ({ ...h, step: (h.step + by) % total })), total); }
    // two notes in turn
    case 'monotone': { const n = shuffled([...new Map(notes.map((x) => [x.join(), x])).values()], rng); return hits.map((h, i) => ({ ...h, notes: n[i % Math.min(2, n.length)] })); }
    case 'flat': return hits.map((h) => { const { accent: _, ...x } = h; return { ...x, vel: 0.8, nudge: undefined }; });
  }
}

export function spoilBeat(d: DrumHits, how: Spoil, rng: Rng, total: number): DrumHits {
  const VOICES = ['kick', 'snare', 'hat'] as const;
  const each = (f: (h: GenHit[]) => GenHit[]) => Object.fromEntries(VOICES.map((v) => [v, f(d[v])])) as unknown as DrumHits;
  const scatter = (h: GenHit[]) => { const at = shuffled(Array.from({ length: total }, (_, i) => i), rng).slice(0, h.length); return tidy(h.map((x, i) => ({ ...x, step: at[i] })), total); };
  switch (how) {
    case 'shuffle': { const by = shuffled(VOICES as unknown as ('kick' | 'snare' | 'hat')[], rng); return { kick: d[by[0]], snare: d[by[1]], hat: d[by[2]] }; }
    case 'wander': return each(scatter);
    // one drum slides off the others
    case 'late': { const v = VOICES[Math.floor(rng() * 2)]; const by = rng() < 0.5 ? 1 : 3; return { ...d, [v]: tidy(d[v].map((h) => ({ ...h, step: (h.step + by) % total })), total) }; }
    case 'monotone': return each((h) => shuffled(h.map((x) => x.vel), rng).map((vel, i) => ({ ...h[i], vel })));
    case 'flat': return each((h) => h.map((x) => ({ ...x, vel: 0.8, nudge: undefined })));
  }
}
