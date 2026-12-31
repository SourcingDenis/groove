/**
 * A bass moved to another kick (chain.ts): the same notes on the same chords, in another rhythm. What stood on the old
 * kick goes to the new one, the rest stays between the beats or comes closer, and a kick left alone may get the note
 * before it once more. Every bar is moved by the same map, so an idea that came back still does; the note on the
 * downbeat never moves, so the chords and the melody above keep their ground. Pure, so it is tested.
 */
import { mulberry32, type GenHit } from './generate';

export interface Way { /** 0..1: how readily a note of the old kick stays where it was, against the new one */ hold: number; /** 0..1: how readily a note between the kicks goes to one */ pull: number; /** 0..1: how readily a bare kick gets a note */ fill: number; seed: number }
/** From leaving all but the locked notes alone to following every kick. */
export const WAYS = (seed: number): Way[] =>
  [0, 0.4].flatMap((hold) => [0, 0.4, 0.8].flatMap((pull) => [0, 0.35, 0.7].flatMap((fill) => [0, 1].map((k) => ({ hold, pull, fill, seed: seed + k * 7919 })))));

/** The share of a bass that stands on the kick. */
export const onKick = (bass: GenHit[], kick: number[]) => bass.filter((h) => kick.includes(h.step % 16)).length / Math.max(1, bass.length);
/** How far it is from a bass that holds to the kick and still says something of its own: all of it on the kick is only a louder kick. */
export const astray = (share: number) => Math.max(0, 0.5 - share, share - 0.8);

const nearest = (steps: number[], s: number) => steps.reduce((a, b) => (Math.abs(b - s) < Math.abs(a - s) ? b : a));

/** `was`, `now`: the kick's steps in a bar. */
export function refit(bass: GenHit[], was: number[], now: number[], bars: number, way: Way): GenHit[] {
  if (!now.length || !bass.length) return bass;
  const rng = mulberry32(way.seed ^ 0x3b9aca07);
  const to = Array.from({ length: 16 }, (_, s) => {
    const k = nearest(now, s), dice = rng();
    if (s === 0 || now.includes(s)) return s;
    return (was.includes(s) ? Math.abs(k - s) <= 3 && dice >= way.hold : Math.abs(k - s) <= 2 && dice < way.pull) ? k : s;
  });
  const bare = now.filter(() => rng() < way.fill);

  const out: GenHit[] = [];
  for (let b = 0; b < bars; b++) {
    const src = bass.filter((h) => h.step >> 4 === b);
    if (!src.length) continue;
    const at = new Map<number, GenHit>();
    // a note that was there already keeps its place before one that comes
    for (const h of [...src].sort((x, y) => Number(to[x.step % 16] !== x.step % 16) - Number(to[y.step % 16] !== y.step % 16))) {
      const s = to[h.step % 16];
      if (!at.has(s)) at.set(s, { ...h, step: b * 16 + s });
    }
    // a held note is meant to hang over the kicks
    const held = src.every((h) => h.len >= 6);
    if (!held) for (const s of bare) {
      if (at.has(s)) continue;
      const before = [...at.values()].filter((h) => h.step % 16 < s).sort((x, y) => y.step - x.step)[0];
      if (before) at.set(s, { step: b * 16 + s, notes: [...before.notes], vel: Math.round(before.vel * 90) / 100, len: 2 });
    }
    out.push(...at.values());
  }
  out.sort((a, b) => a.step - b.step);
  return out.map((h, i) => {
    const gap = (out[i + 1]?.step ?? bars * 16) - h.step;
    const next = { ...h, len: Math.min(h.len, gap) };
    // a slide needs the next note right after it
    if (next.slide && next.len !== gap) delete next.slide;
    return next;
  });
}
