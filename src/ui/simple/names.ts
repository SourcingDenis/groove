import { tl } from '../../i18n.svelte';
import type { Column } from '../../simple';

/**
 * The name a column shows: Beat for the drums, else the track's name. A stock English name (Bass, Chord, Lead)
 * is translated; one the person typed stays as it is.
 */
export const colLabel = (c: Column) => (c.kind === 'beat' ? tl('Beat') : tl(c.name));
