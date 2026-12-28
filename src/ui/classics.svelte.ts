import type { Composer } from '../lab/classics';
import type { MuseKind } from '../lab/muse';

/** What El Clásico holds while you are elsewhere in the app. */
export const classics = $state({
  /** its page stands in place of the Ideas page */
  open: false,
  group: 'all' as Composer | 'all',
  /** the part to play it with; null = the one it is made for */
  kind: null as MuseKind | null,
  /** moved to the key of the project, or as the composer wrote it */
  ours: true,
  /** over the drums of the open scene */
  drums: true,
});
