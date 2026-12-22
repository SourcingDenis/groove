import { DEFAULT_MOOD, type GenHit, type MoodId } from '../../lab/generate';
import type { Role } from '../../lab/build';

type Chain = { scene: number; parts: { track: number; name: string }[] };

/** The phone generator's choices, kept while moving between the parts of a scene. */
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

/** A candidate drawn over the roll: the hits each track would get. */
export type Ghost = { bars: number; parts: { track: number; hits: GenHit[] }[] };
