import type { Key } from '../model';
import { bassRoots, ORDER, type Role, type SceneContext } from './build';
import { rankPart, type Features, type Part, type PartTaste } from './critic';
import { chordsFromHits, kickStepsOf, type DrumHits, type GenHit, type MoodId } from './generate';
import { rowOf } from './similar';

/**
 * A whole scene picked by the critic, one part at a time in the order of `ORDER`: the beat, a bass that meets its
 * kick, chords under them, a lead over all of it. Each part is chosen for what is already there, the locked
 * lines first of all.
 */
export interface SceneOptions {
  key: Key;
  mood: MoodId;
  bars: number;
  density: number;
  seed: number;
  /** a shape per role, or 'auto' */
  styles: Record<Role, string>;
  /** the kick of the clip, when the scene is written without drums */
  kickSteps?: number[];
}

export interface ScenePick { role: Role; part: Part; features: Features }

export interface PickedScene {
  /** the parts asked for and the locked ones */
  parts: Partial<Record<Role, Part>>;
  /** the ones the critic chose now, for it to learn from */
  picks: ScenePick[];
}

/** Adds a part to what the next ones hear. */
function hear(ctx: SceneContext, role: Role, part: Part, bars: number): void {
  if (role === 'beat') {
    ctx.kick = kickStepsOf((part as DrumHits).kick);
    ctx.from.push('beat');
    return;
  }
  const hits = part as GenHit[];
  if (!hits.length) return;
  if (role === 'bass') {
    ctx.bass = hits;
    ctx.bassRoots = bassRoots(rowOf(hits, bars * 16), bars);
  } else if (role === 'chords') ctx.chords = chordsFromHits(hits, bars);
  else if (role === 'lead') ctx.lead = ctx.melody = hits;
  ctx.from.push(role);
}

export function pickScene(o: SceneOptions, roles: Role[], locked: Partial<Record<Role, Part>> = {}, taste?: (role: Role) => PartTaste | null | undefined, count = 120): PickedScene {
  const ctx: SceneContext = { from: [], ...(o.kickSteps?.length ? { kick: o.kickSteps } : {}) };
  const parts: Partial<Record<Role, Part>> = {};
  const picks: ScenePick[] = [];
  for (const role of ORDER) if (locked[role]) hear(ctx, role, (parts[role] = locked[role]!), o.bars);
  for (const role of ORDER) {
    if (parts[role] || !roles.includes(role)) continue;
    const { key, mood, bars, density, seed } = o;
    const best = rankPart(role, { key, mood, bars, density, seed, style: o.styles[role] }, ctx, taste?.(role), count, 1)[0];
    if (!best) continue;
    picks.push({ role, part: best.part, features: best.features });
    hear(ctx, role, (parts[role] = best.part), o.bars);
  }
  return { parts, picks };
}
