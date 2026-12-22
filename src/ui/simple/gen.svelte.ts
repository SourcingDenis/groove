import { DEFAULT_MOOD, type GenHit, type MoodId } from '../../lab/generate';
import type { Role } from '../../lab/build';
import type { Genre } from '../../lab/starter';

type Chain = { scene: number; parts: { track: number; name: string }[] };

/** The generator's choices, shared by the phone, the desktop panel and the guide, and kept while moving between parts. */
export const gen = $state({
  /** the generator bar is open under the roll */
  open: false,
  /** mood, shape and density are folded out */
  tune: false,
  mood: DEFAULT_MOOD as MoodId,
  density: 0.6,
  /** bars asked for on the roll's length buttons while a take is shown */
  want: null as number | null,
  /** the parts accepted in a scene, one after another: they keep looping while the next one is tried over them */
  chain: { scene: -1, parts: [] } as Chain,
  /** a piece of the clip chosen on the roll's ruler: [from, to) in steps; only it changes */
  piece: null as [number, number] | null,
  /** build the scene melody first: lead, then chords and bass under it */
  melodyFirst: false,
  shape: { beat: 'auto', bass: 'auto', chords: 'auto', lead: 'auto', bells: 'auto' } as Record<Role, string>,
});

export const DENSITY: { v: number; label: string }[] = [{ v: 0.35, label: 'Sparse' }, { v: 0.6, label: 'Medium' }, { v: 0.85, label: 'Busy' }];

/** A project was started in this style: what is generated from now on is in its mood and shapes. */
export function genFromStyle(g: Genre) {
  gen.mood = g.mood;
  gen.density = DENSITY.reduce((a, b) => (Math.abs(b.v - g.density) < Math.abs(a.v - g.density) ? b : a)).v;
  gen.shape = { beat: g.styles.drums ?? 'auto', bass: g.styles.bass ?? 'auto', chords: g.styles.chords ?? 'auto', lead: g.styles.melody ?? 'auto', bells: 'auto' };
  gen.melodyFirst = false;
}

/** A candidate drawn over the roll: the hits each track would get. */
export type Ghost = { bars: number; parts: { track: number; hits: GenHit[] }[] };
