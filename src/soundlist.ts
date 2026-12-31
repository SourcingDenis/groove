import type { TrackKind } from './model';
import { shelvesOf, type UserPreset } from './presets';

/** One sound to choose from: a built-in preset, or one the person saved. Pure, so it is tested. */
export interface SoundItem { id: string; name: string; /** English name of its shelf, '' for the ordinary sounds */ shelf: string; user?: UserPreset }

export const MINE = 'My presets';

/** Every sound of a kind of track, shelf by shelf, the person's own last. */
export const soundsOf = (kind: TrackKind, mine: UserPreset[]): SoundItem[] => [
  ...shelvesOf(kind).flatMap((s) => s.presets.map((p) => ({ id: p.id, name: p.name, shelf: s.label }))),
  ...mine.filter((u) => u.kind === kind).map((u) => ({ id: `u:${u.id}`, name: u.name, shelf: MINE, user: u })),
];

/** Those whose name or shelf holds every word typed, in any order. `say` translates the shelf. */
export function findSounds<T extends { name: string; shelf?: string }>(items: T[], query: string, say: (s: string) => string = (s) => s): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((i) => {
    const text = `${i.name} ${i.shelf ?? ''} ${i.shelf ? say(i.shelf) : ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** The sound `by` places away, round the ends. One that is not in the list: the first, or the last going back. */
export function stepSound<T extends { id: string }>(items: T[], id: string, by: 1 | -1): T | undefined {
  const at = items.findIndex((i) => i.id === id);
  if (at < 0) return by > 0 ? items[0] : items[items.length - 1];
  return items[(at + by + items.length) % items.length];
}
