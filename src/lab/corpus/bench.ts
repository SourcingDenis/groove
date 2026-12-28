import type { SceneContext } from '../build';
import type { Phrase } from './phrase';

/** Every fourth phrase or so, by its name: the critic is never taught on these, only tested. */
export function heldOut(id: string): boolean {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return (h >>> 7) % 4 === 0;
}

/** What is heard around a phrase of the library: the bass's roots under a lead, nothing around a bass. */
export const contextOf = (p: Phrase): SceneContext => (p.role === 'lead' ? { from: ['bass'], bassRoots: p.roots } : { from: [] });
