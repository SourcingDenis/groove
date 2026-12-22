import { emptyStep, type Step } from './model';

/** Pure editing operations on one track's row of steps. Each works on the first `n` steps (the clip length) and returns a new row. */

const clone = (s: Step): Step => ({ ...s, notes: [...s.notes], locks: s.locks ? { ...s.locks } : undefined });
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Euclidean rhythm: `k` hits spread as evenly as possible over `n` steps, turned by `rot`. */
export function euclid(k: number, n: number, rot = 0): boolean[] {
  const out = Array.from({ length: Math.max(0, n) }, () => false);
  if (n <= 0) return out;
  const hits = clamp(Math.round(k), 0, n);
  for (let i = 0; i < hits; i++) out[Math.floor((i * n) / hits)] = true;
  const r = ((Math.round(rot) % n) + n) % n;
  return out.map((_, i) => out[(i - r + n) % n]);
}

/** Moves every step `by` places to the right (negative = left), wrapping inside the clip. */
export function rotate(row: Step[], n: number, by: number): Step[] {
  const len = Math.min(n, row.length);
  if (len <= 0) return row.map(clone);
  const out = row.map(clone);
  const k = ((Math.round(by) % len) + len) % len;
  for (let i = 0; i < len; i++) out[(i + k) % len] = clone(row[i]);
  return out;
}

/** Loosens the feel: velocity and timing jitter on the steps that are on. `amount` 0..1. Deterministic for a given rng. */
export function humanize(row: Step[], n: number, amount: number, rng: () => number): Step[] {
  const a = clamp(amount, 0, 1);
  return row.map((s, i) => {
    const c = clone(s);
    if (i >= n || !s.on || a === 0) return c;
    c.vel = clamp(s.vel + (rng() * 2 - 1) * 0.3 * a, 0.1, 1);
    c.nudge = clamp(s.nudge + (rng() * 2 - 1) * 0.2 * a, -0.5, 0.5);
    c.played = undefined;
    return c;
  });
}

/** Lays an Euclidean rhythm of `k` hits over the clip. Steps that stay on keep their settings; new ones copy `template`. */
export function euclidFill(row: Step[], n: number, k: number, rot: number, template: Step): Step[] {
  const len = Math.min(n, row.length);
  const pat = euclid(k, len, rot);
  return row.map((s, i) => {
    if (i >= len) return clone(s);
    if (!pat[i]) return { ...clone(s), on: false };
    if (s.on) return clone(s);
    return { ...clone(template), on: true, notes: [...template.notes], nudge: 0, played: undefined, locks: undefined };
  });
}

/** Random steps at the given density (0..1); new steps copy `template`, a few get softer. Existing settings are kept where a step stays on. */
export function randomize(row: Step[], n: number, density: number, rng: () => number, template: Step): Step[] {
  const d = clamp(density, 0, 1);
  return row.map((s, i) => {
    if (i >= n) return clone(s);
    const on = rng() < d * (i % 4 === 0 ? 1.4 : 0.8);
    if (!on) return { ...clone(s), on: false };
    if (s.on) return clone(s);
    return { ...clone(template), on: true, notes: [...template.notes], vel: clamp(template.vel * (0.7 + rng() * 0.3), 0.2, 1), nudge: 0, played: undefined, locks: undefined };
  });
}

/** A copy of steps [from, from+count) for pasting elsewhere. */
export function copySteps(row: Step[], from: number, count: number): Step[] {
  return row.slice(Math.max(0, from), Math.max(0, from) + count).map(clone);
}

/** Writes `clip` into the row starting at `at`, stopping at `n` (the clip length). */
export function pasteSteps(row: Step[], n: number, at: number, clip: Step[]): Step[] {
  const out = row.map(clone);
  for (let i = 0; i < clip.length; i++) {
    const j = at + i;
    if (j < 0 || j >= Math.min(n, out.length)) continue;
    out[j] = clone(clip[i]);
  }
  return out;
}

export const clearSteps = (row: Step[], from: number, count: number): Step[] =>
  row.map((s, i) => (i >= from && i < from + count ? emptyStep() : clone(s)));
