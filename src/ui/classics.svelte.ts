import { newSeed } from '../lab/generate';
import { MOODS_FILM, type Shelf } from '../lab/film';
import type { Composer } from '../lab/classics';
import type { MuseKind } from '../lab/muse';

/** What El Clásico holds while you are elsewhere in the app. */
export const classics = $state({
  /** its page stands in place of the Ideas page */
  open: false,
  /** which shelf is open: the classics or the film moods */
  film: false,
  shelf: 'all' as Shelf | 'all',
  /** film moods bring their own sound */
  dressed: true,
  /** the phrases written for each mood, as seeds, and the one on screen */
  takes: Object.fromEntries(MOODS_FILM.map((m) => [m.id, { seeds: [newSeed()], at: 0 }])) as Record<string, { seeds: number[]; at: number }>,
  group: 'all' as Composer | 'all',
  /** the part to play it with; null = the one it is made for */
  kind: null as MuseKind | null,
  /** moved to the key of the project, or as the composer wrote it */
  ours: true,
  /** over the drums of the open scene */
  drums: true,
});
