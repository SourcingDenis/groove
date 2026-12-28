import { PLAYED } from './corpus/groove';
import type { GenHit } from './generate';

/** How much of the drummers' average a written hit takes on: the whole of it would blur the accents it was written with. */
const LOUD = 0.6;
const LIMIT = 0.15;

/** A drum's hits the way drummers play them: louder and softer by the sixteenth, a little early or late where they are. */
export function played(voice: 'kick' | 'snare' | 'hat', hits: GenHit[]): GenHit[] {
  const p = PLAYED[voice];
  return hits.map((h) => {
    const s = h.step % 16;
    const vel = Math.round(Math.min(1, Math.max(0.1, h.vel * (1 + LOUD * (p.vel[s] - 1)))) * 100) / 100;
    const late = Math.min(LIMIT, Math.max(-LIMIT, p.nudge[s]));
    // a hit that was placed off the grid stays where it was put
    return { ...h, vel, ...(h.nudge === undefined && Math.abs(late) >= 0.02 ? { nudge: late } : {}) };
  });
}
