/**
 * A bass in a rhythm that belongs to the style, like the one between the kicks of trance: the notes of the line that was
 * written, in their order, at the steps of the pattern. Pure, so it is tested.
 */
import type { GenHit } from './generate';

const VEL: Record<string, number> = { X: 0.92, x: 0.7 };

export function layLine(bass: GenHit[], pattern: string, bars: number): GenHit[] {
  const out: GenHit[] = [];
  let before = bass[0]?.notes;
  if (!before) return bass;
  for (let b = 0; b < bars; b++) {
    const src = bass.filter((h) => h.step >> 4 === b).sort((x, y) => x.step - y.step);
    const ground = src[0]?.notes ?? before;
    // the end of the bar may move, all else stands on its first note: a line this busy is a pulse, not a tune
    const last = src.filter((h) => h.step % 16 >= 10).at(-1)?.notes;
    [...pattern].forEach((c, s) => {
      if (!VEL[c]) return;
      out.push({ step: b * 16 + s, notes: [...(s >= 13 && last && b % 2 ? last : ground)], vel: VEL[c], len: 1 });
    });
    before = ground;
  }
  return out;
}
