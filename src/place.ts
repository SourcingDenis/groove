import { denorm, envelopesOf, findParam, norm, storedValue, withAutomation } from './automation';
import { blend, freeScene, type Mixed, mixOf, type Place, sharesAt, tuneOf } from './map';
import { type Envelope, MACROS, type Pattern, type Project, type SoundParams, type State, type Timbre, type Track } from './model';
import { setTimbre, timbreKey, timbreOf, trackWith } from './timbre';

/**
 * What is done at a place of the map: it is made where you stand, and a knob turned there belongs to it and not to the whole track.
 * That is a curve of one point in its scene, which the engine and the export play already. Pure; the store writes it.
 */

/** The project with every sound and knob as this place has them: what the sound panel shows there. */
export const seenAt = (p: Project, state: State): Project => ({
  ...p,
  tracks: p.tracks.map((track, t) => {
    const pt = state[t] === null ? undefined : p.patterns[state[t]!];
    if (!pt) return track;
    const own = timbreOf(pt, t);
    return withAutomation(own ? trackWith(track, own) : track, envelopesOf(pt, t).map((e) => ({ param: e.param, v: e.points[0].v })));
  }),
});

/**
 * The project as the instrument panels show it away from the map: a track with a sound of its own in the open scene, with that
 * sound and the instrument knobs it has there. Everything else, the faders too, is the track's.
 */
export function seenOpen(p: Project): Project {
  const pt = p.patterns[p.current];
  if (!pt?.timbre || pt.between) return p;
  return {
    ...p,
    tracks: p.tracks.map((track, t) => {
      if (!pt.timbre![t]) return track;
      const own = timbreOf(pt, t);
      const keys = new Set<string>(MACROS[track.kind].map((m) => m.key));
      return withAutomation(own ? trackWith(track, own) : track, envelopesOf(pt, t).filter((e) => keys.has(e.param)).map((e) => ({ param: e.param, v: e.points[0].v })));
    }),
  };
}

/**
 * A scene with this sound on track `t`, all its notes with it; null: the track's own again. `knobs`: the settings that come with
 * the sound, written as the scene's curves; 'drop': the scene's instrument knobs go back to the track's.
 */
export function withTimbre(p: Pick<Project, 'patterns' | 'tracks'>, scene: number, t: number, sound: Timbre | null, knobs?: Partial<SoundParams> | 'drop'): Pattern {
  const track = p.tracks[t];
  const pt: Pattern = { ...p.patterns[scene] };
  pt.steps = pt.steps.map((row, i) => (i === t ? row.map((s) => { if (!s.of) return s; const { of: _, ...rest } = s; return rest; }) : row));
  setTimbre(pt, t, sound && timbreKey(track, sound) ? [sound] : null, p.tracks.length);
  if (knobs === 'drop') {
    const keys = new Set<string>(MACROS[track.kind].map((m) => m.key));
    pt.auto = (pt.auto ?? []).filter((e) => e.track !== t || !keys.has(e.param));
  } else for (const [param, v] of Object.entries(knobs ?? {})) pt.auto = turned(pt, track, t, param, v as number);
  if (!pt.auto?.length) delete pt.auto;
  return pt;
}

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

const key = (s: State) => s.join();
const round = (v: number) => Math.round(v * 1000) / 1000;

/** Where on the map a mix of places was heard: between them, by their shares. Null: none of them is there any more. */
export function spotIn(places: Place[], mix: Mixed[]): [number, number] | null {
  let [x, y, all] = [0, 0, 0];
  for (const m of mix) {
    const q = places.find((o) => key(o.state) === key(m.state));
    if (q) { x += m.w * q.x; y += m.w * q.y; all += m.w; }
  }
  return all ? [round(x / all), round(y / all)] : null;
}

/** A mix of places as a scene of its own, named after the two loudest and standing at `at`. Null: no scene is empty. */
export function placeOfMix(p: Pick<Project, 'patterns' | 'tracks' | 'arr'>, places: Place[], mix: Mixed[], at: [number, number] | null, was: State | null = null): { scene: number; pattern: Pattern } | null {
  const scene = freeScene(p);
  if (scene < 0 || !mix.length) return null;
  const nameOf = (s: State) => places.find((q) => key(q.state) === key(s))?.name ?? p.patterns[s.find((c) => c !== null) ?? 0].name;
  const name = mix.slice(0, 2).map((m) => nameOf(m.state)).join(' × ');
  const pattern = blend(p, mix, tuneOf(p, mix, was), freeName(p.patterns, name.slice(0, 36)));
  if (at) pattern.at = [round(at[0]), round(at[1])];
  return { scene, pattern };
}

/** What is heard at a point of the map as a place of its own there. `was`: whose notes are played now. Null: no scene is empty. */
export function placeAt(p: Project, places: Place[], at: [number, number], was: State | null = null): { scene: number; pattern: Pattern } | null {
  return placeOfMix(p, places, mixOf(places, sharesAt(places, ...at)), at, was);
}
