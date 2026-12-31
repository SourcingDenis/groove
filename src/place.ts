import { denorm, envelopesOf, findParam, norm, storedValue, withAutomation } from './automation';
import { blend, freeScene, mixOf, type Place, sharesAt, tuneOf } from './map';
import type { Envelope, Pattern, Project, State, Track } from './model';

/**
 * What is done at a place of the map: it is made where you stand, and a knob turned there belongs to it and not to the whole track.
 * That is a curve of one point in its scene, which the engine and the export play already. Pure; the store writes it.
 */

/** The project with every knob where this place has it: what the sound panel shows there. */
export const seenAt = (p: Project, state: State): Project => ({
  ...p,
  tracks: p.tracks.map((track, t) => (state[t] === null ? track : withAutomation(track, envelopesOf(p.patterns[state[t]!], t).map((e) => ({ param: e.param, v: e.points[0].v }))))),
});

/**
 * The curves of a scene after a knob was turned at its place: one point where there was none, and none where the track's own knob
 * stands. A curve that moves goes up or down as a whole, so that it begins at `v`. `from`: the scene before the hand took the knob.
 */
export function turned(from: Pattern, track: Track, t: number, param: string, v: number): Envelope[] {
  const d = findParam(track, param);
  const old = envelopesOf(from, t).find((e) => e.param === param);
  const rest = (from.auto ?? []).filter((e) => e.track !== t || e.param !== param);
  if (!d) return from.auto ?? [];
  const to = Math.min(d.max, Math.max(d.min, v));
  if (old && old.points.length > 1) {
    const by = norm(d, to) - norm(d, old.points[0].v);
    return [...rest, { ...old, points: old.points.map((q) => ({ t: q.t, v: denorm(d, norm(d, q.v) + by) })) }];
  }
  return to === storedValue(track, param) ? rest : [...rest, { track: t, param, points: [{ t: 0, v: to }] }];
}

/** A name no other scene with notes has. */
export function freeName(patterns: Pattern[], name: string): string {
  const taken = (x: string) => patterns.some((pt) => pt.name === x && pt.has.some(Boolean));
  if (!taken(name)) return name;
  let n = 2;
  while (taken(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/** What is heard at a point of the map as a place of its own there. `was`: whose notes are played now. Null: no scene is empty. */
export function placeAt(p: Project, places: Place[], [x, y]: [number, number], was: State | null = null): { scene: number; pattern: Pattern } | null {
  const shares = sharesAt(places, x, y);
  const mix = mixOf(places, shares);
  const scene = freeScene(p);
  if (scene < 0 || !mix.length) return null;
  const [a, b] = places.map((q, i) => ({ name: q.name, w: shares[i] })).sort((m, n) => n.w - m.w);
  const pattern = blend(p, mix, tuneOf(p, mix, was), freeName(p.patterns, (b?.w ? `${a.name} × ${b.name}` : a.name).slice(0, 36)));
  const near = (v: number) => Math.round(v * 1000) / 1000;
  pattern.at = [near(x), near(y)];
  return { scene, pattern };
}
