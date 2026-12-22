import type { Step } from './model';

/**
 * Quantizing without losing the performance. A step keeps how far off the grid it was played in `played`;
 * what sounds is `nudge`, that distance scaled down by the strength. So the strength can be changed at any
 * time, both ways, and everything that reads steps (engine, renders, links) only has to know `nudge`.
 */
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const round = (x: number, k: number) => Math.round(x * k) / k || 0; // never -0

/** The timing fields of a note that fell `raw` steps off the grid (-0.5..0.5), at `strength` 0 (as played) to 1 (on the grid). */
export function timing(raw: number, strength: number): { nudge: number; played: number } {
  // a hundredth of a step is about a millisecond: finer would only make links longer
  const played = round(clamp(Number.isFinite(raw) ? raw : 0, -0.5, 0.5), 100);
  return { nudge: round(played * (1 - clamp(strength, 0, 1)), 10000), played };
}

/** How far off the grid a step was before quantizing. A nudge set by hand or by a generator counts as its own original. */
const original = (s: Step) => s.played ?? s.nudge ?? 0;

/** The strength a clip's steps are at now, 0..1; null when nothing in them was ever off the grid. */
export function strengthOf(steps: Step[]): number | null {
  let raw = 0;
  let now = 0;
  for (const s of steps) {
    if (!s.on) continue;
    raw += Math.abs(original(s));
    now += Math.abs(s.nudge ?? 0);
  }
  return raw > 0 ? clamp(1 - now / raw, 0, 1) : null;
}

/** The timing a step gets at `strength`, or null when nothing about it changes. `playedOnly` leaves alone what was not played by hand. */
export function requantize(s: Step, strength: number, playedOnly = false): { nudge: number; played: number } | null {
  if (!s.on || (playedOnly && s.played === undefined) || !original(s)) return null;
  const to = timing(original(s), strength);
  return to.nudge === s.nudge && to.played === s.played ? null : to;
}
